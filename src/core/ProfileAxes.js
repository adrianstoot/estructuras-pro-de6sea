import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

const AXES = [['x', 0x007ad9, '#007ad9'], ['y', 0xe66b00, '#e66b00']];

/** Analytical references live outside solids, raycasting and clash bounds. */
export class ProfileAxes {
  constructor(sceneManager) {
    this.manager = sceneManager;
    this.enabled = true;
    this.entries = new Map();
    this.group = new THREE.Group();
    this.group.name = 'Ejes de inercia · referencias';
    sceneManager.scene.add(this.group);
    this.labels = new Map();
  }

  setEnabled(value) {
    this.enabled = !!value;
  }

  _label(axis) {
    if (this.labels.has(axis)) return this.labels.get(axis);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fffefa';
    ctx.beginPath(); ctx.roundRect(8, 8, 48, 48, 10); ctx.fill();
    ctx.strokeStyle = AXES.find(([name]) => name === axis)[2];
    ctx.lineWidth = 3; ctx.stroke();
    ctx.font = '700 34px Arial'; ctx.fillStyle = ctx.strokeStyle;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(axis, 32, 33);
    const material = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false, depthWrite: false });
    material.toneMapped = false;
    this.labels.set(axis, material);
    return material;
  }

  _build(object) {
    const group = new THREE.Group();
    group.name = `${object.designation} · ejes`;
    const lines = new Map();
    for (const [axis, color] of AXES) {
      const geometry = new LineSegmentsGeometry().setPositions(new Float32Array(18));
      const material = new LineMaterial({ color, linewidth: 2.5, dashed: true, transparent: true, depthTest: false, depthWrite: false, dashSize: .008, gapSize: .004 });
      material.toneMapped = false;
      // A white rim keeps both colours legible against solids and the grid.
      const haloMaterial = new LineMaterial({ color: 0xffffff, linewidth: 4.5, dashed: true, transparent: true, opacity: .92, depthTest: false, depthWrite: false });
      haloMaterial.toneMapped = false;
      const halo = new LineSegments2(geometry, haloMaterial);
      halo.renderOrder = 24; halo.frustumCulled = false;
      const line = new LineSegments2(geometry, material);
      line.renderOrder = 25;
      line.frustumCulled = false;
      group.add(halo, line); lines.set(axis, { line, halo });
    }
    const labels = AXES.map(([axis]) => {
      const sprite = new THREE.Sprite(this._label(axis));
      sprite.renderOrder = 26;
      sprite.frustumCulled = false;
      group.add(sprite);
      return sprite;
    });
    this.group.add(group);
    return { mesh: object.mesh, group, lines, labels };
  }

  _remove(entry) {
    this.group.remove(entry.group);
    for (const { line, halo } of entry.lines.values()) { line.geometry.dispose(); line.material.dispose(); halo.material.dispose(); }
  }

  update() {
    const profiles = this.manager.objects.filter(object => object.type === 'profile' && object.mesh && object.getInertiaReferences);
    const ids = new Set(profiles.map(object => object.id));
    for (const [id, entry] of this.entries) if (!ids.has(id)) { this._remove(entry); this.entries.delete(id); }
    for (const object of profiles) {
      let entry = this.entries.get(object.id);
      if (!entry || entry.mesh !== object.mesh) {
        if (entry) this._remove(entry);
        entry = this._build(object); this.entries.set(object.id, entry);
      }
      entry.group.visible = this.enabled && object.mesh.visible && object.params.showInertiaAxes !== false;
      if (!entry.group.visible) continue;
      object.sectionGroup.updateWorldMatrix(true, false);
      const matrix = object.sectionGroup.matrixWorld.elements;
      const dirty = !entry.matrix || matrix.some((value, i) => value !== entry.matrix[i]);
      if (dirty) {
        entry.matrix = [...matrix];
        const refs = entry.refs = object.getInertiaReferences();
        for (const [axis, { line, halo }] of entry.lines) {
          const segments = refs.segments.filter(segment => segment.axis === axis);
          const positions = [];
          segments.forEach(({ a, b }) => {
            const direction = b.clone().sub(a);
            const start = a.clone().addScaledVector(direction, -.18);
            const end = b.clone().addScaledVector(direction, .18);
            positions.push(start.x, start.y, start.z, end.x, end.y, end.z);
          });
          line.geometry.setPositions(positions);
          line.computeLineDistances();
          const size = Math.min(object.sectionGeometry.h, object.sectionGeometry.b) / 1000;
          for (const material of [line.material, halo.material]) {
            material.dashSize = size / 9;
            material.gapSize = size / 24;
          }
        }
      }
      const refs = entry.refs;
      for (const { line, halo } of entry.lines.values()) {
        line.material.opacity = 1;
        line.material.linewidth = object._isSelected ? 3 : 2.5;
        halo.material.linewidth = line.material.linewidth + 2;
      }
      // Label the central section so labels remain visible when an end is off-screen.
      const x = refs.segments.find(segment => segment.axis === 'x' && segment.at === 'center');
      const y = refs.segments.find(segment => segment.axis === 'y' && segment.at === 'center');
      const center = refs.points.find(point => point.at === 'center').point;
      const positions = [x, y].map(({ a, b }) => b.clone().addScaledVector(b.clone().sub(a), .18));
      entry.labels.forEach((label, index) => {
        label.visible = true;
        label.position.copy(positions[index]);
        const camera = this.manager.camera;
        const depth = -label.position.clone().applyMatrix4(camera.matrixWorldInverse).z;
        label.visible = depth > camera.near;
        const px = camera.isOrthographicCamera ? (camera.top - camera.bottom) / camera.zoom / this.manager.container.clientHeight
          : 2 * Math.max(camera.near, depth) * Math.tan(camera.fov * Math.PI / 360) / this.manager.container.clientHeight;
        label.scale.setScalar(px * 26);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        const direction = positions[index].clone().sub(center);
        const sx = direction.dot(right), sy = direction.dot(up), length = Math.hypot(sx, sy);
        label.position.addScaledVector(right, px * 16 * (length > 1e-8 ? sx / length : index === 0 ? 1 : 0));
        label.position.addScaledVector(up, px * 16 * (length > 1e-8 ? sy / length : index === 1 ? 1 : 0));
      });
    }
  }
}
