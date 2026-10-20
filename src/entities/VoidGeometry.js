import * as THREE from 'three';

const positive = (value, fallback) => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback;

/** Castellated IPE: dimensions in mm, openings symmetrical about the web. */
export function resolveVoidLayout(data, length, params = {}) {
  const h = Math.max(data.baseH, positive(params.voidHeight, data.h));
  const clearDepth = h - 2 * data.tf - 2 * data.r;
  const openingHeight = Math.min(positive(params.voidOpeningHeight, data.baseH), clearDepth - 2 * data.tw);
  const openingWidth = positive(params.voidOpeningWidth, data.baseH * 1.2);
  const pitch = Math.max(positive(params.voidPitch, data.baseH * 1.5), openingWidth + Math.max(10, 2 * data.tw));
  const endMargin = Number.isFinite(Number(params.voidEndMargin)) && Number(params.voidEndMargin) >= 0
    ? Math.max(data.tw, Number(params.voidEndMargin)) : data.baseH / 2;
  const lengthMm = Math.max(1, length * 1000);
  const count = Math.max(0, Math.floor((lengthMm - 2 * endMargin - openingWidth + 1e-8) / pitch) + 1);
  const firstCenter = (lengthMm - (count - 1) * pitch) / 2;
  const openings = Array.from({ length: count }, (_, i) => {
    const z = firstCenter + i * pitch, w = openingWidth / 2, y = openingHeight / 2;
    // Six flat cut faces, pointed in the member direction, as in the reference.
    return [[z - w, 0], [z - w / 2, -y], [z + w / 2, -y],
      [z + w, 0], [z + w / 2, y], [z - w / 2, y]];
  });
  return { h, clearDepth, openingHeight, openingWidth, pitch, endMargin,
    actualEndMargin: count ? firstCenter - openingWidth / 2 : lengthMm / 2,
    count, lengthMm, openings, openingArea: .75 * openingWidth * openingHeight };
}

/**
 * Carve the flat web faces of the filleted I-section and replace them with
 * triangulated faces containing real holes and the six through-thickness walls.
 * Flanges, root radii and end caps retain the exact original section contour.
 */
export function buildVoidGeometry(section, layout, curveSegments = 32) {
  const original = new THREE.ExtrudeGeometry(section.shape, {
    depth: layout.lengthMm, bevelEnabled: false, curveSegments,
  });
  if (!layout.count) return original;
  const positions = [], normals = [], uvs = [];
  const pos = original.getAttribute('position'), normal = original.getAttribute('normal'), uv = original.getAttribute('uv');
  const halfWeb = section.tw / 2, halfClear = section.clearDepth / 2, eps = .002;
  for (let i = 0; i < pos.count; i += 3) {
    const webFace = [i, i + 1, i + 2].every(j =>
      Math.abs(Math.abs(pos.getX(j)) - halfWeb) < eps &&
      Math.abs(pos.getY(j)) <= halfClear + eps && Math.abs(normal.getX(j)) > .999);
    if (webFace) continue;
    for (let j = i; j < i + 3; j++) {
      positions.push(pos.getX(j), pos.getY(j), pos.getZ(j));
      normals.push(normal.getX(j), normal.getY(j), normal.getZ(j));
      uvs.push(uv.getX(j), uv.getY(j));
    }
  }
  const face = new THREE.Shape();
  face.moveTo(0, -halfClear); face.lineTo(layout.lengthMm, -halfClear);
  face.lineTo(layout.lengthMm, halfClear); face.lineTo(0, halfClear); face.closePath();
  for (const vertices of layout.openings) {
    const hole = new THREE.Path();
    vertices.forEach(([z, y], i) => i ? hole.lineTo(z, y) : hole.moveTo(z, y));
    hole.closePath(); face.holes.push(hole);
  }
  const indexed = new THREE.ShapeGeometry(face), flat = indexed.toNonIndexed();
  const flatPos = flat.getAttribute('position');
  for (const side of [-1, 1]) for (let i = 0; i < flatPos.count; i += 3) {
    // (z,y) -> (x,y,z) reverses orientation: reverse the positive-x face.
    for (const j of side === 1 ? [i, i + 2, i + 1] : [i, i + 1, i + 2]) {
      const z = flatPos.getX(j), y = flatPos.getY(j);
      positions.push(side * halfWeb, y, z); normals.push(side, 0, 0); uvs.push(z, y);
    }
  }
  for (const vertices of layout.openings) for (let i = 0; i < vertices.length; i++) {
    const [za, ya] = vertices[i], [zb, yb] = vertices[(i + 1) % vertices.length];
    const n = new THREE.Vector3(0, zb - za, ya - yb).normalize();
    const edgeLength = Math.hypot(zb - za, yb - ya);
    const corners = [[halfWeb, ya, za], [-halfWeb, ya, za], [-halfWeb, yb, zb], [halfWeb, yb, zb]];
    const coords = [[0, 0], [section.tw, 0], [section.tw, edgeLength], [0, edgeLength]];
    for (const j of [0, 1, 2, 0, 2, 3]) {
      positions.push(...corners[j]); normals.push(n.x, n.y, n.z); uvs.push(...coords[j]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  original.dispose(); indexed.dispose(); flat.dispose();
  return geometry;
}
