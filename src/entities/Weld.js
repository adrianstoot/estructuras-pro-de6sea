import * as THREE from 'three';
import { BIMElement } from './BIMElement.js';

const MIN_LENGTH = 1e-6;
const MAX_RIPPLES = 128;
const asFinite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

/**
 * Serializable segmented weld bead between two world-space points.
 * The root Group identity is stable so selection, undo and bound endpoints keep
 * working while the internal bead geometry can be refreshed independently.
 */
export class Weld extends BIMElement {
  constructor(pointA, pointB, radius = 0.008, bindings = null) {
    const safeRadius = Math.max(0.0005, asFinite(radius, 0.008));
    super('weld', { radius: safeRadius, renderStyle: 'continuous', surfaceNormal: bindings?.normal || null, fillet:bindings?.fillet === true, path:bindings?.path || null });
    this.color = '#52606a';
    this.pointA = Weld._toVector3(pointA);
    this.pointB = Weld._toVector3(pointB);
    this.params.radius = safeRadius;
    this.bindings = { a: null, b: null };
    this._materials = {};
    this._geometryLength = -1;
    this._heatLevel = 0;
    this.setBindings(bindings);
    this._computeProperties();
    this.buildMesh();
  }

  static _toVector3(value) {
    if (value?.isVector3) return value.clone();
    if (Array.isArray(value) || ArrayBuffer.isView(value)) {
      return new THREE.Vector3().fromArray(Array.from(value));
    }
    if (value && Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z)) {
      return new THREE.Vector3(value.x, value.y, value.z);
    }
    return new THREE.Vector3();
  }

  static _normalizeBinding(binding) {
    if (!binding || !binding.objectId) return null;
    return {
      objectId: String(binding.objectId),
      localPoint: Weld._toVector3(binding.localPoint).toArray(),
      ...(binding.localPath ? {localPath:binding.localPath.map(node=>({point:[...node.point],normal:[...node.normal]}))} : {}),
      ...(binding.localNormal ? {localNormal:Weld._toVector3(binding.localNormal).toArray()} : {}),
    };
  }

  static fromState(state = {}) {
    const pointA = state.pointA || state.endpoints?.a || [0, 0, 0];
    const pointB = state.pointB || state.endpoints?.b || [0, 0, 0];
    const radius = state.radius ?? state.params?.radius ?? 0.008;
    const bindings = state.bindings || state.params?.bindings || null;
    return new Weld(pointA, pointB, radius, {...bindings, normal:state.params?.surfaceNormal || state.surfaceNormal, fillet:state.params?.fillet ?? state.fillet,path:state.params?.path || state.path});
  }

  setBindings(bindings = null) {
    this.bindings = {
      a: Weld._normalizeBinding(bindings?.a),
      b: Weld._normalizeBinding(bindings?.b),
    };
    this.params.bindings = this.getSerializableBindings();
  }

  setBinding(endpoint, binding) {
    if (endpoint !== 'a' && endpoint !== 'b') return;
    this.bindings[endpoint] = Weld._normalizeBinding(binding);
    this.params.bindings = this.getSerializableBindings();
    this._applyUserData();
  }

  getSerializableBindings() {
    const serialize = binding => binding ? {
      objectId: binding.objectId,
      localPoint: [...binding.localPoint],
      ...(binding.localPath ? {localPath:binding.localPath.map(node=>({point:[...node.point],normal:[...node.normal]}))} : {}),
      ...(binding.localNormal ? {localNormal:[...binding.localNormal]} : {}),
    } : null;
    return {
      a: serialize(this.bindings?.a),
      b: serialize(this.bindings?.b),
    };
  }

  serializeEndpoints() {
    return {
      pointA: this.pointA.toArray(),
      pointB: this.pointB.toArray(),
      radius: this.params.radius,
      surfaceNormal: this.params.surfaceNormal, fillet:this.params.fillet,
      path: this.params.path?.map(node => ({point:[...node.point],normal:[...node.normal]})) || null,
      bindings: this.getSerializableBindings(),
    };
  }

  _detachBindingsForManualTransform() {
    if (this.bindings?.a || this.bindings?.b) this.setBindings(null);
  }

  setSelected(selected) {
    super.setSelected(selected);
    if(this._heatLevel>0)this.setHeat(this._heatLevel);
  }

  setPosition(x, y, z) {
    if (!this.mesh) return;
    const target = new THREE.Vector3(
      asFinite(x, this.mesh.position.x),
      asFinite(y, this.mesh.position.y),
      asFinite(z, this.mesh.position.z),
    );
    const delta = target.sub(this.mesh.position);
    if (delta.lengthSq() < 1e-20) return;
    this._detachBindingsForManualTransform();
    if(this.params.path){this.params.path=this.params.path.map(node=>({...node,point:Weld._toVector3(node.point).add(delta).toArray()}));this._forcePathGeometry=true;}
    this.setEndpoints(this.pointA.clone().add(delta), this.pointB.clone().add(delta));
  }

  setRotation(degX, degY, degZ) {
    const euler = new THREE.Euler(
      THREE.MathUtils.degToRad(asFinite(degX)),
      THREE.MathUtils.degToRad(asFinite(degY)),
      THREE.MathUtils.degToRad(asFinite(degZ)),
      this.mesh?.rotation?.order || 'XYZ',
    );
    const length = this.pointA.distanceTo(this.pointB);
    const midpoint = new THREE.Vector3().addVectors(this.pointA, this.pointB).multiplyScalar(0.5);
    const halfDirection = Weld._UP.clone().applyEuler(euler).normalize().multiplyScalar(length * 0.5);
    const nextA = midpoint.clone().sub(halfDirection);
    const nextB = midpoint.clone().add(halfDirection);
    if (
      nextA.distanceToSquared(this.pointA) < 1e-18 &&
      nextB.distanceToSquared(this.pointB) < 1e-18
    ) return;
    this._detachBindingsForManualTransform();
    this.setEndpoints(nextA, nextB);
  }

  getLength() {
    return this.params.path?.length>2 ? this.params.path.slice(1).reduce((sum,node,i)=>sum+Weld._toVector3(node.point).distanceTo(Weld._toVector3(this.params.path[i].point)),0) : this.pointA.distanceTo(this.pointB);
  }

  _computeProperties() {
    const distance = this.getLength();
    this.designation = `Soldadura L=${(distance * 1000).toFixed(0)} mm`;
    const radius = this.params.radius;
    this.area = (this.params.fillet ? 1.15 : Math.PI * .52) * radius * radius * 10000;
    this.mass = this.area / 10000 * distance * 7850;
    this.tw = radius * 2 * 1000;
    this.tf = 0;
  }

  buildMesh() {
    this.mesh = new THREE.Group();
    this.mesh.name = this.designation;
    this.mesh.userData.isSegmentedWeld = true;
    this._rebuildBeadGeometry();
    this._updateMeshTransform();
    this._applyUserData();
  }

  _rebuildBeadGeometry() {
    if (!this.mesh) return;
    this._disposeBeadGeometry();

    const path=this.params.path;
    const midpoint=this.pointA.clone().add(this.pointB).multiplyScalar(.5);
    const distances=[0];
    if(path)for(let i=1;i<path.length;i++)distances.push(distances[i-1]+Weld._toVector3(path[i].point).distanceTo(Weld._toVector3(path[i-1].point)));
    const length = Math.max(path?.length>2 ? distances[distances.length-1] : this.pointA.distanceTo(this.pointB), MIN_LENGTH);
    const at=distance=>{
      let i=0;while(i<distances.length-2 && distance>distances[i+1])i++;
      const t=(distance-distances[i])/Math.max(distances[i+1]-distances[i],1e-12);
      const center=Weld._toVector3(path[i].point).lerp(Weld._toVector3(path[i+1].point),t).sub(midpoint);
      const y=Weld._toVector3(path[i+1].point).sub(Weld._toVector3(path[i].point)).normalize();
      const z=Weld._toVector3(path[i].normal).lerp(Weld._toVector3(path[i+1].normal),t);z.addScaledVector(y,-z.dot(y)).normalize();
      const x=new THREE.Vector3().crossVectors(y,z).normalize();return {center,x,z};
    };
    const radius = this.params.radius;
    const rippleCount = THREE.MathUtils.clamp(
      Math.ceil(length / Math.max(radius * 1.35, 0.0035)),
      3,
      MAX_RIPPLES,
    );
    const spacing = length / Math.max(1, rippleCount - 1);

    const coreMaterial = new THREE.MeshStandardMaterial({
      color: 0x4d4a48,
      roughness: 0.3,
      metalness: 0.94,
      emissive: 0x1b0300,
      emissiveIntensity: 0.05,
    });
    // One watertight swept bead, with shallow overlapping arc ripples.
    const radial=24, steps=Math.min(1200, Math.max(16, rippleCount*8));
    const vertices=[], indices=[];
    for(let row=0;row<=steps;row++) {
      const t=row/steps, taper=Math.min(1, Math.sin(Math.PI*t)*length/(radius*2)+.12);
      for(let col=0;col<=radial;col++) {
        const theta=col/radial*Math.PI*2;
        const wave=1+.055*Math.cos(t*rippleCount*Math.PI*2 + Math.sin(theta)*1.8);
        let x=Math.cos(theta)*radius*wave*taper, z=radius*(.18+Math.sin(theta)*.52*wave*taper);
        if(this.params.fillet) {
          // Match the counterclockwise ellipse winding: outward face normals.
          const u=1-col/radial;
          if(u<1/3) {x=-radius*u*3;z=radius*u*3;}
          else if(u<2/3) {const f=u*3-1;x=radius*(2*f-1);z=radius*(1+Math.sin(Math.PI*f)*(.08+.13*Math.cos(t*rippleCount*Math.PI*2 + Math.sin(Math.PI*f)*1.4)));}
          else {const f=3-u*3;x=radius*f;z=radius*f;}
          x*=taper;z*=taper;
        }
        if(path?.length>2) {
          const frame=at(t*length),v=frame.center.addScaledVector(frame.x,x).addScaledVector(frame.z,z);vertices.push(v.x,v.y,v.z);
        } else vertices.push(x, (t-.5)*length, z);
        if(row<steps && col<radial) {
          const v=row*(radial+1)+col; indices.push(v,v+radial+1,v+1,v+1,v+radial+1,v+radial+2);
        }
      }
    }
    // End fans close the bead rather than leaving exposed open rings.
    for(const row of [0,steps]) {
      const center=vertices.length/3; if(path?.length>2){const frame=at(row/steps*length),v=frame.center.addScaledVector(frame.z,radius*.18);vertices.push(v.x,v.y,v.z);}else vertices.push(0,(row/steps-.5)*length,radius*.18);
      for(let col=0;col<radial;col++) { const v=row*(radial+1)+col; if(row===0) indices.push(center,v+1,v); else indices.push(center,v,v+1); }
    }
    const geometry=new THREE.BufferGeometry(); geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3)); geometry.setIndex(indices); geometry.computeVertexNormals();
    const core=new THREE.Mesh(geometry,coreMaterial); core.name='WeldCore'; core.castShadow=true; core.receiveShadow=true; this.mesh.add(core);
    const rippleMaterial=coreMaterial;
    const glowPositions=[];
    for(let i=0;i<rippleCount;i+=2) {
      const t=i/Math.max(1,rippleCount-1);
      if(path?.length>2){const frame=at(t*length),v=frame.center.addScaledVector(frame.z,radius*.6);glowPositions.push(v.x,v.y,v.z);}
      else glowPositions.push(0,(t-.5)*length,radius*.6);
    }

    const glowMaterial = new THREE.PointsMaterial({
      color: 0xff5a1f,
      size: 5,
      sizeAttenuation: false,
      toneMapped: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glowGeometry = new THREE.BufferGeometry();
    glowGeometry.setAttribute('position', new THREE.Float32BufferAttribute(glowPositions, 3));
    const glow = new THREE.Points(glowGeometry, glowMaterial);
    glow.name = '__WeldGlow';
    glow.renderOrder = 820;
    this.mesh.add(glow);

    const seamMaterial = new THREE.LineBasicMaterial({
      color: 0xff7a2f,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const seam = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(path?.length>2 ? path.map(node=>Weld._toVector3(node.point).sub(midpoint)) : [new THREE.Vector3(0,-length*.5,0),new THREE.Vector3(0,length*.5,0)]),
      seamMaterial,
    );
    seam.name = '__WeldMoltenSeam';
    seam.renderOrder = 821;
    this.mesh.add(seam);

    this._materials = { core: coreMaterial, ripples: rippleMaterial, glow: glowMaterial, seam: seamMaterial };
    this._geometryLength = length;
    this._forcePathGeometry=false;
    this.setHeat(this._heatLevel);
  }

  _disposeBeadGeometry() {
    if (!this.mesh) return;
    for (const child of [...this.mesh.children]) {
      this.mesh.remove(child);
      child.geometry?.dispose?.();
      if (Array.isArray(child.material)) child.material.forEach(material => material?.dispose?.());
      else child.material?.dispose?.();
    }
    this._materials = {};
  }

  setHeat(level = 0) {
    this._heatLevel = THREE.MathUtils.clamp(asFinite(level), 0, 1);
    const heat = this._heatLevel;
    // Resolve the material actually rendered, including rebuilds and display changes.
    const core = this.mesh?.children.find(child => child.name === 'WeldCore');
    if (core) this._materials.core = this._materials.ripples = core.material;
    if (this._materials.core) {
      this._materials.core.emissive.set(heat > 0.35 ? 0xff2a00 : 0x1b0300);
      this._materials.core.emissiveIntensity = 0.05 + heat * 1.2;
    }
    if (this._materials.ripples) {
      this._materials.ripples.emissive.set(heat > 0.2 ? 0xff3b08 : 0x240500);
      this._materials.ripples.emissiveIntensity = 0.08 + heat * 1.65;
      this._materials.ripples.roughness = .82 - heat * .25;
    }
    if (this._materials.glow) this._materials.glow.opacity = heat * 0.72;
    if (this._materials.seam) this._materials.seam.opacity = heat * 0.82;
  }

  _updateMeshTransform() {
    if (!this.mesh) return;
    const distance = this.pointA.distanceTo(this.pointB);
    const midpoint = new THREE.Vector3().addVectors(this.pointA, this.pointB).multiplyScalar(0.5);
    this.mesh.position.copy(midpoint);
    if(this.params.path?.length>2){this.mesh.quaternion.identity();}
    else if (distance > MIN_LENGTH) {
      const direction = new THREE.Vector3().subVectors(this.pointB, this.pointA).normalize();
      this.mesh.quaternion.setFromUnitVectors(Weld._UP, direction);
      if(this.params.surfaceNormal) {
        const normal=Weld._toVector3(this.params.surfaceNormal).addScaledVector(direction,-Weld._toVector3(this.params.surfaceNormal).dot(direction)).normalize();
        if(normal.lengthSq()>.5) {
          const x=new THREE.Vector3().crossVectors(direction,normal).normalize();
          this.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,direction,normal));
        }
      }
    } else {
      this.mesh.quaternion.identity();
    }
    this.mesh.updateMatrixWorld(true);
  }

  setEndpoints(pointA, pointB) {
    const previousLength = this.pointA.distanceTo(this.pointB);
    this.pointA.copy(Weld._toVector3(pointA));
    this.pointB.copy(Weld._toVector3(pointB));
    const nextLength = this.pointA.distanceTo(this.pointB);
    this._computeProperties();

    if (!this.mesh) {
      this.buildMesh();
      return;
    }
    if (this._forcePathGeometry || Math.abs(nextLength - previousLength) > Math.max(1e-6, previousLength * 1e-4)) {
      this._rebuildBeadGeometry();
    }
    this.mesh.name = this.designation;
    this._updateMeshTransform();
    this.params.bindings = this.getSerializableBindings();
    this._applyUserData();
  }

  updateFromBindings(resolver) {
    let nextA = this.pointA.clone();
    let nextB = this.pointB.clone();

    const updateEndpoint = (endpoint, binding) => {
      if (!binding) return endpoint;
      const owner = Weld._resolveBoundObject(resolver, binding.objectId);
      const ownerMesh = owner?.mesh || (owner?.isObject3D ? owner : null);
      if (!ownerMesh) return endpoint;
      ownerMesh.updateWorldMatrix(true, true);
      return ownerMesh.localToWorld(Weld._toVector3(binding.localPoint));
    };

    nextA = updateEndpoint(nextA, this.bindings?.a);
    nextB = updateEndpoint(nextB, this.bindings?.b);
    let normalChanged=false;
    const pathBinding=this.bindings?.a,pathOwner=Weld._resolveBoundObject(resolver,pathBinding?.objectId);
    if(pathBinding?.localPath && pathOwner?.mesh){
      pathOwner.mesh.updateWorldMatrix(true,true);
      const path=pathBinding.localPath.map(node=>({point:pathOwner.mesh.localToWorld(Weld._toVector3(node.point)).toArray(),normal:Weld._toVector3(node.normal).transformDirection(pathOwner.mesh.matrixWorld).toArray()}));
      if(JSON.stringify(path)!==JSON.stringify(this.params.path)){this.params.path=path;normalChanged=true;this._forcePathGeometry=true;}
    }
    const binding=this.bindings?.a, owner=Weld._resolveBoundObject(resolver,binding?.objectId);
    if(binding?.localNormal && owner?.mesh){
      const normal=Weld._toVector3(binding.localNormal).transformDirection(owner.mesh.matrixWorld);
      normalChanged=normal.distanceToSquared(Weld._toVector3(this.params.surfaceNormal))>1e-18;
      this.params.surfaceNormal=normal.toArray();
    }
    const changed = normalChanged ||
      nextA.distanceToSquared(this.pointA) > 1e-18 ||
      nextB.distanceToSquared(this.pointB) > 1e-18;
    if (changed) this.setEndpoints(nextA, nextB);
    return changed;
  }

  refreshFromBindings(resolver) {
    return this.updateFromBindings(resolver);
  }

  static _resolveBoundObject(resolver, objectId) {
    if (!resolver || !objectId) return null;
    if (typeof resolver === 'function') return resolver(objectId);
    if (resolver instanceof Map) return resolver.get(objectId) || null;
    if (Array.isArray(resolver)) return resolver.find(item => item?.id === objectId) || null;
    return resolver[objectId] || null;
  }
}

Weld._UP = new THREE.Vector3(0, 1, 0);
