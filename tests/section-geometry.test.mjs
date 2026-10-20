import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PROFILE_CATALOG } from '../src/entities/ProfileCatalog.js';
import { Profile } from '../src/entities/Profile.js';
import { SnapManager } from '../src/core/SnapManager.js';
import { serializeBIMObject, restoreBIMObject } from '../src/core/ProjectSerializer.js';

const near = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected} (±${tolerance})`);

test('Every catalog section has finite moments, exact envelope and centroid distances', () => {
  for (const [series, sizes] of Object.entries(PROFILE_CATALOG)) for (const size of Object.keys(sizes)) {
    const profile = new Profile(series, size, 1.23456);
    const section = profile.sectionGeometry, axes = profile.axisData;
    for (const key of ['area','Ix','Iy','Iu','Iv','ix','iy']) assert.ok(Number.isFinite(axes[key]) && axes[key] > 0, `${series} ${size}: ${key}`);
    near(axes.left + axes.right, section.b);
    near(axes.bottom + axes.top, section.h);
    const box = profile.getBoundingBox(), extent = box.getSize(new THREE.Vector3());
    near(extent.x * 1000, section.b, .0001);
    near(extent.y * 1000, section.h, .0001);
    near(extent.z, 1.23456, 1e-7);
    profile._disposeMesh();
  }
});

test('Circular section agrees with the closed-form area and inertia', () => {
  const p = new Profile('CHS', '114.3x5.0');
  const D = 114.3, d = D - 10;
  near(p.axisData.area, Math.PI * (D * D - d * d) / 4, 1e-7);
  near(p.axisData.Ix, Math.PI * (D ** 4 - d ** 4) / 64, 1e-6);
  near(p.axisData.Iy, p.axisData.Ix, 1e-6);
  near(p.axisData.cx, 0); near(p.axisData.cy, 0);
});

test('HEB, tapered UPN/IPN and L match published nominal benchmarks', () => {
  // ArcelorMittal European Sections: rounded catalog values (cm4, mm).
  const cases = [['HEB','200',5696,2003,100], ['UPN','200',1910,148,20.1],
    ['IPN','200',2140,117,45], ['L','80x8',72.25,72.25,22.6]];
  for (const [series,size,Ix,Iy,left] of cases) {
    const p = new Profile(series,size);
    assert.ok(Math.abs(p.axisData.Ix / 1e4 - Ix) / Ix < .006);
    assert.ok(Math.abs(p.axisData.Iy / 1e4 - Iy) / Iy < .006);
    near(p.axisData.left, left, .06);
  }
});

test('Angular principal axes remove the product of inertia', () => {
  const a = new Profile('L', '80x8').axisData;
  assert.ok(a.Ixy < 0);
  near(a.theta * 180 / Math.PI, 45, 1e-9);
  const product = .5 * (a.Ix - a.Iy) * Math.sin(2 * a.theta) + a.Ixy * Math.cos(2 * a.theta);
  near(product, 0, 1e-7);
  near(a.Iu + a.Iv, a.Ix + a.Iy, 1e-7);
});

test('Centroid insertion remains exact for all quarter-turns, columns and arbitrary scene rotation', () => {
  for (const series of ['L','UPN','SHS','HEB']) for (const roll of [0,90,180,270]) for (const orientation of ['beam','column']) {
    const size = {L:'80x8',UPN:'200',SHS:'100x100x5',HEB:'200'}[series];
    const p = new Profile(series,size,.77,orientation,{sectionRotation:roll,insertionPoint:'centroid'});
    p.setPosition(1.23456,-.99999,2.00001);
    p.mesh.rotation.z += .321;
    near(p.getInertiaPoint().distanceTo(p.mesh.position),0,1e-12);
    const refs = p.getInertiaReferences();
    near(refs.points[0].point.distanceTo(refs.points[2].point),.77,1e-12);
  }
});

test('End-to-end centroid alignment preserves rotation and reaches exact submillimetre gap', () => {
  const source = new Profile('L','80x8',1,'beam',{sectionRotation:90,insertionPoint:'right'});
  const target = new Profile('UPN','200',1.3,'column',{sectionRotation:270,insertionPoint:'top-left'});
  const parent = new THREE.Group(); parent.rotation.y = .456; parent.position.set(2,1,-4); parent.add(source.mesh);
  source.mesh.rotation.set(.31,.22,.71); target.setPosition(-3,.77,1.2);
  const rotation = source.mesh.quaternion.clone(), gap = [.00001,-.00003,.00007];
  source.alignInertiaTo(target,'start','end',gap);
  near(source.getInertiaPoint('start').distanceTo(target.getInertiaPoint('end').add(new THREE.Vector3(...gap))),0,1e-12);
  near(source.mesh.quaternion.angleTo(rotation),0,1e-7);
});

test('Saved profiles retain centroid insertion, rotation, dimensions and axis visibility', () => {
  const source = new Profile('L','80x8',1.4321,'column',{sectionRotation:270,insertionPoint:'centroid',showInertiaAxes:false});
  source.setPosition(1.23456,2.34567,-3.45678);
  const scene = new THREE.Scene();
  const restored = restoreBIMObject(serializeBIMObject(source),{addObject(object){scene.add(object.mesh);}});
  assert.equal(restored.params.showInertiaAxes,false);
  near(restored.getInertiaPoint().distanceTo(source.getInertiaPoint()),0,1e-12);
  near(restored.axisData.Ix,source.axisData.Ix,1e-9);
});

function snapHarness(camera, objects = []) {
  const snap = Object.create(SnapManager.prototype);
  snap.sceneManager = {camera,objects}; snap._rect = {width:1200,height:800};
  snap._pointerPx = new THREE.Vector2(); snap.snapRadiusPx = 9;
  return snap;
}

test('Perspective edge snapping returns the exact world point at different endpoint depths', () => {
  const camera = new THREE.PerspectiveCamera(45,1.5,.01,100);
  camera.position.set(0,0,4); camera.lookAt(0,0,0); camera.updateMatrixWorld(true);
  const snap = snapHarness(camera), a = new THREE.Vector3(-.5,0,0), b = new THREE.Vector3(.5,0,2);
  const expected = a.clone().lerp(b,.32143), screen = snap._projectToScreen(expected);
  snap._pointerPx.set(screen.x,screen.y);
  snap.sceneManager.setCameraRay=(ray,mouse)=>ray.setFromCamera(mouse,camera);
  snap.sceneManager.getSelectableObjects=()=>[];
  const result = snap._edgeCandidate(a,b,null);
  assert.ok(result); near(result.point.distanceTo(expected),0,1e-12);
});

test('Overlapping end-on centroid snaps prefer the nearest end, not the rear end', () => {
  const camera = new THREE.PerspectiveCamera(45,1.5,.01,100);
  camera.position.set(0,0,4); camera.lookAt(0,0,0); camera.updateMatrixWorld(true);
  const profile = new Profile('HEB','200',1);
  const snap = snapHarness(camera,[profile]), screen = snap._projectToScreen(profile.getInertiaPoint('end'));
  snap._pointerPx.set(screen.x,screen.y);
  snap.sceneManager.setCameraRay=(ray,mouse)=>ray.setFromCamera(mouse,camera);
  snap.sceneManager.getSelectableObjects=()=>[];
  const result = snap._findInertiaSnaps();
  assert.equal(result.centroid.feature,'centroid-end');
  near(result.centroid.point.distanceTo(profile.getInertiaPoint('end')),0,1e-12);
});
