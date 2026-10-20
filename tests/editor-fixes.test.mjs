import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Fastener } from '../src/entities/Fastener.js';
import { Weld } from '../src/entities/Weld.js';
import { WeldJoints } from '../src/core/WeldJoints.js';
import { Profile } from '../src/entities/Profile.js';
import { Plate } from '../src/entities/Plate.js';
import { SnapManager } from '../src/core/SnapManager.js';
import { serializeBIMObject, createBIMObjectFromState } from '../src/core/ProjectSerializer.js';
import { applyContinuousSteel } from '../src/core/SteelSurface.js';

test('Nut and both washers retain independent dimensions, position and rotation after rebuilding and saving',()=>{
  const bolt=new Fastener('bolt','M16',60,{assemblyMode:'through-bolt'});
  bolt.setPosition(1,2,3);bolt.setRotation(21,32,43);bolt.mesh.scale.set(2,2,2);
  const quaternion=bolt.mesh.quaternion.toArray();
  for(const [i,id] of ['nut','nutWasher','headWasher'].entries()){
    bolt.updateBoltComponent(id,{x:8.75+i,y:30.25+i*20,z:-2.12,rotation:31.25,rx:12.5,rz:23.75,thickness:4.5,
      ...(id==='nut'?{acrossFlats:30}:{innerDiameter:18,outerDiameter:42})});
    const mesh=bolt.mesh.children.find(child=>child.userData.fastenerComponentId===id);
    assert.ok(Math.abs(mesh.position.y-(30.25+i*20)/1000)<1e-12);
  }
  assert.deepEqual(bolt.mesh.position.toArray(),[1,2,3]);assert.deepEqual(bolt.mesh.quaternion.toArray(),quaternion);
  assert.deepEqual(bolt.mesh.scale.toArray(),[2,2,2]);
  const restored=createBIMObjectFromState(serializeBIMObject(bolt));
  assert.deepEqual(restored.getBoltComponents(),bolt.getBoltComponents());
});

test('Fillet and surface beads have outward winding, closed positive volume and no degenerate triangles',()=>{
  for(const fillet of [true,false]){
    const weld=new Weld([0,0,0],[.2,0,0],.005,{normal:[0,1,1],fillet});
    const geometry=weld.mesh.children[0].geometry,position=geometry.attributes.position,index=geometry.index;
    let volume=0;
    for(let i=0;i<index.count;i+=3){
      const [a,b,c]=[0,1,2].map(j=>new THREE.Vector3().fromBufferAttribute(position,index.getX(i+j)));
      volume+=a.dot(b.clone().cross(c))/6;
      assert.ok(new THREE.Triangle(a,b,c).getArea()>1e-15);
    }
    assert.ok(volume>0,`Outward signed volume: ${volume}`);
  }
});

test('A pending weld cannot jump to a different contact segment',()=>{
  const owner={mesh:new THREE.Group()},snap={_edgeCandidate:()=>null,_pointCandidate:()=>null};
  const joints=new WeldJoints({objects:[]},snap);
  assert.equal(joints.pick(owner,{owner,a:new THREE.Vector3(),b:new THREE.Vector3(1,0,0)}),null);
});

test('Exact profile-to-base contact is picked despite Float32 rounding and an edge-on camera',()=>{
  const profile=new Profile('SHS','100x100x5',.2,'column');profile.setPosition(0,.11,0);
  const plate=new Plate('base',.3,.3,.02);plate.setRotation(-90,0,0);
  const scene=new THREE.Scene();scene.add(profile.mesh,plate.mesh);scene.updateMatrixWorld(true);
  const camera=new THREE.OrthographicCamera(-.2,.2,.14,-.14,.001,10);
  camera.position.set(0,.11,1);camera.lookAt(0,.11,0);camera.updateMatrixWorld(true);
  const manager={scene,camera,objects:[profile,plate],setCameraRay:(ray,mouse)=>ray.setFromCamera(mouse,camera),getSelectableObjects:()=>[profile.mesh,plate.mesh]};
  const snap=new SnapManager(manager,{});snap._rect={width:750,height:510};
  const expected=new THREE.Vector3(-.0425,.01,.05),screen=snap._projectToScreen(expected);snap._pointerPx.set(screen.x,screen.y);
  const joint=new WeldJoints(manager,snap).pick(profile);
  assert.ok(joint,'Visible contact must be detected');assert.ok(joint.point.distanceTo(expected)<1e-8);
});

test('Iron grain uses physical 3D coordinates without an image, tiles or reflections',()=>{
  const material=new THREE.MeshStandardMaterial(),geometry=new THREE.BoxGeometry(1,3,1);
  applyContinuousSteel(material,geometry,true);
  const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <opaque_fragment>'};
  material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/ironGrain\(vSteelPosition\*5000.0\)/);
  assert.doesNotMatch(shader.fragmentShader,/texture2D/);
  assert.match(shader.fragmentShader,/outgoingLight = diffuseColor.rgb\*ironForm \+ totalEmissiveRadiance/);
  assert.match(shader.vertexShader,/steelFrame \* vec4\(position/);
});

test('Each assembly part can be removed, saved, restored and edited independently',()=>{
  const bolt=new Fastener('bolt','M16',60,{assemblyMode:'through-bolt'});
  for(const id of ['bolt','nut','nutWasher','headWasher']) {
    bolt.updateBoltComponent(id,{enabled:false,removed:true});
    assert.equal(bolt.mesh.children.some(child=>child.userData.fastenerComponentId===id),false);
    const saved=createBIMObjectFromState(serializeBIMObject(bolt));
    assert.equal(saved.getEditableBoltComponents().find(part=>part.id===id).enabled,false);
    bolt.updateBoltComponent(id,{enabled:true,x:12.34,y:25.67,z:-8.9,rx:23,rz:17,rotation:32});
    const part=bolt.mesh.children.find(child=>child.userData.fastenerComponentId===id);
    assert.ok(part);assert.ok(Math.abs(part.position.x-.01234)<1e-12);
  }
});

function weldTestScene(objects,target,eye) {
  const scene=new THREE.Scene();scene.add(...objects.map(o=>o.mesh));scene.updateMatrixWorld(true);
  const camera=new THREE.OrthographicCamera(-.3,.3,.3,-.3,.001,10);camera.position.copy(eye);camera.lookAt(target);camera.updateMatrixWorld(true);
  const manager={scene,camera,objects,setCameraRay:(ray,mouse)=>ray.setFromCamera(mouse,camera),getSelectableObjects:()=>objects.map(o=>o.mesh)};
  const snap=new SnapManager(manager,{});snap._rect={width:900,height:900};
  const screen=snap._projectToScreen(target);snap._pointerPx.set(screen.x,screen.y);
  return {manager,snap,joints:new WeldJoints(manager,snap)};
}

test('All four lateral contacts remain pickable on a rotated profile, including outside its silhouette',()=>{
  for(const angle of [0,37])for(const [x,z] of [[.05,0],[-.05,0],[0,.05],[0,-.05]]) {
    const profile=new Profile('SHS','100x100x5',.2,'column');profile.setPosition(0,.11,0);
    const plate=new Plate('base',.3,.3,.02);plate.setRotation(-90,0,0);
    const rotation=new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(angle));profile.mesh.quaternion.premultiply(new THREE.Quaternion().setFromRotationMatrix(rotation));
    const target=new THREE.Vector3(x,.01,z).applyMatrix4(rotation),eye=target.clone().add(new THREE.Vector3(x*16,.15,z*16).applyMatrix4(rotation));
    const {joints}=weldTestScene([profile,plate],target,eye);
    const candidate=joints.pickNear(null);
    assert.ok(candidate,`side ${x},${z} rotation ${angle}`);
    assert.ok(candidate.point.distanceTo(target)<1e-6);
  }
});

test('Butt joints are surface seams and a one millimetre gap is rejected',()=>{
  const a=new Profile('SHS','100x100x5',.2,'column');a.setPosition(0,.1,0);
  const b=new Profile('SHS','100x100x5',.2,'column');b.setPosition(0,.3,0);
  const target=new THREE.Vector3(.05,.2,0),eye=new THREE.Vector3(1,.3,0);
  const {joints}=weldTestScene([a,b],target,eye);
  const candidate=joints.pickNear(a);assert.ok(candidate);assert.equal(candidate.segment.fillet,false);
  b.setPosition(0,.301,0);assert.equal(joints.pickNear(a),null);
});

test('HEB–IPE joints detect flange ends and both web sides from their exposed cameras',()=>{
  for(const [x,y] of [[0,.12],[0,.32],[.0028,.22],[-.0028,.22],[.05,.12425],[-.05,.12425]]){
    const column=new Profile('HEB','200',.7,'column');column.setPosition(0,.36,0);
    const beam=new Profile('IPE','200',.4,'beam');beam.setPosition(0,.22,.3);
    const target=new THREE.Vector3(x,y,.1),eye=target.clone().add(new THREE.Vector3(x<0?-.5:.5,y===.12?-.3:.3,.8));
    const {joints}=weldTestScene([column,beam],target,eye);
    const joint=joints.pickNear(beam);assert.ok(joint,`${x},${y}`);assert.ok(joint.point.distanceTo(target)<1e-5,`${x},${y}: ${joint.point.toArray()}`);
  }
});

test('Circular tube contact is chained and curved welds survive saving with their actual arc length',()=>{
  const tube=new Profile('CHS','114.3x5.0',.2,'column');tube.setPosition(0,.11,0);
  const plate=new Plate('base',.3,.3,.02);plate.setRotation(-90,0,0);
  const target=new THREE.Vector3(.05715,.01,0),{joints}=weldTestScene([tube,plate],target,new THREE.Vector3(1,.2,0));
  const joint=joints.pick(tube);assert.ok(joint);assert.ok(joint.segment.polyline.length>16);
  const path=[{point:[0,0,0],normal:[0,1,0]},{point:[.05,0,.02],normal:[0,1,0]},{point:[.10,0,0],normal:[0,1,0]}];
  const weld=new Weld(path[0].point,path[2].point,.005,{fillet:true,path});
  assert.ok(weld.designation.includes('108'));
  const saved=createBIMObjectFromState(serializeBIMObject(weld));assert.deepEqual(saved.params.path,path);
  assert.ok(saved.mesh.children[0].geometry.boundingBox===null);
});


// Heat must affect the displayed bead, rather than a discarded material clone.
import {SceneManager} from '../src/core/SceneManager.js';
import {WeldTool} from '../src/tools/WeldTool.js';
test('Display changes preserve weld heat and spark particles have visible, untonemapped colors',()=>{
  const weld=new Weld([0,0,0],[.1,0,0],.005,{fillet:true,normal:[0,1,1]});
  const material=weld.mesh.children[0].material;
  for(const mode of ['pbr','clay','pbr'])SceneManager.prototype._applyVisualModeToObject.call({_visualMode:mode},weld);
  assert.equal(weld.mesh.children[0].material,material);weld.setHeat(1);assert.ok(material.emissiveIntensity>1);
  weld.setSelected(true);assert.ok(material.emissive.r>.9);assert.ok(material.emissiveIntensity>1);
  const previous=globalThis.requestAnimationFrame;globalThis.requestAnimationFrame=()=>1;
  try {
    const tool=new WeldTool({scene:new THREE.Scene()},null);
    tool._emitSparks(weld,new THREE.Vector3(.1,0,0),new THREE.Vector3(0,1,0));
    const effect=[...tool._effects][0];assert.ok(effect);assert.equal(effect.material.toneMapped,false);assert.equal(effect.positions.length,96);
    tool._removeEffect(effect);assert.equal(weld._heatLevel,0);
  } finally {globalThis.requestAnimationFrame=previous;}
});

import {PROFILE_CATALOG} from '../src/entities/ProfileCatalog.js';
test('Every profile family exposes its actual perimeter contact to a base plate',()=>{
  for(const series of Object.keys(PROFILE_CATALOG)) {
    const size=Object.keys(PROFILE_CATALOG[series])[0],profile=new Profile(series,size,.2,'column');profile.setPosition(0,.11,0);
    const plate=new Plate('base',2,2,.02);plate.setRotation(-90,0,0);
    const {manager,snap,joints}=weldTestScene([profile,plate],new THREE.Vector3(0,.01,0),new THREE.Vector3(1,1,1));
    joints.pick(profile);assert.ok(joints.segments.length,series);
    let visible=0;
    for(const segment of joints.segments) {
      const path=segment.polyline,target=path[Math.floor((path.length-1)/2)].point.clone().lerp(path[Math.floor((path.length-1)/2)+1].point,.5);
      const mid=Math.floor((path.length-1)/2),normal=path[mid].normal.clone().add(path[mid+1].normal).normalize();
      manager.camera.position.copy(target).addScaledVector(normal,1);manager.camera.lookAt(target);manager.camera.updateMatrixWorld(true);
      const screen=snap._projectToScreen(target);snap._pointerPx.set(screen.x,screen.y);
      const candidate=joints.pick(profile,segment);if(candidate)visible++;
    }
    assert.ok(visible>0,`exposed perimeter of ${series}`);
  }
});
