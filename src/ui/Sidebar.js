import { icon } from './icons.js';
import { CONSTRUCTION_DETAILS } from '../core/ConstructionCatalog.js';
const escapeTree = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

/**
 * Docked model navigator + compact CAD tool rail.
 * Mirrors the hierarchy used by professional BIM/steel detailing software.
 */
export class Sidebar {
  constructor(el) {
    this.el = el;
    this.callbacks = {};
    this._activeTool = 'select';
    this._objects = [];
    this._render();
  }

  on(action, cb) { this.callbacks[action] = cb; }
  _emit(action, payload) { this.callbacks[action]?.(payload); }

  setActiveTool(tool) {
    this._activeTool = tool;
    this.el.querySelectorAll('.sb-tool[data-action]').forEach(button => {
      button.classList.toggle('active', button.dataset.action === tool);
    });
  }

  _render() {
    this.el.innerHTML = `
      <div class="sidebar-toolrail" aria-label="Herramientas rápidas">
        <button type="button" class="sb-tool sb-browser-toggle" aria-label="Navegador del modelo" aria-expanded="true" title="Mostrar u ocultar el navegador del modelo">${icon('layers', 16)}</button>
        ${this._tool('select', 'pointer', 'Seleccionar', 'V', 14)}
        ${this._tool('move', 'move', 'Mover', 'G', 16)}
        ${this._tool('rotate', 'rotate', 'Rotar', 'R', 16)}
        ${this._tool('scale', 'scale', 'Escalar', 'S', 16)}
        <div class="sb-divider"></div>
        ${this._tool('measure', 'ruler', 'Medir', 'M', 16)}
        ${this._tool('weld', 'weld', 'Soldadura', 'W', 16)}
        <div class="sb-tool-spacer"></div>
        ${this._tool('view-iso', 'cube', 'Vista ISO', '1', 15)}
        ${this._tool('view-top', 'viewTop', 'Planta', '7', 15)}
        ${this._tool('view-front', 'viewFront', 'Frontal', '3', 15)}
      </div>
      <section class="model-browser" aria-label="Navegador del modelo">
        <header class="model-browser__header"><span>NAVEGADOR DEL MODELO</span><button type="button" data-action="collapse-browser" title="Contraer">‹</button></header>
        <label class="model-search">${icon('search', 13)}<input type="search" id="model-search-input" placeholder="Buscar en el modelo…" autocomplete="off"></label>
        <div id="model-tree" class="model-tree"></div>
      </section>`;

    this.el.querySelectorAll('.sb-tool[data-action]').forEach(button => {
      button.addEventListener('click', () => this._emit(button.dataset.action));
    });
    const toggleBrowser = () => {
      const root = document.documentElement;
      const visible = getComputedStyle(this.el.querySelector('.model-browser')).display !== 'none';
      root.classList.toggle('model-browser-collapsed', visible);
      root.classList.toggle('model-browser-open', !visible);
      this.el.querySelector('.sb-browser-toggle').setAttribute('aria-expanded', String(!visible));
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    };
    this.el.querySelector('[data-action="collapse-browser"]')?.addEventListener('click', toggleBrowser);
    this.el.querySelector('.sb-browser-toggle').addEventListener('click', toggleBrowser);
    this.el.querySelector('#model-search-input')?.addEventListener('input', event => this.refresh(this._objects, event.target.value));
    this.refresh([]);
  }

  refresh(objects = this._objects, query = '') {
    this._objects = Array.isArray(objects) ? objects : [];
    const normalized = String(query || '').trim().toLowerCase();
    const visible = this._objects.filter(object => {
      if (!normalized) return true;
      return `${object.designation} ${object.type} ${object.params?.role || ''} ${object.id}`.toLowerCase().includes(normalized);
    });
    const groups = [
      ['profile', 'Perfiles / Barras', 'fa-grip-lines'],
      ['plate', 'Placas y cartelas', 'fa-square'],
      ['fastener', 'Tornillería', 'fa-screwdriver-wrench'],
      ['weld', 'Soldaduras', 'fa-wave-square'],
    ];
    const tree = this.el.querySelector('#model-tree');
    if (!tree) return;
    const expanded = new Set([...tree.querySelectorAll('details[open][data-tree-expand]')].map(node => node.dataset.treeExpand));
    const familiesWereRendered = !!tree.querySelector('.model-families');
    const assemblies = new Map();
    visible.filter(object => object.params?.assemblyId).forEach(object => {
      const id = object.params.assemblyId;
      if (!assemblies.has(id)) assemblies.set(id, []);
      assemblies.get(id).push(object);
    });
    const loose = visible.filter(object => object.type === 'detail-part' && !object.params?.assemblyId);
    const objectRow = object => `<button type="button" class="tree-object${object._isSelected ? ' selected' : ''}" data-bim-id="${escapeTree(object.id)}" title="${escapeTree(object.designation)}"><span class="tree-object__state"></span><span>${escapeTree(object.params?.role || object.designation)}</span></button>`;
    tree.innerHTML = `
      <div class="tree-project"><span class="tree-caret">⌄</span><i class="fa-solid fa-building"></i><b>PROYECTO_NAVE INDUSTRIAL_01</b></div>
      <div class="tree-branch reference-tree">
        <div class="tree-section"><span class="tree-caret">⌄</span><i class="fa-solid fa-layer-group"></i><b>VISTAS (Disciplinas)</b></div>
        <div class="tree-group reference-tree__level"><div class="tree-group__label"><span class="tree-caret">⌄</span><i class="fa-solid fa-cube"></i><span>Modelo estructural</span></div>
          <div class="tree-group reference-tree__level"><div class="tree-group__label"><span class="tree-caret">⌄</span><i class="fa-solid fa-cube"></i><span>Vistas 3D</span></div>
            <button type="button" class="tree-view" data-view-key="general" data-tree-view="view-iso">3D GENERAL</button>
            <button type="button" class="tree-view" data-view-key="montage" data-tree-view="view-cavalier">3D MONTAJE</button>
          </div>
          <div class="tree-group reference-tree__level"><div class="tree-group__label"><span class="tree-caret">⌄</span><i class="fa-solid fa-building-columns"></i><span>Alzados</span></div>
            <button type="button" class="tree-view" data-tree-view="view-front">ALZADO NORTE</button>
            <button type="button" class="tree-view" data-tree-view="view-back">ALZADO SUR</button>
            <button type="button" class="tree-view" data-tree-view="view-right">ALZADO ESTE</button>
            <button type="button" class="tree-view" data-tree-view="view-left">ALZADO OESTE</button>
          </div>
          <div class="tree-group reference-tree__level"><div class="tree-group__label"><span class="tree-caret">⌄</span><i class="fa-solid fa-scissors"></i><span>Secciones</span></div>
            <button type="button" class="tree-view" data-view-key="section-A" data-tree-view="section-view" data-section-id="A">SECCIÓN A-A</button>
            <button type="button" class="tree-view" data-view-key="section-B" data-tree-view="section-view" data-section-id="B">SECCIÓN B-B</button>
            <button type="button" class="tree-view" data-view-key="section-C" data-tree-view="section-view" data-section-id="C">SECCIÓN C-C</button>
          </div>
          <div class="tree-group reference-tree__level"><div class="tree-group__label"><span class="tree-caret">⌄</span><i class="fa-regular fa-map"></i><span>Planos de planta</span></div>
            <button type="button" class="tree-view" data-tree-view="view-top">PLANTA</button>
          </div>
        </div>
      </div>
      <div class="tree-section model-elements-title"><span class="tree-caret">⌄</span><i class="fa-solid fa-diagram-project"></i><b>ELEMENTOS DEL MODELO</b><em>${visible.length}</em></div>
      <div class="tree-branch dynamic-elements">
        ${groups.map(([type, label, fa]) => {
          const items = visible.filter(object => object.type === type);
          return `<div class="tree-group"><div class="tree-group__label"><span class="tree-caret">${items.length ? '⌄' : '·'}</span><i class="fa-solid ${fa}"></i><span>${label}</span><em>${items.length}</em></div>
            ${items.map(object => `<button type="button" class="tree-object${object._isSelected ? ' selected' : ''}" data-bim-id="${object.id}" title="${object.designation}">
              <span class="tree-object__state ${object.analysisResults?.status || 'NOT_CHECKED'}"></span><span>${object.params?.role || object.designation || object.type}</span><small>${object.designation || ''}</small></button>`).join('')}
          </div>`;
        }).join('')}
      </div>
      <details class="model-families" data-tree-expand="families" ${!familiesWereRendered || expanded.has('families') ? 'open' : ''}>
        <summary><i class="fa-solid fa-shapes"></i><span>FAMILIAS / GRUPOS</span><em>${CONSTRUCTION_DETAILS.length}</em></summary>
        <button type="button" class="family-library-launch" data-construction-library><i class="fa-solid fa-cubes"></i><span>Biblioteca de nudos</span><small>34 ↗</small></button>
        <div class="family-selection-actions"><button type="button" data-family-group title="Agrupar piezas seleccionadas (Ctrl+G)">Agrupar</button><button type="button" data-family-ungroup title="Desagrupar conservando el montaje (Ctrl+Shift+G)">Desagrupar</button></div>
        ${[...assemblies].map(([id,items])=>`<details class="model-assembly" data-tree-expand="${escapeTree(id)}" ${expanded.has(id)?'open':''}>
          <summary><span>${escapeTree(items[0].params.groupLabel || items[0].params.detailTitle || 'Grupo de piezas')}</span><small>${items.length}</small></summary>
          <button type="button" class="model-assembly-select" data-select-assembly="${escapeTree(id)}" title="Seleccionar todas las piezas para mover o copiar">Seleccionar conjunto · ${items.length} piezas</button>
          ${items.map(objectRow).join('')}</details>`).join('')}
        ${loose.length ? `<details class="model-assembly" data-tree-expand="loose" ${expanded.has('loose')?'open':''}><summary><span>Piezas sin agrupar</span><small>${loose.length}</small></summary>${loose.map(objectRow).join('')}</details>` : ''}
      </details>`;
    tree.querySelectorAll('[data-bim-id]').forEach(button => button.addEventListener('click', event => this._emit('select-object', {id:button.dataset.bimId,ctrlKey:event.ctrlKey,metaKey:event.metaKey,shiftKey:event.shiftKey})));
    tree.querySelector('[data-construction-library]').addEventListener('click',()=>this._emit('construction-library'));
    tree.querySelector('[data-family-group]').addEventListener('click',()=>this._emit('group-selection'));
    tree.querySelector('[data-family-ungroup]').addEventListener('click',()=>this._emit('ungroup-selection'));
    tree.querySelectorAll('[data-select-assembly]').forEach(button=>button.addEventListener('click',()=>this._emit('select-assembly',button.dataset.selectAssembly)));
    tree.querySelectorAll('[data-tree-view]').forEach(button => button.addEventListener('click', () => {
      this.setActiveView(button.dataset.viewKey || button.dataset.treeView);
      this._emit(button.dataset.treeView, button.dataset.sectionId);
    }));
    this.setActiveView(this._activeViewKey || 'general');
  }

  setActiveView(key) {
    this._activeViewKey = key;
    this.el.querySelectorAll('.tree-view').forEach(button => {
      const active = (button.dataset.viewKey || button.dataset.treeView) === key;
      button.classList.toggle('active', active);button.setAttribute('aria-current', String(active));
    });
  }

  setActiveObject(id) {
    this.setActiveObjects(id ? [id] : []);
  }

  setActiveObjects(ids = []) {
    const selected = new Set(ids);
    this.el.querySelectorAll('.tree-object').forEach(button => button.classList.toggle('selected', selected.has(button.dataset.bimId)));
    const group = this.el.querySelector('[data-family-group]'), ungroup = this.el.querySelector('[data-family-ungroup]');
    if (group) group.disabled = selected.size < 2;
    if (ungroup) ungroup.disabled = !this._objects.some(object=>selected.has(object.id)&&object.params?.assemblyId);
  }

  _tool(action, iconName, label, key, size = 16) {
    return `<button class="sb-tool${action === this._activeTool ? ' active' : ''}" data-action="${action}" title="${label} (${key})">
      ${icon(iconName, size)}<span class="sb-tooltip">${label} <span class="shortcut-hint">${key}</span></span>
    </button>`;
  }
}
