import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {CONSTRUCTION_DETAILS,DETAIL_CATEGORIES} from '../src/core/ConstructionCatalog.js';
import {DetailPart} from '../src/entities/DetailPart.js';
import {serializeBIMObject,createBIMObjectFromState} from '../src/core/ProjectSerializer.js';
import {cloneSelection} from '../src/core/AssemblyOperations.js';
import {SelectionTransform} from '../src/core/SelectionTransform.js';
import {SelectTool} from '../src/tools/SelectTool.js';

const load=async id=>JSON.parse(await readFile(`public/construction-details/models/${id}.json`,'utf8'));
const members=async(id='p1-21')=>{
  const data=await load(id);
  return data.parts.map(part=>{const object=new DetailPart({...part,assemblyId:'original',detailInstanceId:'original',detailId:id});object.mesh.position.fromArray(part.position);return object;});
};
const near=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);

test('all 34 source details and 931 independent source components are present and classified',async()=>{
  assert.equal(CONSTRUCTION_DETAILS.length,34);
  let count=0;
  for(const detail of CONSTRUCTION_DETAILS){
    assert.ok(DETAIL_CATEGORIES.some(category=>category.id===detail.category));
    const data=await load(detail.id);count+=data.parts.length;
    const bounds=new THREE.Box3();
    for(const part of data.parts){
      const object=new DetailPart(part);object.mesh.position.fromArray(part.position);bounds.union(new THREE.Box3().setFromObject(object.mesh));
      assert.ok([...object.mesh.geometry.attributes.position.array].every(Number.isFinite));
      assert.ok([...object.mesh.geometry.attributes.normal.array].every(Number.isFinite));
      assert.ok([...object.mesh.geometry.index.array].every(index=>index<object.mesh.geometry.attributes.position.count));
      object._disposeMesh();
    }
    near(bounds.min.y,0);
    bounds.getSize(new THREE.Vector3()).toArray().forEach((value,i)=>near(value,data.size[i]));
    assert.ok((await readFile(`public/${detail.thumbnail}`)).length>100);
    assert.ok((await readFile(`public/${detail.source}`)).length>100);
  }
  assert.equal(count,931);
});

test('every component round-trips through save/load without merging, exploding or changing geometry',async()=>{
  for(const object of await members('p3-1')){
    object.mesh.rotation.set(.1,.3,-.2);object.setColor('#DC2626');
    const state=serializeBIMObject(object), restored=createBIMObjectFromState(state);
    // Restore transform exactly as ProjectSerializer.restoreBIMObject does.
    restored.mesh.position.fromArray(state.position);restored.mesh.quaternion.fromArray(state.quaternion);restored.mesh.scale.fromArray(state.scale);
    assert.deepEqual(serializeBIMObject(restored),state);
    assert.deepEqual(restored.mesh.geometry.attributes.position.array,object.mesh.geometry.attributes.position.array);
  }
});

test('normal click selects one part; Ctrl-click selects the whole nudo; Shift adds a single piece',async()=>{
  const objects=await members(), attachments=[];
  const scene={objects,attachSelection:items=>attachments.push(items),clearHover:()=>{}};
  const selection=new SelectTool(scene,null,()=>{});
  selection.selectObject(objects[0]);assert.equal(selection.selectedSet.size,1);
  selection.selectObject(objects[0],{ctrlKey:true});assert.equal(selection.selectedSet.size,objects.length);
  selection.selectObject(objects[0],{ctrlKey:true});assert.equal(selection.selectedSet.size,0);
  selection.selectObject(objects[1]);selection.selectObject(objects[2],{shiftKey:true});assert.equal(selection.selectedSet.size,2);
  selection.selectObject(objects[3]);assert.equal(selection.selectedSet.size,1);
  assert.equal(attachments.at(-1)[0],objects[3]);
});

test('whole-group movement uses an exact shared delta and leaves every member independently parented',async()=>{
  const scene=new THREE.Scene(),objects=await members();objects.forEach(object=>scene.add(object.mesh));
  const starts=objects.map(object=>object.mesh.position.clone()), transform=new SelectionTransform(scene);
  transform.setMembers(objects);transform.begin();transform.pivot.position.add(new THREE.Vector3(1.23456,-.0789,2.5));transform.apply();
  objects.forEach((object,i)=>{
    assert.equal(object.mesh.parent,scene);
    near(object.mesh.position.x-starts[i].x,1.23456,1e-12);near(object.mesh.position.y-starts[i].y,-.0789,1e-12);near(object.mesh.position.z-starts[i].z,2.5,1e-12);
  });
  transform.begin();transform.pivot.position.add(new THREE.Vector3(-1.23456,.0789,-2.5));transform.apply();
  objects.forEach((object,i)=>near(object.mesh.position.distanceTo(starts[i]),0,1e-12));
});

test('rotate the full detail about the group pivot without breaking its relative geometry',async()=>{
  const scene=new THREE.Scene(),objects=await members();objects.forEach(object=>scene.add(object.mesh));
  const initial=objects.map(object=>object.mesh.position.clone()), transform=new SelectionTransform(scene);
  transform.setMembers(objects);const center=transform.pivot.position.clone();transform.begin();transform.pivot.rotation.y=Math.PI/2;transform.apply();
  objects.forEach((object,i)=>near(object.mesh.position.distanceTo(initial[i].clone().sub(center).applyAxisAngle(new THREE.Vector3(0,1,0),Math.PI/2).add(center)),0,1e-10));
});

test('copy gives every piece a new ID and gives the new assembly an independent identity',async()=>{
  const originals=await members('p3-1'),copies=cloneSelection(originals,new THREE.Vector3(.00321,0,-.00012));
  assert.equal(copies.length,originals.length);
  const ids=new Set(originals.map(object=>object.id));assert.equal(new Set(copies.map(object=>object.id)).size,copies.length);
  const groups=new Set(copies.map(object=>object.params.assemblyId));assert.equal(groups.size,1);assert.ok(!groups.has('original'));
  copies.forEach((copy,i)=>{
    assert.ok(!ids.has(copy.id));assert.equal(copy.params.detailInstanceId,copy.params.assemblyId);
    near(copy.mesh.position.x-originals[i].mesh.position.x,.00321,1e-12);
    near(copy.mesh.position.z-originals[i].mesh.position.z,-.00012,1e-12);
    assert.deepEqual(copy.params.geometry,originals[i].params.geometry);
  });
});
