import * as THREE from 'three';

/** A transient gizmo pivot. Members stay independent children of the scene. */
export class SelectionTransform {
  constructor(scene) {
    this.scene=scene; this.members=[];
    this.pivot=new THREE.Object3D(); this.pivot.name='Pivote temporal de multiselección';
    this.initialInverse=new THREE.Matrix4(); this.originals=new Map();
  }
  setMembers(objects) {
    this.clear(); this.members=objects.filter(object=>object?.mesh);
    const bounds=new THREE.Box3();
    this.members.forEach(object=>{object.mesh.updateWorldMatrix(true,true); bounds.union(new THREE.Box3().setFromObject(object.mesh));});
    if(bounds.isEmpty())return null;
    this.pivot.position.copy(bounds.getCenter(new THREE.Vector3()));
    this.pivot.quaternion.identity(); this.pivot.scale.set(1,1,1); this.scene.add(this.pivot);
    this.begin(); return this.pivot;
  }
  begin() {
    this.pivot.updateWorldMatrix(true,false); this.initialInverse.copy(this.pivot.matrixWorld).invert();
    this.originals.clear();
    for(const object of this.members){object.mesh.updateWorldMatrix(true,false);this.originals.set(object,object.mesh.matrixWorld.clone());}
  }
  apply() {
    this.pivot.updateWorldMatrix(true,false);
    const delta=this.pivot.matrixWorld.clone().multiply(this.initialInverse);
    for(const object of this.members){
      const original=this.originals.get(object); if(!original)continue;
      const world=delta.clone().multiply(original), parent=object.mesh.parent;
      if(parent){parent.updateWorldMatrix(true,false);world.premultiply(parent.matrixWorld.clone().invert());}
      world.decompose(object.mesh.position,object.mesh.quaternion,object.mesh.scale);
      object.mesh.updateMatrixWorld(true);
    }
  }
  clear() { this.pivot.removeFromParent(); this.members=[]; this.originals.clear(); }
}
