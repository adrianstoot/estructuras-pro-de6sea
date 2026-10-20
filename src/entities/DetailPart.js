import * as THREE from 'three';
import { BIMElement } from './BIMElement.js';

export function decodeGeometry(data) {
  const decode = (value, Type) => {
    const bytes = Uint8Array.from(atob(value), character => character.charCodeAt(0));
    return new Type(bytes.buffer);
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(decode(data.position, Float32Array), 3));
  if (data.normal) geometry.setAttribute('normal', new THREE.BufferAttribute(decode(data.normal, Float32Array), 3));
  if (data.uv) geometry.setAttribute('uv', new THREE.BufferAttribute(decode(data.uv, Float32Array), 2));
  if (data.index) geometry.setIndex(new THREE.BufferAttribute(decode(data.index, Uint32Array), 1));
  if (!data.normal) geometry.computeVertexNormals();
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}

/** One physical source component; no welded model-wide selection container. */
export class DetailPart extends BIMElement {
  constructor(params = {}) {
    super('detail-part', params);
    this.color = params.sourceColor || '#64748B';
    this.steelGrade = params.materialKind === 'concrete' ? 'Hormigón · material del detalle' : 'Acero · material del detalle';
    this.designation = params.role || params.sourceName || 'Pieza del nudo';
    this.buildMesh();
  }

  buildMesh() {
    if (!this.params.geometry) return;
    this.mesh = new THREE.Mesh(decodeGeometry(this.params.geometry), this.createMaterial(this.color));
    this.mesh.name = this.designation;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.userData.componentRole = 'imported-detail-part';
    this._applyUserData();
  }
}
