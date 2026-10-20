import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Profile } from '../src/entities/Profile.js';
import { Weld } from '../src/entities/Weld.js';
import { WeldTool } from '../src/tools/WeldTool.js';
import { SnapManager } from '../src/core/SnapManager.js';
import { SceneManager } from '../src/core/SceneManager.js';
import { serializeBIMObject, createBIMObjectFromState } from '../src/core/ProjectSerializer.js';

test('Two pointer clicks create an IPE butt weld in perspective; a gap creates none', () => {
  for (const gap of [0, .001]) {
    const a=new Profile('IPE','200',1),b=new Profile('IPE','200',1); b.setPosition(0,0,1+gap);
    const scene=new THREE.Scene();scene.add(a.mesh,b.mesh);scene.updateMatrixWorld(true);
    const camera=new THREE.PerspectiveCamera(45,1.5,.001,100);
    camera.position.set(.8,.6,1.3);camera.lookAt(0,0,.5);camera.updateMatrixWorld(true);
    const rect={left:20,top:40,width:900,height:600};
    const m={scene,camera,raycaster:new THREE.Raycaster(),objects:[a,b],renderer:{domElement:{style:{},getBoundingClientRect:()=>rect,addEventListener(){},removeEventListener(){},dispatchEvent(){}}},
      getSelectableObjects:()=>[a.mesh,b.mesh],setCameraRay:(ray,mouse)=>ray.setFromCamera(mouse,camera),
      addObject(object){this.objects.push(object);scene.add(object.mesh);}};
    const tool=new WeldTool(m,new SnapManager(m,{}));tool.setActive(true);
    for(const point of [new THREE.Vector3(-.05,.1,.5),new THREE.Vector3(.05,.1,.5)]){
      const p=point.clone().project(camera);
      tool.handleClick({button:0,clientX:rect.left+(p.x+1)*rect.width/2,clientY:rect.top+(1-p.y)*rect.height/2});
    }
    const welds=m.objects.filter(o=>o.type==='weld');
    assert.equal(welds.length,gap?0:1);
    if(!gap){assert.ok(Math.abs(welds[0].getLength()-.1)<1e-7);assert.equal(welds[0].params.fillet,false);}
    tool.dispose();
  }
});

test('Curved weld geometry, not just metadata, survives current and older project saves',()=>{
  const path=[{point:[0,0,0],normal:[0,1,0]},{point:[.05,0,.02],normal:[0,1,0]},{point:[.1,0,0],normal:[0,1,0]}];
  const original=new Weld(path[0].point,path[2].point,.005,{fillet:true,path});
  for(const legacy of [false,true]){
    const state=serializeBIMObject(original);if(legacy)delete state.weld.path;
    const restored=createBIMObjectFromState(state);
    assert.deepEqual(restored.mesh.children[0].geometry.attributes.position.array,original.mesh.children[0].geometry.attributes.position.array);
    assert.ok(Math.abs(restored.getLength()-.107703296)<1e-8);
  }
});

test('Fit all cancels previous camera motion and frames translated solids in narrow viewports',()=>{
  for(const aspect of [.5,1.7]){
    const profile=new Profile('IPE','200',6);profile.setPosition(50,12,-20);
    const camera=new THREE.PerspectiveCamera(45,aspect,.01,2000);camera.position.set(.001,.001,.001);camera.zoom=100;
    const m={objects:[profile],camera,_cameraMode:'perspective',cancelCameraMotion(){this.cancelled=true;},_updateZoomLabel(){},
      orbitControls:{target:new THREE.Vector3(),minDistance:.1,update(){camera.lookAt(this.target);camera.updateMatrixWorld(true);}}};
    SceneManager.prototype.fitAll.call(m,1.25);
    assert.equal(m.cancelled,true);assert.equal(camera.zoom,1);
    const box=new THREE.Box3().setFromObject(profile.mesh);
    for(let mask=0;mask<8;mask++){
      const p=new THREE.Vector3(mask&1?box.max.x:box.min.x,mask&2?box.max.y:box.min.y,mask&4?box.max.z:box.min.z).project(camera);
      assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1&&Math.abs(p.z)<1,`${aspect}: ${p.toArray()}`);
    }
  }
});
