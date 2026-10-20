import * as THREE from 'three';
import { BIMElement } from './BIMElement.js';
import { getProfileData, getEngineeringData } from './ProfileCatalog.js';
import { buildVoidGeometry } from './VoidGeometry.js';

/** Nominal section in XY, member length in local Z. Scene units: metres. */
export class Profile extends BIMElement {
  constructor(series = 'IPE', size = '200', length = 1, orientation = 'beam', options = {}) {
    super('profile', {
      series, size, length, orientation,
      sectionRotation: Number(options.sectionRotation ?? 0),
      insertionPoint: options.insertionPoint || 'center',
      showInertiaAxes: options.showInertiaAxes !== false,
      role: options.role || null, assemblyId: options.assemblyId || null,
      templateInstanceId: options.templateInstanceId || null,
      detailLevel: options.detailLevel || 'standard', endTreatment: options.endTreatment || 'square-cut',
      ...Object.fromEntries(['voidHeight', 'voidOpeningHeight', 'voidOpeningWidth', 'voidPitch', 'voidEndMargin']
        .filter(key => options[key] != null).map(key => [key, Number(options[key])])),
    });
    this._computeProperties();
    this.buildMesh();
  }

  _computeProperties() {
    const eng = getEngineeringData(this.params.series, this.params.size, this.params.length, this.steelGrade, this.params);
    if (!eng) return;
    this.designation = eng.designation;
    this.area = eng.area;
    this.mass = eng.mass;
    this.tw = eng.tw;
    this.tf = eng.tf;
    this.engineeringData = eng;
    this.sectionGeometry = eng.sectionGeometry;
    this.axisData = eng.axisData;
    this.voidLayout = eng.voidLayout;
    if (this.voidLayout) Object.assign(this.params, {
      voidHeight: this.voidLayout.h, voidOpeningHeight: this.voidLayout.openingHeight,
      voidOpeningWidth: this.voidLayout.openingWidth, voidPitch: this.voidLayout.pitch,
      voidEndMargin: this.voidLayout.endMargin,
    });
  }

  buildMesh() {
    const { series, size, length, orientation } = this.params;
    if (!getProfileData(series, size) || !this.sectionGeometry) return;
    const group = new THREE.Group();
    const sectionGroup = new THREE.Group();
    group.name = this.designation;
    sectionGroup.name = `${group.name} · sección`;
    const geometry = series === 'VOID' ? buildVoidGeometry(this.sectionGeometry, this.voidLayout,
      this.params.detailLevel === 'performance' ? 12 : 32) : new THREE.ExtrudeGeometry(this.sectionGeometry.shape, {
      depth: length * 1000, bevelEnabled: false,
      curveSegments: this.params.detailLevel === 'performance' ? 12 : 32,
    });
    // No decorative bevel beyond the nominal envelope: h, b and L remain exact.
    geometry.scale(.001, .001, .001);
    geometry.translate(0, 0, -length / 2);
    // ExtrudeGeometry's default UVs use millimetres for the section and the
    // member length. Convert them to metres so the steel texture repeats at
    // a consistent physical scale instead of hundreds of times per profile.
    const uv = geometry.getAttribute('uv');
    if (uv) {
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1000, uv.getY(i) / 1000);
      uv.needsUpdate = true;
    }
    const solid = new THREE.Mesh(geometry, this.createMaterial(this.color));
    solid.name = `${this.designation} - solid`;
    solid.userData.componentRole = 'profile-solid';
    solid.castShadow = solid.receiveShadow = true;
    sectionGroup.add(solid);
    const roll = [0, 90, 180, 270].includes(Number(this.params.sectionRotation)) ? Number(this.params.sectionRotation) : 0;
    sectionGroup.rotation.z = THREE.MathUtils.degToRad(roll);
    this.sectionGroup = sectionGroup;
    this._applyInsertionOffset(sectionGroup);
    group.add(sectionGroup);
    for (const [name, end, z] of [['PIVOT_INICIO', 'start', -length / 2], ['PIVOT_FIN', 'end', length / 2]]) {
      const pivot = new THREE.Group();
      pivot.name = name;
      pivot.position.z = z;
      pivot.userData = { componentRole: 'connection-pivot', end };
      group.add(pivot);
    }
    if (orientation === 'column') group.rotation.x = -Math.PI / 2;
    this.mesh = group;
    this._applyUserData();
    this.mesh.userData.pivot = 'member-insertion';
    this.mesh.userData.longitudinalAxis = 'local-z';
    this.mesh.userData.connectionPivots = ['PIVOT_INICIO', 'PIVOT_FIN'];
  }

  _applyInsertionOffset(sectionGroup) {
    const { bounds, centroid } = this.sectionGeometry;
    const angle = sectionGroup.rotation.z, c = Math.cos(angle), s = Math.sin(angle);
    const rotate = (x, y) => [x * c - y * s, x * s + y * c];
    const corners = [[bounds.minX, bounds.minY], [bounds.maxX, bounds.minY], [bounds.maxX, bounds.maxY], [bounds.minX, bounds.maxY]].map(([x, y]) => rotate(x, y));
    const minX = Math.min(...corners.map(p => p[0])), maxX = Math.max(...corners.map(p => p[0]));
    const minY = Math.min(...corners.map(p => p[1])), maxY = Math.max(...corners.map(p => p[1]));
    const point = this.params.insertionPoint || 'center';
    let x = 0, y = 0;
    if (point === 'centroid') [x, y] = rotate(centroid.x, centroid.y);
    else {
      if (point.includes('left')) x = minX;
      if (point.includes('right')) x = maxX;
      if (point.includes('top')) y = maxY;
      if (point.includes('bottom')) y = minY;
    }
    sectionGroup.position.set(-x / 1000, -y / 1000, 0);
  }

  getInertiaPoint(at = 'center') {
    const c = this.sectionGeometry.centroid;
    const z = at === 'start' ? -this.params.length / 2 : at === 'end' ? this.params.length / 2 : 0;
    this.sectionGroup.updateWorldMatrix(true, false);
    return this.sectionGroup.localToWorld(new THREE.Vector3(c.x / 1000, c.y / 1000, z));
  }

  positionInertiaPoint(worldPoint, at = 'center') {
    const delta = worldPoint.clone().sub(this.getInertiaPoint(at));
    const worldPosition = this.mesh.getWorldPosition(new THREE.Vector3()).add(delta);
    const localPosition = this.mesh.parent ? this.mesh.parent.worldToLocal(worldPosition) : worldPosition;
    this.setPosition(localPosition.x, localPosition.y, localPosition.z);
  }

  alignInertiaTo(target, sourceAt = 'center', targetAt = 'center', gap = [0, 0, 0]) {
    this.positionInertiaPoint(target.getInertiaPoint(targetAt).add(new THREE.Vector3(...gap)), sourceAt);
  }

  getInertiaReferences() {
    const { bounds: b, centroid: c } = this.sectionGeometry;
    this.sectionGroup.updateWorldMatrix(true, false);
    const world = (x, y, z) => this.sectionGroup.localToWorld(new THREE.Vector3(x / 1000, y / 1000, z));
    const points = [], segments = [];
    for (const [at, z] of [['start', -this.params.length / 2], ['center', 0], ['end', this.params.length / 2]]) {
      const center = world(c.x, c.y, z);
      points.push({ point: center, feature: `centroid-${at}`, axis: 'C', at });
      const x = [world(b.minX, c.y, z), world(b.maxX, c.y, z)];
      const y = [world(c.x, b.minY, z), world(c.x, b.maxY, z)];
      segments.push({ a: x[0], b: x[1], axis: 'x', at }, { a: y[0], b: y[1], axis: 'y', at });
    }
    segments.push({ a: points[0].point, b: points[2].point, axis: 'z', at: 'longitudinal' });
    return { points, segments };
  }

  update(params) {
    Object.assign(this.params, params);
    this._computeProperties();
    this.updateMesh();
  }
}
