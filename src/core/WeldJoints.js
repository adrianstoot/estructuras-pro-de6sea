import * as THREE from 'three';
const EPS = 5e-7; // 0.0005 mm numerical contact tolerance; no invented gap bridging.
const cache = new WeakMap();
const trees = new WeakMap();
function triangleTree(items) {
  if(trees.has(items))return trees.get(items);
  const build=list=>{
    const box=new THREE.Box3();for(const item of list)box.union(item.box);
    if(list.length<=12)return {box,items:list};
    const size=box.getSize(new THREE.Vector3()),axis=size.x>=size.y&&size.x>=size.z?'x':size.y>=size.z?'y':'z';
    const sorted=list.slice().sort((a,b)=>(a.box.min[axis]+a.box.max[axis])-(b.box.min[axis]+b.box.max[axis]));
    const mid=Math.floor(sorted.length/2);return {box,left:build(sorted.slice(0,mid)),right:build(sorted.slice(mid))};
  };
  const tree=build(items);trees.set(items,tree);return tree;
}
function nearbyTriangles(tree,box,result=[]){
  if(!tree.box.intersectsBox(box))return result;
  if(tree.items){for(const item of tree.items)if(item.box.intersectsBox(box))result.push(item);}
  else {nearbyTriangles(tree.left,box,result);nearbyTriangles(tree.right,box,result);}
  return result;
}
function triangles(mesh) {
  const key = mesh.matrixWorld.elements.join(',');
  const prev = cache.get(mesh);
  if (prev?.key === key && prev.geometry === mesh.geometry) return prev.triangles;
  const position = mesh.geometry.attributes.position, index = mesh.geometry.index;
  const result = [];
  for (let i = 0; i < (index?.count || position.count); i += 3) {
    const points = [0,1,2].map(j => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i+j) : i+j).applyMatrix4(mesh.matrixWorld));
    const triangle = new THREE.Triangle(...points), normal = triangle.getNormal(new THREE.Vector3());
    if (normal.lengthSq() < .5) continue;
    result.push({triangle, plane:new THREE.Plane().setFromNormalAndCoplanarPoint(normal, points[0]), normal, box:new THREE.Box3().setFromPoints(points).expandByScalar(EPS)});
  }
  cache.set(mesh, {key, geometry:mesh.geometry, triangles:result}); return result;
}
function crossings(source, target, points) {
  const vertices = [source.triangle.a, source.triangle.b, source.triangle.c];
  for (let i = 0; i < 3; i++) {
    const a = vertices[i], b = vertices[(i+1)%3];
    const da = target.plane.distanceToPoint(a), db = target.plane.distanceToPoint(b);
    if (Math.abs(da) <= EPS && target.triangle.containsPoint(a)) points.push(a.clone());
    if (da * db < 0) {
      const point = a.clone().lerp(b, da / (da-db));
      if (target.triangle.containsPoint(point)) points.push(point);
    }
  }
}
// Shared boundary of equally oriented coplanar faces: butt joints between
// profile ends. Opposite faces form the buried contact patch and are excluded.
function coplanarEdges(a, b) {
  const result=[];
  const av=[a.triangle.a,a.triangle.b,a.triangle.c],bv=[b.triangle.a,b.triangle.b,b.triangle.c];
  for(let i=0;i<3;i++) for(let j=0;j<3;j++) {
    const origin=av[i],end=av[(i+1)%3],length=origin.distanceTo(end);
    if(length<EPS)continue;
    const direction=end.clone().sub(origin).divideScalar(length);
    const c=bv[j],d=bv[(j+1)%3];
    if(new THREE.Vector3().crossVectors(direction,c.clone().sub(origin)).length()>EPS || new THREE.Vector3().crossVectors(direction,d.clone().sub(origin)).length()>EPS)continue;
    const u=c.clone().sub(origin).dot(direction),v=d.clone().sub(origin).dot(direction);
    const lo=Math.max(0,Math.min(u,v)),hi=Math.min(length,Math.max(u,v));
    if(hi-lo>EPS)result.push([origin.clone().addScaledVector(direction,lo),origin.clone().addScaledVector(direction,hi)]);
  }
  return result;
}
/** Actual face intersections, including contacting boundary edges, in world coordinates. */
export class WeldJoints {
  constructor(scene, snap) { this.scene=scene; this.snap=snap; this.signature=''; this.segments=[]; this.ownerCache=new WeakMap(); }
  pickNear(owner, preferred=null) {
    if(preferred) return this.pick(preferred.owner,preferred);
    let best=owner ? this.pick(owner) : null;
    // A contact line can be picked just outside a silhouette; no face hit is
    // required. Prune by projected solid bounds, then snap actual geometry.
    for(const object of this.scene.objects) {
      if(object===owner || ['weld','fastener'].includes(object.type) || !object.mesh?.visible)continue;
      const box=new THREE.Box3().setFromObject(object.mesh), screens=[];
      for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]) {
        const point=this.snap._projectToScreen(new THREE.Vector3(x,y,z));if(point)screens.push(point);
      }
      if(!screens.length)continue;
      const pointer=this.snap._pointerPx,r=this.snap.snapRadiusPx;
      if(pointer.x<Math.min(...screens.map(p=>p.x))-r || pointer.x>Math.max(...screens.map(p=>p.x))+r || pointer.y<Math.min(...screens.map(p=>p.y))-r || pointer.y>Math.max(...screens.map(p=>p.y))+r)continue;
      const candidate=this.pick(object);
      if(candidate && (!best || candidate.distancePx<best.distancePx-1 || (Math.abs(candidate.distancePx-best.distancePx)<1 && candidate.depth<best.depth)))best=candidate;
    }
    return best;
  }
  pick(owner, preferred = null) {
    if (!owner?.mesh) return null;
    this.scene.scene?.updateMatrixWorld(true);
    owner.mesh.updateWorldMatrix(true,true);
    const sources=[]; owner.mesh.traverse(mesh=>{if(mesh.isMesh && mesh.geometry) sources.push(mesh);});
    const ownerBox=new THREE.Box3().setFromObject(owner.mesh).expandByScalar(EPS);
    const neighbours=this.scene.objects.filter(object=>object!==owner && !['weld','fastener'].includes(object.type) && object.mesh?.visible && ownerBox.intersectsBox(new THREE.Box3().setFromObject(object.mesh)));
    const signature=[owner,...neighbours].map(object=>{ const parts=[];object.mesh.traverse(child=>{if(child.isMesh)parts.push(child.geometry.uuid+child.matrixWorld.elements.join(','));}); return object.id+parts.join(';');}).join('|');
    const saved=this.ownerCache.get(owner);
    if(saved?.signature===signature){this.signature=signature;this.segments=saved.segments;this._mergedSignature=signature;}
    if(signature!==this.signature) {
      this.signature=signature; this.segments=[];
      for(const neighbour of neighbours) {
        const targets=[]; neighbour.mesh.traverse(mesh=>{if(mesh.isMesh && mesh.geometry) targets.push(mesh);});
        for(const source of sources) for(const target of targets) {
          if(!new THREE.Box3().setFromObject(source).expandByScalar(EPS).intersectsBox(new THREE.Box3().setFromObject(target)))continue;
          const aTriangles=triangles(source), bTriangles=triangles(target);
          const tree=triangleTree(bTriangles);
          for(const a of aTriangles) for(const b of nearbyTriangles(tree,a.box)) {
            if(!a.box.intersectsBox(b.box)) continue;
            const dot=a.normal.dot(b.normal);
            if(Math.abs(dot) > .99999) {
              if(dot>0 && Math.abs(a.plane.distanceToPoint(b.triangle.a))<=EPS) {
                for(const [from,to] of coplanarEdges(a,b))this.segments.push({a:from,b:to,normal:a.normal.clone(),fillet:false,owner,neighbour});
              }
              continue;
            }
            const points=[]; crossings(a,b,points); crossings(b,a,points);
            const unique=points.filter((point,i)=>!points.slice(0,i).some(prev=>prev.distanceToSquared(point)<EPS*EPS));
            if(unique.length<2) continue;
            let from=unique[0],to=unique[1];
            for(const p of unique) for(const q of unique) if(p.distanceToSquared(q)>from.distanceToSquared(to)){from=p;to=q;}
            if(from.distanceToSquared(to)<EPS*EPS) continue;
            this.segments.push({a:from,b:to,normal:a.normal.clone().add(b.normal).normalize(),fillet:true,owner,neighbour});
          }
        }
      }
    }
    if(this._mergedSignature !== this.signature) {
    this._mergedSignature=this.signature;
    // Remove triangulation subdivisions: only genuine seam ends remain endpoints.
    for(let i=0;i<this.segments.length;i++) {
      const a=this.segments[i], dir=a.b.clone().sub(a.a).normalize();
      for(let j=i+1;j<this.segments.length;j++) {
        const b=this.segments[j];
        if(a.neighbour!==b.neighbour || a.fillet!==b.fillet || a.normal.dot(b.normal)<.9999) continue;
        if(new THREE.Vector3().crossVectors(dir,b.a.clone().sub(a.a)).length()>EPS || new THREE.Vector3().crossVectors(dir,b.b.clone().sub(a.a)).length()>EPS) continue;
        const lo=0,hi=a.b.distanceTo(a.a),p=b.a.clone().sub(a.a).dot(dir),q=b.b.clone().sub(a.a).dot(dir);
        if(Math.max(p,q)<lo-EPS || Math.min(p,q)>hi+EPS) continue;
        const origin=a.a.clone(); a.a.copy(origin).addScaledVector(dir,Math.min(lo,p,q)); a.b.copy(origin).addScaledVector(dir,Math.max(hi,p,q));
        this.segments.splice(j--,1);
      }
    }
    // At a butt joint the end-cap triangles also intersect the opposite
    // outer face at 90 degrees. Those duplicate intersections are not fillets:
    // the two coplanar outer faces already define the exposed surface seam.
    const surfaceSeams=this.segments.filter(segment=>!segment.fillet);
    this.segments=this.segments.filter(segment=>!segment.fillet || !surfaceSeams.some(surface=>{
      if(surface.neighbour!==segment.neighbour)return false;
      const line=new THREE.Line3(surface.a,surface.b);
      return [segment.a,segment.b].every(point=>line.closestPointToPoint(point,true,new THREE.Vector3()).distanceToSquared(point)<=EPS*EPS*4);
    }));
    }
    if (!saved || saved.signature !== signature) {
      // Join tessellated radii into one continuous seam, stopping at sharp
      // corners and branches. A circular hollow profile remains weldable.
      const remaining=this.segments.slice(),chains=[];
      const sameEnd=(a,b)=>a.distanceToSquared(b)<EPS*EPS*4;
      while(remaining.length) {
        const seed=remaining.shift();
        const polyline=[{point:seed.a.clone(),normal:seed.normal.clone()},{point:seed.b.clone(),normal:seed.normal.clone()}];
        for(const reverse of [false,true]) {
          if(reverse)polyline.reverse();
          for(let guard=0;guard<2000;guard++) {
            const end=polyline[polyline.length-1],prev=polyline[polyline.length-2];
            const tangent=end.point.clone().sub(prev.point).normalize();
            const options=[];
            for(let i=0;i<remaining.length;i++) {
              const item=remaining[i];if(item.neighbour!==seed.neighbour || item.fillet!==seed.fillet)continue;
              const next=sameEnd(end.point,item.a)?item.b:sameEnd(end.point,item.b)?item.a:null;
              if(next && tangent.dot(next.clone().sub(end.point).normalize())>.92 && end.normal.dot(item.normal)>.92)options.push({i,next,item});
            }
            if(!options.length)break;
            const option=options[0];remaining.splice(option.i,1);
            polyline.push({point:option.next.clone(),normal:option.item.normal.clone()});
          }
        }
        chains.push({...seed,a:polyline[0].point,b:polyline[polyline.length-1].point,polyline});
      }
      this.segments=chains;
    }
    this.ownerCache.set(owner,{signature,segments:this.segments});
    const choose=segment=>{
      let best=null;
      const path=segment.polyline || [{point:segment.a,normal:segment.normal},{point:segment.b,normal:segment.normal}];
      for(let i=0;i<path.length-1;i++) {
        const edge=this.snap._edgeCandidate(path[i].point,path[i+1].point,owner,[owner,segment.neighbour]);
        if(!edge)continue;
        // Only the real ends of a seam act as vertices, not tessellation nodes.
        const screenA=this.snap._projectToScreen(path[i].point),screenB=this.snap._projectToScreen(path[i+1].point);
        const endRadius=Math.min(7,this.snap.snapRadiusPx,screenA&&screenB?Math.hypot(screenB.x-screenA.x,screenB.y-screenA.y)*.2:2);
        const ends=(i===0?[path[0]]:[]).concat(i===path.length-2?[path[path.length-1]]:[])
          .map(node=>this.snap._pointCandidate(node.point,'vertex','joint-end',owner,[owner,segment.neighbour])).filter(candidate=>candidate && candidate.distancePx<=endRadius);
        let candidate=ends.sort((a,b)=>a.distancePx-b.distancePx)[0] || edge;
        const length=path[i].point.distanceTo(path[i+1].point);
        let t=length?candidate.point.distanceTo(path[i].point)/length:0;
        const normal=path[i].normal.clone().lerp(path[i+1].normal,t).normalize();
        if(!this.snap._isPointExposed(candidate.point.clone().addScaledVector(normal,.00001))) {
          candidate=edge;t=length?candidate.point.distanceTo(path[i].point)/length:0;
          normal.copy(path[i].normal).lerp(path[i+1].normal,t).normalize();
          if(!this.snap._isPointExposed(candidate.point.clone().addScaledVector(normal,.00001)))continue;
        }
        if(!best || candidate.distancePx<best.distancePx)best={...candidate,normal,snapType:'joint',bimObject:owner,segment};
      }
      return best;
    };
    if(preferred?.owner===owner)return choose(preferred);
    let best=null;
    for(const segment of this.segments) {
      const candidate=choose(segment);
      if(candidate && (!best || candidate.distancePx<best.distancePx-2 || (Math.abs(candidate.distancePx-best.distancePx)<=2 && candidate.depth<best.depth)))best=candidate;
    }
    return best;
  }
}
