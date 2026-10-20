import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Profile } from '../src/entities/Profile.js';
import { getSizes } from '../src/entities/ProfileCatalog.js';
import { serializeBIMObject, createBIMObjectFromState } from '../src/core/ProjectSerializer.js';

const solid = profile => profile.sectionGroup.children[0];
const throughWeb = (profile, y, z, direction = 1) => {
  profile.mesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(-direction, y, z), new THREE.Vector3(direction, 0, 0));
  return ray.intersectObject(profile.mesh, true);
};

test('VOID catalogue, actual dimensions and symmetric six-hole layout', () => {
  assert.ok(getSizes('VOID').includes('300'));
  const p = new Profile('VOID', '300', 3);
  const bounds = new THREE.Box3().setFromObject(p.mesh).getSize(new THREE.Vector3());
  assert.ok(Math.abs(bounds.x - .15) < 1e-7);
  assert.ok(Math.abs(bounds.y - .45) < 1e-7);
  assert.ok(Math.abs(bounds.z - 3) < 1e-7);
  assert.equal(p.voidLayout.count, 6);
  assert.equal(p.voidLayout.actualEndMargin, 195);
  assert.equal(p.sectionGeometry.r, 15);
});

test('all hexagonal openings pass through the web from both sides; posts and flanges remain solid', () => {
  const p = new Profile('VOID', '300', 3);
  for (const hex of p.voidLayout.openings) {
    const z = (hex[0][0] + hex[3][0]) / 2000 - 1.5;
    for (const direction of [-1, 1]) assert.equal(throughWeb(p, 0, z, direction).length, 0);
    assert.ok(throughWeb(p, .21, z).length > 0, 'the flange must not be cut');
    assert.ok(throughWeb(p, .18, z).length > 0, 'web above the opening remains solid');
  }
  assert.ok(throughWeb(p, 0, -1.4).length > 0, 'solid end');
  assert.ok(throughWeb(p, 0, 0).length > 0, 'solid web post');
});

test('opening walls face into the holes and agree with geometric triangle winding', () => {
  const p = new Profile('VOID', '300', 3), g = solid(p).geometry;
  const pos = g.attributes.position, normal = g.attributes.normal;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    const n = b.sub(a).cross(c.sub(a)).normalize();
    if (n.lengthSq() < .1) continue;
    assert.ok(n.dot(new THREE.Vector3().fromBufferAttribute(normal, i)) > .98, `triangle ${i / 3}`);
  }
});

test('closed model volume matches reported mass including actual removed steel', () => {
  const p = new Profile('VOID', '300', 3), pos = solid(p).geometry.attributes.position;
  let volume = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(pos, i);
    const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1);
    const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2);
    volume += a.dot(b.cross(c)) / 6;
  }
  assert.ok(volume > 0);
  // Circular root fillets are tessellated; nominal integration is analytic.
  assert.ok(Math.abs(volume * 7850 - p.mass) / p.mass < .001);
});

test('custom dimensions, rotation, colour and geometry survive project save/reload', () => {
  const p = new Profile('VOID', '240', 2.8, 'beam', {
    voidHeight: 420, voidOpeningHeight: 210, voidOpeningWidth: 300,
    voidPitch: 400, voidEndMargin: 100, sectionRotation: 90,
  });
  p.setColor('#DC2626');
  const restored = createBIMObjectFromState(serializeBIMObject(p));
  assert.deepEqual(restored.params, p.params);
  assert.equal(restored.voidLayout.count, p.voidLayout.count);
  assert.equal(restored.color, '#DC2626');
  assert.equal(solid(restored).geometry.attributes.position.count, solid(p).geometry.attributes.position.count);
  assert.ok(Math.abs(restored.mass - p.mass) < 1e-9);
});

test('short members have closed ends; oversized holes cannot touch the root fillets', () => {
  const short = new Profile('VOID', '300', .2);
  assert.equal(short.voidLayout.count, 0);
  assert.ok(throughWeb(short, 0, 0).length > 0);
  const p = new Profile('VOID', '300', 3, 'beam', { voidOpeningHeight: 900, voidPitch: 100 });
  assert.ok(p.voidLayout.openingHeight < p.sectionGeometry.clearDepth);
  assert.ok(p.voidLayout.pitch > p.voidLayout.openingWidth);
  for (const key of ['position', 'normal', 'uv']) assert.ok([...solid(p).geometry.attributes[key].array].every(Number.isFinite));
});
