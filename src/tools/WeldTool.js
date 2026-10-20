import * as THREE from 'three';
import { WeldJoints } from '../core/WeldJoints.js';
import { Weld } from '../entities/Weld.js';

const AXIS_THRESHOLD_DEG = 7;
const SPARK_COUNT = 32;
const clamp = THREE.MathUtils.clamp;

/**
 * Surface-aware two-click weld tool.
 * - Intelligent snap endpoints and near-axis straight assistance.
 * - Fixed, non-selectable laser pointer and 3D live preview.
 * - Short-lived molten glow, point light and GPU particle sparks.
 * - Escape or right click cancels the current bead.
 */
export class WeldTool {
  constructor(sceneManager, snapManager, onWeldCreated) {
    this.sceneManager = sceneManager;
    this.snapManager = snapManager;
    this.onWeldCreated = onWeldCreated;
    this.joints = new WeldJoints(sceneManager, snapManager);
    this.active = false;
    this.axisAssist = true;
    this.axisThresholdDeg = AXIS_THRESHOLD_DEG;
    this.radius = 0.005;
    this.pointA = null;
    this.jointSegment = null;
    this.normalA = null;
    this.bindingA = null;
    this._tempMarker = null;
    this._tempLine = null;
    this._previewGroup = null;
    this._previewBody = null;
    this._previewMarkers = null;
    this._laserGroup = null;
    this._laserLine = null;
    this._laserDot = null;
    this._effects = new Set();
    this._effectFrame = null;
    this._previousCursor = '';
    this._hint = null;

    this._onKeyDown = event => {
      if (this.active && event.key === 'Escape') this.cancel();
    };
    this._onContextMenu = event => {
      if (!this.active) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.cancel();
    };
    if (typeof window !== 'undefined') window.addEventListener('keydown', this._onKeyDown);
    this.sceneManager.renderer?.domElement?.addEventListener(
      'contextmenu', this._onContextMenu, true,
    );
  }

  setActive(active) {
    const next = !!active;
    if (next === this.active) return;
    this.active = next;
    const canvas = this.sceneManager.renderer?.domElement;
    if (canvas) {
      if (next) {
        this._previousCursor = canvas.style.cursor;
        canvas.style.cursor = 'crosshair';
      } else {
        canvas.style.cursor = this._previousCursor;
      }
    }
    this._setHint(next ? 'Soldadura · acerca el cursor a una unión y marca el inicio del cordón.' : '');
    if (!next) { this._resetPending({ keepLaser: false }); for (const effect of [...this._effects]) this._removeEffect(effect); }
  }

  setAxisAssist(enabled, thresholdDeg = this.axisThresholdDeg) {
    this.axisAssist = !!enabled;
    this.axisThresholdDeg = clamp(Number(thresholdDeg) || AXIS_THRESHOLD_DEG, 1, 25);
  }

  handleClick(event) {
    if (!this.active || (event?.button != null && event.button !== 0)) return null;
    const rawEndpoint = this._pickEndpoint(event, true);
    if (!rawEndpoint) {
      this._setHint(this.pointA
        ? 'Marca el final sobre la misma junta iluminada · Esc para cancelar.'
        : 'No hay una junta en ese punto. Acerca el cursor al contacto entre dos piezas.', true);
      return null;
    }
    const endpoint = this.pointA ? this._applyAxisAssist(rawEndpoint, event) : rawEndpoint;

    if (!this.pointA) {
      this.pointA = endpoint.point.clone();
      this.normalA = endpoint.normal?.clone() || null;
      this.jointA = endpoint.snapType === 'joint';
      this.jointSegment = endpoint.segment || null;
      this.bindingA = this._cloneBinding(endpoint.binding);
      this.snapManager?.setReferencePoint?.(this.pointA);
      this._showTempMarker(this.pointA);
      this._updatePreview(this.pointA, this.pointA);
      this._setHint('Inicio fijado · marca el final sobre la misma junta · Esc para cancelar.');
      return this.pointA.clone();
    }

    return this._createWeld(
      this.pointA,
      endpoint.point,
      this.bindingA,
      endpoint.binding,
      this.normalA,
      endpoint.normal,
      this.jointA && endpoint.snapType === 'joint' && this.jointSegment?.fillet !== false,
    );
  }

  handleMouseMove(event) {
    if (!this.active) return;
    const rawEndpoint = this._pickEndpoint(event, false);
    if (!rawEndpoint) {
      this._hidePointerVisuals();
      return;
    }
    const endpoint = this.pointA ? this._applyAxisAssist(rawEndpoint, event) : rawEndpoint;
    this._updateLaser(endpoint.point, event);
    if (this.pointA) this._updatePreview(this.pointA, endpoint.point);
    else if(endpoint.segment)this._updatePreview(endpoint.segment.a,endpoint.segment.b,endpoint.segment.polyline?.map(node=>node.point));
    this._setHint(this.pointA
      ? `Cordón ${Math.round(this.pointA.distanceTo(endpoint.point) * 1000)} mm · clic para terminar · Esc cancela.`
      : 'Junta detectada · marca el inicio del cordón sobre la línea iluminada.');
  }

  _setHint(message, warning = false) {
    const container = this.sceneManager.container;
    if (!container || typeof document === 'undefined') return;
    if (!this._hint) {
      this._hint = document.createElement('div');
      this._hint.className = 'weld-tool-hint';
      this._hint.setAttribute('role', 'status');
      this._hint.setAttribute('aria-live', 'polite');
      container.appendChild(this._hint);
    }
    this._hint.hidden = !message;
    this._hint.classList.toggle('is-warning', warning);
    this._hint.textContent = message;
  }

  cancel() {
    const hadPending = !!this.pointA;
    this._resetPending({ keepLaser: false });
    this._setHint(this.active ? 'Soldadura · marca el inicio de una junta · Esc para salir.' : '');
    const canvas = this.sceneManager.renderer?.domElement;
    if (hadPending && canvas && typeof CustomEvent !== 'undefined') {
      canvas.dispatchEvent(new CustomEvent('weld-cancel', { bubbles: true }));
    }
    return hadPending;
  }

  _pickEndpoint(event, refreshSnap) {
    // Prepare cursor projection only; scanning every profile edge twice per
    // pointer event made welding unusable on detailed models.
    if (event && this.snapManager) this.snapManager.preparePointer(event);

    const surface = event ? this._raycastSurface(event) : null;
    const joint = this.snapManager?._rect ? this.joints.pickNear(surface?.bimObject, this.jointSegment) : null;
    if (joint) return {...joint, binding:this._makeBinding(joint.bimObject, joint.point)};
    // A cord must follow one actual contact segment, never connect arbitrary
    // surfaces or jump to another joint after the first click.
    return null;
  }

  _applyAxisAssist(endpoint, event) {
    if (endpoint.snapType === 'joint') return endpoint;
    if (!this.axisAssist || event?.altKey || !this.pointA || (endpoint.bimObject && !event?.shiftKey)) return endpoint;
    const delta = new THREE.Vector3().subVectors(endpoint.point, this.pointA);
    const length = delta.length();
    if (length < 1e-8) return endpoint;

    const components = [Math.abs(delta.x), Math.abs(delta.y), Math.abs(delta.z)];
    const axisIndex = components.indexOf(Math.max(...components));
    const angle = THREE.MathUtils.radToDeg(Math.acos(clamp(components[axisIndex] / length, -1, 1)));
    if (!event?.shiftKey && angle > this.axisThresholdDeg) return endpoint;

    const point = this.pointA.clone();
    if (axisIndex === 0) point.x += delta.x;
    else if (axisIndex === 1) point.y += delta.y;
    else point.z += delta.z;
    const binding = endpoint.bimObject ? this._makeBinding(endpoint.bimObject, point) : endpoint.binding;
    return { ...endpoint, point, binding, snapType: `axis-${'xyz'[axisIndex]}` };
  }

  _createWeld(a, b, bindingA = null, bindingB = null, normalA = null, normalB = null, fillet = false) {
    if (a.distanceToSquared(b) < 1e-10) {
      this._setHint('El final coincide con el inicio. Marca otro punto de la junta.', true);
      return null;
    }
    const owner=this.sceneManager.objects.find(object=>object.id===bindingA?.objectId);
    const boundA=this._cloneBinding(bindingA);
    if(boundA && owner?.mesh && normalA)boundA.localNormal=normalA.clone().transformDirection(owner.mesh.matrixWorld.clone().invert()).toArray();
    const path=this._seamPath(a,b);
    if(boundA && owner?.mesh && path)boundA.localPath=path.map(node=>({point:owner.mesh.worldToLocal(new THREE.Vector3().fromArray(node.point)).toArray(),normal:new THREE.Vector3().fromArray(node.normal).transformDirection(owner.mesh.matrixWorld.clone().invert()).toArray()}));
    const weld = new Weld(a, b, this.radius, {
      a: boundA,
      b: this._cloneBinding(bindingB),
      normal: (normalA || normalB)?.toArray(), fillet,
      path: this._seamPath(a,b),
    });
    this.sceneManager.addObject(weld);
    weld.setHeat(1);
    const normal = new THREE.Vector3();
    if (normalA) normal.add(normalA);
    if (normalB) normal.add(normalB);
    if (normal.lengthSq() < 1e-8) normal.set(0, 1, 0);
    else normal.normalize();
    this._emitSparks(weld, b, normal);
    if (this.onWeldCreated) this.onWeldCreated(weld);

    const canvas = this.sceneManager.renderer?.domElement;
    if (canvas && typeof CustomEvent !== 'undefined') {
      canvas.dispatchEvent(new CustomEvent('weld-created', {
        detail: { weldId: weld.id, length: a.distanceTo(b) },
        bubbles: true,
      }));
    }
    this._resetPending({ keepLaser: true });
    this._setHint(`Cordón creado · ${Math.round(weld.getLength() * 1000)} mm · marca otra junta para continuar.`);
    return weld;
  }

  _seamPath(a,b) {
    const path=this.jointSegment?.polyline;
    if(!path || path.length<=2)return null;
    const locate=point=>{
      let best=null,offset=0;
      for(let i=0;i<path.length-1;i++) {
        const edge=new THREE.Line3(path[i].point,path[i+1].point),t=edge.closestPointToPointParameter(point,true),q=edge.at(t,new THREE.Vector3()),length=edge.distance();
        const distance=q.distanceToSquared(point);
        if(!best || distance<best.distance)best={distance,at:offset+t*length,point:q,normal:path[i].normal.clone().lerp(path[i+1].normal,t).normalize()};
        offset+=length;
      }
      return best;
    };
    const start=locate(a),end=locate(b),reverse=start.at>end.at,lo=reverse?end:start,hi=reverse?start:end;
    const nodes=[lo];let offset=0;
    for(let i=1;i<path.length;i++){offset+=path[i-1].point.distanceTo(path[i].point);if(offset>lo.at+1e-8 && offset<hi.at-1e-8)nodes.push(path[i]);}
    nodes.push(hi);if(reverse)nodes.reverse();
    return nodes.map(node=>({point:node.point.toArray(),normal:node.normal.toArray()}));
  }

  _resetPending({ keepLaser = false } = {}) {
    this.pointA = null;
    this.jointSegment = null;
    this.normalA = null;
    this.bindingA = null;
    this.snapManager?.setReferencePoint?.(null);
    this._removeTempMarker();
    this._removePreview();
    if (!keepLaser) this._removeLaser();
  }

  _cloneBinding(binding) {
    if (!binding?.objectId || !binding.localPoint) return null;
    const local = binding.localPoint.isVector3
      ? binding.localPoint.toArray()
      : Array.from(binding.localPoint);
    return { objectId: String(binding.objectId), localPoint: local.slice(0, 3) };
  }

  _makeBinding(bimObject, worldPoint) {
    if (!bimObject?.id || !bimObject.mesh) return null;
    bimObject.mesh.updateWorldMatrix(true, true);
    return {
      objectId: bimObject.id,
      localPoint: bimObject.mesh.worldToLocal(worldPoint.clone()).toArray(),
    };
  }

  _findBIMObjectFromMesh(mesh) {
    let target = mesh;
    while (target && !target.userData?.bimId) target = target.parent;
    const id = target?.userData?.bimId;
    return id ? this.sceneManager.objects.find(item => item.id === id) || null : null;
  }

  _setRayFromEvent(event) {
    const canvas = this.sceneManager.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const mouse = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.sceneManager.setCameraRay(this.sceneManager.raycaster, mouse);
    return this.sceneManager.raycaster.ray;
  }

  _raycastSurface(event) {
    this._setRayFromEvent(event);
    const hits = this.sceneManager.raycaster.intersectObjects(
      this.sceneManager.getSelectableObjects(), true,
    );
    for (const hit of this.sceneManager.visibleSectionHits?.(hits) || hits) {
      if (hit.object.name === 'GroundPlane' || hit.object.name === 'GridSystem') continue;
      if (hit.object.name?.startsWith('__')) continue;
      const bimObject = this._findBIMObjectFromMesh(hit.object);
      if (!bimObject || bimObject.type === 'weld') continue;
      const worldNormal = hit.face?.normal
        ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
        : new THREE.Vector3(0, 1, 0);
      return {
        ...hit,
        bimObject,
        binding: this._makeBinding(bimObject, hit.point),
        worldNormal,
      };
    }
    return null;
  }

  _showTempMarker(point) {
    this._removeTempMarker();
    const geometry = new THREE.BufferGeometry().setFromPoints([point]);
    const material = new THREE.PointsMaterial({
      color: 0x176589,
      size: 9,
      sizeAttenuation: false,
      depthTest: false,
      depthWrite: false,
    });
    this._tempMarker = new THREE.Points(geometry, material);
    this._tempMarker.name = '__WeldStart';
    this._tempMarker.renderOrder = 955;
    this.sceneManager.scene.add(this._tempMarker);
  }

  _ensurePreview() {
    if (this._previewGroup) return;
    this._previewGroup = new THREE.Group();
    this._previewGroup.name = '__WeldPreview';

    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(6, 3));
    const lineMaterial = new THREE.LineDashedMaterial({
      color: 0xffb347,
      dashSize: 0.035,
      gapSize: 0.018,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    this._tempLine = new THREE.Line(lineGeometry, lineMaterial);
    this._tempLine.renderOrder = 940;
    this._previewGroup.add(this._tempLine);

    this._previewBody = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1, 10),
      new THREE.MeshBasicMaterial({
        color: 0xff5a1f,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this._previewBody.renderOrder = 939;
    this._previewGroup.add(this._previewBody);

    const markerGeometry = new THREE.BufferGeometry();
    markerGeometry.setAttribute('position', new THREE.Float32BufferAttribute(6, 3));
    this._previewMarkers = new THREE.Points(markerGeometry, new THREE.PointsMaterial({
      color: 0xffe0a3,
      size: 7,
      sizeAttenuation: false,
      depthTest: false,
      depthWrite: false,
    }));
    this._previewMarkers.renderOrder = 945;
    this._previewGroup.add(this._previewMarkers);
    this.sceneManager.scene.add(this._previewGroup);
  }

  _updatePreview(a, b, points=null) {
    this._ensurePreview();
    this._previewGroup.visible = true;
    const length = a.distanceTo(b);
    const curve=points || this._seamPath(a,b)?.map(node=>new THREE.Vector3().fromArray(node.point)) || [a,b];
    if(this._tempLine.geometry.attributes.position.count!==curve.length) {
      this._tempLine.geometry.dispose();
      this._tempLine.geometry=new THREE.BufferGeometry().setFromPoints(curve);
    } else {
      const positions=this._tempLine.geometry.attributes.position;
      curve.forEach((point,i)=>positions.setXYZ(i,point.x,point.y,point.z));
      positions.needsUpdate=true;
      this._tempLine.geometry.computeBoundingSphere();
    }
    this._tempLine.computeLineDistances();

    const markerPositions = this._previewMarkers.geometry.attributes.position;
    markerPositions.setXYZ(0, a.x, a.y, a.z);
    markerPositions.setXYZ(1, b.x, b.y, b.z);
    markerPositions.needsUpdate = true;

    const midpoint = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    this._previewBody.position.copy(midpoint);
    this._previewBody.scale.set(this.radius * 1.15, Math.max(length, 1e-6), this.radius * 1.15);
    if (length > 1e-8) {
      const direction = new THREE.Vector3().subVectors(b, a).normalize();
      this._previewBody.quaternion.setFromUnitVectors(Weld._UP, direction);
    }
    // Preview only the exact seam line; a cylindrical proxy hid the real corner.
    this._previewBody.visible = false;
  }

  _ensureLaser() {
    if (this._laserGroup) return;
    this._laserGroup = new THREE.Group();
    this._laserGroup.name = '__WeldLaser';
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(6, 3));
    this._laserLine = new THREE.Line(geometry, new THREE.LineBasicMaterial({
      color: 0xff2d20,
      transparent: true,
      opacity: 0.78,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this._laserLine.renderOrder = 960;
    this._laserGroup.add(this._laserLine);
    // A fixed pixel pointer remains precise even at extreme CAD zoom levels.
    this._laserLine.visible = false;
    this._laserDot = new THREE.Points(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]),
      new THREE.PointsMaterial({
        color: 0x176589,
        size: 8,
        sizeAttenuation: false,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this._laserDot.renderOrder = 961;
    this._laserGroup.add(this._laserDot);
    this.sceneManager.scene.add(this._laserGroup);
  }

  _updateLaser(point, event) {
    this._ensureLaser();
    const ray = event ? this._setRayFromEvent(event) : null;
    const cameraPosition = this.sceneManager.camera.getWorldPosition(new THREE.Vector3());
    const direction = ray?.direction?.clone() || new THREE.Vector3().subVectors(point, cameraPosition).normalize();
    const distance = cameraPosition.distanceTo(point);
    const beamLength = clamp(distance * 0.12, 0.25, 1.5);
    const start = point.clone().addScaledVector(direction, -beamLength);
    const positions = this._laserLine.geometry.attributes.position;
    positions.setXYZ(0, start.x, start.y, start.z);
    positions.setXYZ(1, point.x, point.y, point.z);
    positions.needsUpdate = true;
    this._laserDot.position.copy(point);
    const dotScale = clamp(distance * 0.0013, 0.003, 0.018);
    this._laserDot.scale.setScalar(dotScale);
    this._laserGroup.visible = true;
  }

  _hidePointerVisuals() {
    if (this._laserGroup) this._laserGroup.visible = false;
    if (this._previewGroup) this._previewGroup.visible = false;
  }

  _emitSparks(weld, point, normal) {
    if (typeof requestAnimationFrame === 'undefined') {
      weld.setHeat(0);
      return;
    }
    const positions = new Float32Array(SPARK_COUNT * 3);
    const velocities = [];
    const n = normal.clone().normalize();
    const tangent = new THREE.Vector3().crossVectors(
      n,
      Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0),
    ).normalize();
    const bitangent = new THREE.Vector3().crossVectors(n, tangent).normalize();
    for (let index = 0; index < SPARK_COUNT; index += 1) {
      positions[index * 3] = point.x;
      positions[index * 3 + 1] = point.y;
      positions[index * 3 + 2] = point.z;
      velocities.push(
        n.clone().multiplyScalar(0.035 + Math.random() * .10)
          .addScaledVector(tangent, (Math.random() - 0.5) * .18)
          .addScaledVector(bitangent, (Math.random() - 0.5) * .18),
      );
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0xffb347,
      size: 3.5,
      toneMapped: false,
      sizeAttenuation: false,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const particles = new THREE.Points(geometry, material);
    particles.name = '__WeldSparks';
    particles.renderOrder = 980;
    this.sceneManager.scene.add(particles);
    const light = new THREE.PointLight(0xff5a1f, 10, 1.5, 2);
    light.position.copy(point);
    this.sceneManager.scene.add(light);
    this._effects.add({
      weld, particles, positions, velocities, material, light,
      elapsed: 0, last: performance.now(), duration: 1.6,
      start: weld.pointA.clone(), end: weld.pointB.clone(), path:weld.params.path, ages: new Float32Array(SPARK_COUNT).fill(.3),
    });
    this._startEffectLoop();
  }

  _startEffectLoop() {
    if (this._effectFrame != null || !this._effects.size) return;
    const tick = now => {
      this._effectFrame = null;
      for (const effect of [...this._effects]) {
        const dt = Math.min(0.04, Math.max(0, (now - effect.last) / 1000));
        effect.last = now;
        effect.elapsed += dt;
        const life = clamp(effect.elapsed / effect.duration, 0, 1);
        const emitter = effect.start.clone().lerp(effect.end, Math.min(1, life / .75));
        if(effect.path?.length>2) {
          const lengths=[0];for(let i=1;i<effect.path.length;i++)lengths.push(lengths[i-1]+new THREE.Vector3().fromArray(effect.path[i-1].point).distanceTo(new THREE.Vector3().fromArray(effect.path[i].point)));
          const distance=Math.min(1,life/.75)*lengths[lengths.length-1];let i=0;while(i<lengths.length-2 && distance>lengths[i+1])i++;
          emitter.fromArray(effect.path[i].point).lerp(new THREE.Vector3().fromArray(effect.path[i+1].point),(distance-lengths[i])/Math.max(1e-12,lengths[i+1]-lengths[i]));
        }
        effect.light.position.copy(emitter);
        for (let index = 0; index < effect.velocities.length; index += 1) {
          const velocity = effect.velocities[index];
          effect.ages[index] += dt;
          if (life < .8 && effect.ages[index] >= .12 + (index % 7) * .025) {
            effect.ages[index] = 0;
            effect.positions[index*3] = emitter.x;
            effect.positions[index*3+1] = emitter.y;
            effect.positions[index*3+2] = emitter.z;
            velocity.y = Math.abs(velocity.y) + .04;
          }
          velocity.y -= .7 * dt;
          effect.positions[index * 3] += velocity.x * dt;
          effect.positions[index * 3 + 1] += velocity.y * dt;
          effect.positions[index * 3 + 2] += velocity.z * dt;
        }
        effect.particles.geometry.attributes.position.needsUpdate = true;
        effect.material.opacity = life < .8 ? 1 : (1-life)/.2;
        effect.light.intensity = 10 * Math.pow(1 - life, 2);
        effect.weld.setHeat(Math.pow(1 - life, 1.2));
        if (life >= 1) this._removeEffect(effect);
      }
      if (this._effects.size) this._effectFrame = requestAnimationFrame(tick);
    };
    this._effectFrame = requestAnimationFrame(tick);
  }

  _removeEffect(effect) {
    if (!this._effects.delete(effect)) return;
    this.sceneManager.scene.remove(effect.particles, effect.light);
    effect.particles.geometry.dispose();
    effect.material.dispose();
    effect.weld.setHeat(0);
  }

  _removeTempMarker() {
    if (!this._tempMarker) return;
    this.sceneManager.scene.remove(this._tempMarker);
    this._tempMarker.geometry?.dispose();
    this._tempMarker.material?.dispose();
    this._tempMarker = null;
  }

  _removePreview() {
    if (!this._previewGroup) return;
    this.sceneManager.scene.remove(this._previewGroup);
    this._previewGroup.traverse(child => {
      child.geometry?.dispose?.();
      child.material?.dispose?.();
    });
    this._previewGroup = null;
    this._previewBody = null;
    this._previewMarkers = null;
    this._tempLine = null;
  }

  _removeTempLine() {
    this._removePreview();
  }

  _removeLaser() {
    if (!this._laserGroup) return;
    this.sceneManager.scene.remove(this._laserGroup);
    this._laserGroup.traverse(child => {
      child.geometry?.dispose?.();
      child.material?.dispose?.();
    });
    this._laserGroup = null;
    this._laserLine = null;
    this._laserDot = null;
  }

  dispose() {
    this.setActive(false);
    this._hint?.remove();
    if (typeof window !== 'undefined') window.removeEventListener('keydown', this._onKeyDown);
    this.sceneManager.renderer?.domElement?.removeEventListener(
      'contextmenu', this._onContextMenu, true,
    );
    if (this._effectFrame != null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._effectFrame);
      this._effectFrame = null;
    }
    for (const effect of [...this._effects]) this._removeEffect(effect);
  }
}
