import * as THREE from 'three';

// 0.0001 mm in scene metres. Vertices are joined geometrically, never by screen pixels.
const EPS = 1e-7;
const key = p => `${Math.round(p.x / EPS)},${Math.round(p.y / EPS)},${Math.round(p.z / EPS)}`;
const area = points => points.reduce((sum,p,i) => {
  const q=points[(i+1)%points.length]; return sum+p.x*q.y-q.x*p.y;
},0)/2;
const inside = (p,polygon) => {
  let result=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const a=polygon[i],b=polygon[j];
    if((a.y>p.y)!==(b.y>p.y) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)result=!result;
  }
  return result;
};

/** Intersect actual transformed triangles and reconstruct nested solid contours.
 * Disconnected islands and holes (SHS/CHS, webs and VOID openings) remain separate.
 */
export function cutSurface(mesh, plane) {
  const geometry=mesh.geometry, attribute=geometry?.getAttribute('position');
  if(!attribute)return null;
  mesh.updateWorldMatrix(true,false);
  if(!geometry.boundingBox)geometry.computeBoundingBox();
  const bounds=geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
  let min=Infinity,max=-Infinity;
  for(let mask=0;mask<8;mask++) {
    const p=new THREE.Vector3(mask&1?bounds.max.x:bounds.min.x,mask&2?bounds.max.y:bounds.min.y,mask&4?bounds.max.z:bounds.min.z);
    const d=plane.distanceToPoint(p);min=Math.min(min,d);max=Math.max(max,d);
  }
  if(min>=-EPS||max<=EPS)return null;
  const vertices=new Map(), edges=new Map(), adjacency=new Map();
  const index=geometry.index, count=index?.count||attribute.count;
  const triangle=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
  const addEdge=(a,b)=>{
    const ka=key(a),kb=key(b);if(ka===kb)return;
    const id=ka<kb?`${ka}|${kb}`:`${kb}|${ka}`;if(edges.has(id))return;
    vertices.set(ka,a.clone());vertices.set(kb,b.clone());edges.set(id,[ka,kb]);
    for(const [start,end] of [[ka,kb],[kb,ka]]) {
      if(!adjacency.has(start))adjacency.set(start,[]);adjacency.get(start).push({id,end});
    }
  };
  for(let i=0;i<count;i+=3) {
    for(let j=0;j<3;j++)triangle[j].fromBufferAttribute(attribute,index?index.getX(i+j):i+j).applyMatrix4(mesh.matrixWorld);
    const distances=triangle.map(p=>plane.distanceToPoint(p));
    if(distances.every(d=>d>=EPS)||distances.every(d=>d<=-EPS)||distances.every(d=>Math.abs(d)<=EPS))continue;
    const intersections=[];
    for(let j=0;j<3;j++) {
      const k=(j+1)%3,a=triangle[j],b=triangle[k],da=distances[j],db=distances[k];
      if(Math.abs(da)<=EPS)intersections.push(a.clone());
      if((da>EPS&&db<-EPS)||(da<-EPS&&db>EPS))intersections.push(a.clone().lerp(b,da/(da-db)));
    }
    const unique=[...new Map(intersections.map(p=>[key(p),p])).values()];
    if(unique.length===2)addEdge(unique[0],unique[1]);
  }
  const loops=[],used=new Set();
  for(const [id,[start,next]] of edges) {
    if(used.has(id))continue;
    const path=[start], visited=new Set([start]);let current=next,closed=false;used.add(id);
    for(let guard=0;guard<=edges.size;guard++) {
      if(current===start){closed=true;break;}
      if(visited.has(current))break;
      path.push(current);visited.add(current);
      const candidate=adjacency.get(current)?.find(edge=>!used.has(edge.id));
      if(!candidate)break;
      used.add(candidate.id);current=candidate.end;
    }
    // Never bridge an open source surface with an invented closure.
    if(closed&&path.length>=3)loops.push(path.map(k=>vertices.get(k)));
  }
  if(!loops.length)return null;
  const normal=plane.normal.clone();
  const u=new THREE.Vector3().crossVectors(Math.abs(normal.y)<.9?new THREE.Vector3(0,1,0):new THREE.Vector3(0,0,1),normal).normalize();
  const v=new THREE.Vector3().crossVectors(normal,u).normalize();
  const origin=plane.projectPoint(bounds.getCenter(new THREE.Vector3()),new THREE.Vector3());
  const contours=loops.map(points=>points.map(p=>{
    const local=p.clone().sub(origin);return new THREE.Vector2(local.dot(u),local.dot(v));
  })).filter(points=>Math.abs(area(points))>EPS*EPS);
  contours.sort((a,b)=>Math.abs(area(b))-Math.abs(area(a)));
  const depth=contours.map((polygon,i)=>contours.slice(0,i).filter(outer=>inside(polygon[0],outer)).length);
  const positions=[],uvs=[],outlines=[];
  const world=p=>u.clone().multiplyScalar(p.x).addScaledVector(v,p.y);
  for(let i=0;i<contours.length;i++) {
    const polygon=contours[i];
    for(let j=0;j<polygon.length;j++)outlines.push(...world(polygon[j]).toArray(),...world(polygon[(j+1)%polygon.length]).toArray());
    if(depth[i]%2)continue;
    const holes=contours.filter((hole,j)=>depth[j]===depth[i]+1&&inside(hole[0],polygon));
    const all=[...polygon,...holes.flat()];
    for(const face of THREE.ShapeUtils.triangulateShape(polygon,holes)) {
      const [a,b,c]=face.map(index=>all[index]);
      // Plane normals point into the retained volume; cut-face normals point out.
      const outward=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)>0?[face[0],face[2],face[1]]:face;
      for(const index of outward){const p=all[index];positions.push(...world(p).toArray());uvs.push(p.x,p.y);}
    }
  }
  if(!positions.length)return null;
  const cap=new THREE.BufferGeometry();
  cap.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  cap.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  cap.computeVertexNormals();cap.computeBoundingSphere();
  const outline=new THREE.BufferGeometry();outline.setAttribute('position',new THREE.Float32BufferAttribute(outlines,3));
  return {cap,outline,origin};
}
