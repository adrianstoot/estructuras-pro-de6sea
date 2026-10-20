/**
 * SelectTool — Click to select/deselect BIM objects in the scene.
 * Finds the parent BIMElement of any clicked mesh child.
 */
export class SelectTool {
  constructor(sceneManager, snapManager, onSelect) {
    this.sceneManager = sceneManager;
    this.snapManager = snapManager;
    this.onSelect = onSelect;
    this.selected = null;
    this.selectedSet = new Set();
  }

  handleClick(event) {
    const rect = this.sceneManager.renderer.domElement.getBoundingClientRect();
    const mouse = {
      x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
      y: -((event.clientY - rect.top) / rect.height) * 2 + 1,
    };

    this.sceneManager.setCameraRay(this.sceneManager.raycaster, mouse);
    const selectables = this.sceneManager.getSelectableObjects();
    const rawHits = this.sceneManager.raycaster.intersectObjects(selectables, true);
    const hits = this.sceneManager.visibleSectionHits?.(rawHits) || rawHits;

    let clickedObj = null;
    if (hits.length > 0) {
      let target = hits[0].object;
      while (target && !target.userData?.bimId) target = target.parent;
      if (target && target.userData?.bimId) {
        clickedObj = this.sceneManager.objects.find(o => o.id === target.userData.bimId);
      }
    }

    this.selectObject(clickedObj, event);
  }

  selectObject(object, event = {}) {
    this.sceneManager.clearHover?.();
    const ctrl = event.ctrlKey || event.metaKey, additive = ctrl || event.shiftKey;
    const group = object?.params?.assemblyId;
    const targets = object ? (ctrl && group
      ? this.sceneManager.objects.filter(item => item.params?.assemblyId === group && item.mesh?.visible !== false)
      : [object]) : [];
    if (!additive) return this.selectObjects(targets, object);
    const remove = targets.length && targets.every(item=>this.selectedSet.has(item));
    for (const item of targets) {
      if (remove) { this.selectedSet.delete(item); item.setSelected(false); }
      else { this.selectedSet.add(item); item.setSelected(true); }
    }
    this.selected = object && this.selectedSet.has(object) ? object : [...this.selectedSet].at(-1) || null;
    this._notify();
  }

  selectObjects(objects, primary = objects.at(-1)) {
    this.sceneManager.clearHover?.();
    this.selectedSet.forEach(item=>item.setSelected(false)); this.selectedSet.clear();
    for (const item of objects) { item.setSelected(true); this.selectedSet.add(item); }
    this.selected = primary && this.selectedSet.has(primary) ? primary : [...this.selectedSet].at(-1) || null;
    this._notify();
  }

  _notify() {
    this.sceneManager.attachSelection([...this.selectedSet]);
    this.onSelect?.(this.selected, this.selectedSet);
  }
}
