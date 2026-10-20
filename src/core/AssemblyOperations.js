import * as THREE from 'three';
import {serializeBIMObject,createBIMObjectFromState} from './ProjectSerializer.js';

export const newAssemblyId = () => `group-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

/** Copy with new object AND group IDs, keeping all relative component poses. */
export function cloneSelection(objects, offset = new THREE.Vector3(.3,0,.3)) {
  const states=objects.map(serializeBIMObject), objectIds=new Map(), groupIds=new Map();
  const copies=states.map(state=>{const original=state.id;delete state.id;const copy=createBIMObjectFromState(state);objectIds.set(original,copy.id);return copy;});
  const groupKeys=new Set(['assemblyId','detailInstanceId','templateInstanceId','boltGroupId']);
  const remap=value=>{
    if(Array.isArray(value))return value.map(remap);
    if(!value||typeof value!=='object')return objectIds.get(value)||value;
    return Object.fromEntries(Object.entries(value).map(([key,item])=>{
      if(groupKeys.has(key)&&item){if(!groupIds.has(item))groupIds.set(item,newAssemblyId());return [key,groupIds.get(item)];}
      return [key,remap(item)];
    }));
  };
  copies.forEach((copy,i)=>{
    copy.params=remap(states[i].params);
    copy.mesh.position.fromArray(states[i].position).add(offset);
    copy.mesh.quaternion.fromArray(states[i].quaternion);copy.mesh.scale.fromArray(states[i].scale);
    if(copy.type==='weld'){
      const weld=remap(states[i].weld);copy.bindings=weld?.bindings||copy.bindings;
      copy.pointA?.add(offset);copy.pointB?.add(offset);copy.updateMesh();
    }
    copy._applyUserData();
  });
  return copies;
}
