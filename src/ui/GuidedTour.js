import * as THREE from 'three';
import { GUIDE_CHAPTERS, GUIDE_STEPS, PRACTICE_OUTLINE, matchesPracticeOutline, guideMouse, guideDiagram, stepProgress } from './GuidedCourse.js';
import './guided-tour.css';

const BACKUP_KEY = 'estructuras-pro:guided-practice-backup:v1';
const near = (a,b,tolerance=.000011) => Math.abs(a-b)<tolerance;
const $ = selector => document.querySelector(selector);

const STEP_PLANS = {
  join:['Selecciona la viga IPE','Introduce X 0 · Y 820 · Z −600','Aplica la transformación'],
  'section-save-x':['Abre la sección 2D','Comprueba el encuadre','Guarda el corte en la vista'],
  'section-z':['Abre SECCIÓN B-B','Elige eje Z y cota 0','Visualiza y guarda el corte'],
  'part-outline':['Define espesor y desfase','Añade los 6 puntos U/V','Cierra el contorno con Enter'],
  'weld-stiffener':['Activa Soldadura','Marca el punto 1','Marca el punto 2'],
  'weld-beam':['Activa Soldadura','Marca 1 → 2 sobre la junta','Comprueba L ≥ 133 mm y a = 3 mm'],
  'base-hole':['Añade un taladro','U 120 · V −120 · Ø18','Aplica los taladros'],
  'bolt-length':['Elige cabeza y vástago','Longitud 45 mm','Sitúa el conjunto en 120 · −22 · 120'],
  nut:['Elige Tuerca','Y local 11,5 mm','Giro 30° y aplicar'],
  washer:['Elige arandela bajo tuerca','e 4 · Ø32 · Y 20 mm','Aplica el componente'],
  'head-washer':['Elige arandela bajo cabeza','Ø exterior 34 mm','Distancia a cabeza 0 mm'],
  library:['Abre Biblioteca de nudos','Elige una familia','Inserta el detalle montado'],
  'render-open':['Pulsa Render','Ajusta la toma si hace falta','Captura la cámara actual'],
};

const TARGET_VERBS = {
  zoom:'GIRA LA RUEDA AQUÍ', orbit:'ARRASTRA AQUÍ', pan:'ARRASTRA AQUÍ', fit:'PULSA HOME',
  'part-outline':'DIBUJA AQUÍ', 'weld-stiffener':'MARCA 1 → 2', 'weld-beam':'MARCA 1 → 2',
  'library-piece':'CTRL + CLIC AQUÍ', properties:'ABRE ESTA SECCIÓN',
};

/** A reversible practice workspace, with completion based on actual model state. */
export class GuidedTour {
  constructor(bridge) {
    this.b = bridge; this.active = false; this.index = 0; this.completed = new Set();
    this.events = new Set(); this.busy = false; this.minimized = false;
    this.launcher = document.createElement('button');
    this.launcher.className = 'guide-launcher'; this.launcher.type = 'button';
    this.launcher.setAttribute('aria-label','Abrir tutorial interactivo');
    this.launcher.title = 'Tutorial interactivo';
    this.launcher.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m3 8 9-5 9 5-9 5-9-5Zm4 3v6c3 3 7 3 10 0v-6M21 8v8" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg><span>Tutorial</span>';
    bridge.manager.container.appendChild(this.launcher);
    this.launcher.addEventListener('click',()=>this.active ? this.expand() : this.welcome());
    this.host = document.createElement('aside'); this.host.className = 'guided-tour'; this.host.hidden = true;
    this.host.setAttribute('aria-label','Tutor interactivo de Estructuras Pro');
    this.host.addEventListener('click',event=>this._click(event));
    document.body.appendChild(this.host);
    this.ring = document.createElement('div'); this.ring.className = 'guide-target-ring'; this.ring.hidden = true;
    this.ring.innerHTML = '<span class="guide-target-label"><b>1</b><em>AQUÍ</em></span>'; document.body.appendChild(this.ring);
    this.connector = document.createElement('div'); this.connector.className = 'guide-connector'; this.connector.hidden = true;
    this.connector.innerHTML = `<svg aria-hidden="true"><defs><marker id="guide-arrow-head" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto"><path d="M0 0 9 4.5 0 9Z"/></marker></defs><path class="guide-connector-shadow"/><path class="guide-connector-path" marker-end="url(#guide-arrow-head)"/><circle class="guide-connector-pulse" r="5"/></svg>`;
    document.body.appendChild(this.connector);
    this.demoCursor = document.createElement('div'); this.demoCursor.className = 'guide-demo-cursor'; this.demoCursor.hidden = true;
    this.demoCursor.innerHTML = '<svg viewBox="0 0 28 34" aria-hidden="true"><path d="M3 2v24l7-6 5 11 5-3-5-10h9Z"/></svg><span>mira</span>';
    document.body.appendChild(this.demoCursor);
    this.beacons = document.createElement('div'); this.beacons.className = 'guide-beacons';
    bridge.manager.container.appendChild(this.beacons);
    this._onEvent = event => this._record(event);
    for (const type of ['click','change','keydown','wheel','pointerdown','pointerup','part-outline-changed']) document.addEventListener(type,this._onEvent,true);
    // Reloading a practice never replaces the user's unsaved original project.
    try {
      const backup = sessionStorage.getItem(BACKUP_KEY);
      if (backup) { bridge.restore(JSON.parse(backup)); sessionStorage.removeItem(BACKUP_KEY); }
    } catch (error) { console.error('No se pudo recuperar la práctica guiada',error); }
  }

  welcome() {
    document.documentElement.classList.add('guide-visible');
    this.host.hidden = false; this.host.classList.remove('is-minimized'); this.host.classList.add('is-welcome'); this.minimized = false;
    this.host.innerHTML = `${this._header('APRENDE HACIENDO','Guía de taller')}
      <div class="guide-welcome-art">${guideDiagram('frame')}<span>01 → 10</span></div>
      <h3>Construye un nudo<br>con guía visual.</h3><p>Una flecha te acompaña control por control. Puedes hacerlo tú o ver cada movimiento.</p>
      <div class="guide-route">${GUIDE_CHAPTERS.map((name,i)=>`<span><b>${String(i+1).padStart(2,'0')}</b>${name}</span>`).join('')}</div>
      <div class="guide-safe"><svg viewBox="0 0 20 20" fill="none"><path d="m10 2 6 3v5c0 4-6 7-6 7s-6-3-6-7V5l6-3Z" stroke="currentColor"/><path d="m7 9 2 2 4-4" stroke="currentColor"/></svg><span>Práctica aislada.<br>Tu proyecto vuelve al cerrar.</span></div>
      <button type="button" class="guide-primary" data-guide="start">Empezar la práctica <span>→</span></button>`;
    this._dock();
  }

  start() {
    if (this.active) return;
    this.backup = this.b.snapshot();
    try { sessionStorage.setItem(BACKUP_KEY,JSON.stringify(this.backup)); }
    catch { this._message('No hay espacio para proteger tu proyecto. Guarda el archivo antes de iniciar la práctica.'); return; }
    this.active = true; document.documentElement.classList.add('guide-visible');
    this.host.hidden = false; this.minimized = false; this.host.classList.remove('is-minimized');
    this.abort = new AbortController(); this.index = 0; this.completed.clear();
    this.host.classList.remove('is-welcome'); this.launcher.classList.add('is-running');
    this.b.begin(); this.timer = setInterval(()=>this._tick(),180); this.showStep(0);
  }

  stop() {
    this.abort?.abort(); this.cursorAnimation?.cancel(); clearInterval(this.timer); this.timer = null;
    const wasActive = this.active; this.active = false; this.busy = false;
    this.host.hidden = this.ring.hidden = this.connector.hidden = this.demoCursor.hidden = true; this.host.classList.remove('is-minimized');
    this.beacons.replaceChildren(); this.weldGuide = null;
    this.b.closePanels();
    if (wasActive) {
      this.b.restore(this.backup);
      sessionStorage.removeItem(BACKUP_KEY);
      this.b.toast('Práctica cerrada · proyecto e historial recuperados');
    }
    this.backup = null; this.launcher.classList.remove('is-running'); this.launcher.focus({preventScroll:true});
    document.documentElement.classList.remove('guide-visible');
  }

  _header(eyebrow,title) {
    return `<header class="guide-header"><div><small>${eyebrow}</small><b>${title}</b></div><div><button type="button" data-guide="minimize" aria-label="Minimizar tutorial" title="Minimizar">−</button><button type="button" data-guide="close" aria-label="Cerrar tutorial y recuperar proyecto" title="Cerrar y recuperar proyecto">×</button></div></header>`;
  }

  _stepCopy(step) {
    const sentences=step.text.match(/[^.!?]+[.!?]?/g)?.map(value=>value.trim()).filter(Boolean)||[step.text];
    return {command:sentences[0],detail:sentences.slice(1).join(' ')};
  }

  _chapterTrack(chapter) {
    return `<div class="guide-chapter-track" aria-label="Capítulo ${chapter+1} de ${GUIDE_CHAPTERS.length}">${GUIDE_CHAPTERS.map((name,index)=>`<i class="${index<chapter?'is-past':index===chapter?'is-current':''}" title="${index+1}. ${name}"><span>${String(index+1).padStart(2,'0')}</span></i>`).join('')}</div>`;
  }

  _targetPrompt() {
    if(this.ready)return 'LISTO · SIGUIENTE';
    if(TARGET_VERBS[this.step?.id])return TARGET_VERBS[this.step.id];
    const target=this._targetElement();
    if(target?.matches('input,select,textarea'))return 'EDITA ESTE CAMPO';
    if(target?.matches('canvas'))return 'ACTÚA AQUÍ';
    return 'PULSA AQUÍ';
  }

  showStep(index) {
    if (!this.active || this.busy) return;
    this.index = index; this.events.clear(); this.gestureStart = null; this.weldGuide = null; this.beacons.replaceChildren();
    this.step = GUIDE_STEPS[index]; this.ready = this.completed.has(this.step.id); this._prepare();
    const step=this.step, chapter=GUIDE_CHAPTERS[step.chapter],copy=this._stepCopy(step),plan=STEP_PLANS[step.id];
    this.host.classList.remove('is-welcome','is-complete');this.host.scrollTop=0;
    this.host.innerHTML = `${this._header(`${String(step.chapter+1).padStart(2,'0')} / ${GUIDE_CHAPTERS.length} · ${chapter}`,step.title)}
      ${this._chapterTrack(step.chapter)}
      <div class="guide-progress" role="progressbar" aria-label="Ejercicios completados" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${stepProgress(this.completed)}"><i style="width:${stepProgress(this.completed)}%"></i></div>
      <div class="guide-step-content">
        <div class="guide-instruction"><span>HAZ AHORA</span><strong>${copy.command}</strong></div>
        <div class="guide-visual">${step.gesture?guideMouse(step.gesture):guideDiagram(step.visual)}<span class="guide-visual-caption">${step.gesture?({zoom:'RUEDA',orbit:'BOTÓN IZQUIERDO',pan:'BOTÓN DERECHO',select:'CTRL + CLIC'}[step.gesture]):'REFERENCIA VISUAL'}</span></div>
        ${plan?`<ol class="guide-plan">${plan.map((item,planIndex)=>`<li><b>${planIndex+1}</b><span>${item}</span></li>`).join('')}</ol>`:''}
        ${copy.detail?`<div class="guide-result"><span>DEBE VERSE</span><p>${copy.detail}</p></div>`:''}
        ${step.values?`<div class="guide-values">${step.values}</div>`:''}
      ${step.reference?'<a class="guide-reference" href="https://www.codigotecnico.org/pdf/Documentos/SE/DBSE-A.pdf" target="_blank" rel="noopener">CTE DB-SE-A · § 8.6 ↗</a>':''}
      <div class="guide-feedback" role="status" aria-live="polite">${this.ready?'✓ Paso comprobado':'<i></i> La flecha señala exactamente dónde actuar'}</div></div>
      <footer class="guide-footer"><button type="button" class="guide-back" data-guide="back" aria-label="Paso anterior" ${index===0?'disabled':''}>←</button><button type="button" class="guide-demo" data-guide="demo"><span class="guide-play">▶</span> Ver cómo</button><button type="button" class="guide-primary" data-guide="next" ${this.ready?'':'disabled'}>${index===GUIDE_STEPS.length-1?'Terminar':'Siguiente'} <span>→</span></button></footer>
      <div class="guide-footnote"><span>PASO ${String(index+1).padStart(2,'0')} / ${String(GUIDE_STEPS.length).padStart(2,'0')}</span><button type="button" data-guide="locate">Volver a señalar</button></div>`;
    this.host.dataset.step = step.id; this._dock(); this.locate(); this._tick();
  }

  _prepare() {
    const s=this.step.id, b=this.b, m=b.manager;
    if(['zoom','orbit','pan','fit'].includes(s)){b.setTool('select'); b.select(null);m.setCameraView('iso');m.fitAll(1.5);}
    if(['join','move'].includes(s)){b.setTool('select');b.select(this.object('IPE'));this._openDetails('#btn-apply-transform');}
    if(s==='column-size'){b.select(this.object('HEB'));this._openDetails('#prop-length');}
    if(s==='cavalier'||s.startsWith('section-')||s==='library')this._showBrowser();
    if(s==='properties'||s==='grade'){b.sections.close();b.setTool('select');b.select(this.object('HEB'));m.setCameraView('iso');m.fitAll(1.6);}
    if(s==='part-open'){b.sections.close();b.setTool('select');b.select(this.object('HEB'));m.setCameraView('top');m.focusOnObject(this.object('HEB'),{animate:false,padding:1.6});}
    if(s.startsWith('weld-')){b.sections.close();b.setTool('select');this._setupWeld(s==='weld-stiffener'?'stiffener':'beam');}
    if(s==='base'){b.setTool('select');m.setCameraView('iso');m.fitAll(1.5);}
    if(s==='base-hole'){b.setTool('select');b.select(this.object('base'));this._openDetails('#btn-add-plate-hole');}
    if(['bolt-length','nut','washer','remove-part','restore-part','head-washer'].includes(s)){
      const bolt=this.object('bolt');
      b.setTool('select');b.select(bolt);this._openDetails('#prop-fastener-component');
      // A top view hides the nut behind the head. Teach the actual assembly
      // in isolation, with an oblique camera at a useful scale.
      m.objects.forEach(object=>{object.mesh.visible=object===bolt;});
      m.setCameraView('iso');if(bolt)m.focusOnObject(bolt,{animate:false,padding:2.1});
      if(['washer','remove-part','restore-part'].includes(s))this._field('#prop-fastener-component','nutWasher');
    }
    if(s.startsWith('aula-')) { b.aula.show(); }
    if(s==='aula-photo')this._press('[data-tab="tut-gallery"]');
    if(s==='aula-answer'){b.aula._closeLightbox();this._press('[data-tab="tut-quiz"]');}
    if(s==='clear')m.objects.forEach(object=>{object.mesh.visible=true;});
    if(s==='render-style'){b.aula.hide();b.setTool('select');b.select(null);m.setCameraView('iso');m.fitAll(1.5);}
    if(s==='render-export' && b.render.host?.hidden)b.render.open();
    this.baseline = this._fingerprint();
  }

  object(kind) {
    const objects=this.b.manager.objects;
    return kind==='stiffener'?objects.find(o=>o.params?.role==='column-stiffener')
      :kind==='bolt'?objects.find(o=>o.type==='fastener')
      :kind==='base'?objects.find(o=>o.type==='plate'&&o.params.subtype==='base')
      :objects.find(o=>o.params?.series===kind);
  }
  _fingerprint(){const m=this.b.manager;return {camera:m.camera.position.clone(),target:m.orbitControls.target.clone(),zoom:m.camera.zoom,welds:m.objects.filter(o=>o.type==='weld').length,weldIds:m.objects.filter(o=>o.type==='weld').map(o=>o.id),nut:JSON.stringify(this.object('bolt')?.params.components?.nut)};}
  _openDetails(selector){const el=$(selector);el?.closest('details')?.setAttribute('open','');return el;}
  _showBrowser(){document.documentElement.classList.remove('model-browser-collapsed');if(innerWidth<980)document.documentElement.classList.add('model-browser-open');}

  _record(event) {
    if(this.active&&event.type==='part-outline-changed'){this.partOutline=event.detail;return;}
    if(!this.active||this.busy)return;
    const canvas=this.b.manager.renderer.domElement;
    if(event.type==='pointerdown'&&event.target===canvas)this.gestureStart={x:event.clientX,y:event.clientY,button:event.button};
    if(event.type==='pointerup'&&this.gestureStart&&Math.hypot(event.clientX-this.gestureStart.x,event.clientY-this.gestureStart.y)>12){this.events.add(`drag:${this.gestureStart.button}`);this.gestureStart=null;}
    if(event.type==='wheel'&&event.target===canvas)this.events.add('wheel');
    if(event.type==='keydown')this.events.add(`key:${event.key.toLowerCase()}`);
    if(event.type==='click'){
      if(event.target.closest('[data-guide]'))return;
      this.events.add('click');
      const target=event.target.closest('[data-action], [data-tab], [data-render-export], [data-save-cut], summary');
      if(target?.dataset.action)this.events.add(target.dataset.action);
      if(target?.dataset.tab)this.events.add(target.dataset.tab);
      if(target?.hasAttribute('data-render-export'))this.events.add('render-export');
      if(target?.hasAttribute('data-save-cut'))this.events.add('save-cut');
      if(target?.matches('summary'))this.events.add('properties-open');
      if(event.target.closest('.q-opt'))this.events.add('quiz-answer');
    }
    if(event.type==='change')this.events.add(`change:${event.target.id}`);
  }

  _check() {
    const b=this.b,m=b.manager,id=this.step.id,heb=this.object('HEB'),ipe=this.object('IPE'),bolt=this.object('bolt'),s=b.sections.state;
    const component=key=>bolt?.getEditableBoltComponents().find(c=>c.id===key);
    switch(id){
      case 'heb':return !!heb;
      case 'column-size':return heb&&near(heb.params.length,1.2)&&near(heb.mesh.position.y,.62);
      case 'ipe':return !!ipe;
      case 'zoom':return this.events.has('wheel')&&(m.camera.position.distanceTo(this.baseline.camera)>.001||Math.abs(m.camera.zoom-this.baseline.zoom)>.001);
      case 'orbit':return this.events.has('drag:0')&&m.camera.position.distanceTo(this.baseline.camera)>.001;
      case 'pan':return this.events.has('drag:2')&&m.orbitControls.target.distanceTo(this.baseline.target)>.001;
      case 'fit':return this.events.has('key:home')||this.events.has('fit-demo');
      case 'join':return ipe&&near(ipe.mesh.position.x,0)&&near(ipe.mesh.position.y,.82)&&near(ipe.mesh.position.z,-.6)&&Math.abs(ipe.mesh.quaternion.x)+Math.abs(ipe.mesh.quaternion.y)+Math.abs(ipe.mesh.quaternion.z)<1e-6;
      case 'move':return b.tool()==='move';
      case 'axes-off':return m.profileAxes.enabled===false;
      case 'axes-on':return m.profileAxes.enabled===true;
      case 'plan':return m.activeView==='top';
      case 'front':return m.activeView==='front';
      case 'lateral':return m.activeView==='right';
      case 'cavalier':return m.activeView==='cavalier';
      case 'section-x':return b.sections.active==='A'&&s?.axis==='x'&&near(s.position,0);
      case 'section-size':return s&&near((s.max[0]-s.min[0])*(s.max[2]-s.min[2]),3,.00001);
      case 'section-save-x':return b.sections.views.A?.saved&&b.sections.views.A.camera?.mode==='ortho';
      case 'section-z':return b.sections.active==='B'&&s?.axis==='z'&&s.saved&&s.camera?.mode==='ortho';
      case 'properties':return b.selection.selected===heb&&(this.events.has('properties-open')||this.events.has('properties-demo'));
      case 'grade':return heb?.steelGrade?.replaceAll(' ','')==='S355JR';
      case 'part-open':return !!$('.part-editor-overlay')&&$('.part-editor [data-work-view]')?.value==='top';
      case 'part-outline':return this.partOutline?.valid&&matchesPracticeOutline(this.partOutline.points)&&$('.part-editor [name="role"]')?.value==='column-stiffener'&&near(Number($('.part-editor [name="planeOffset"]')?.value),295.75,.01);
      case 'part-create':return !!this.object('stiffener');
      case 'weld-stiffener':case 'weld-beam':return this._weldCompleted();
      case 'base':return this.object('base')&&near(this.object('base').mesh.position.y,.01);
      case 'base-hole':return this.object('base')?.params.holes?.some(hole=>near(hole.x,.12)&&near(hole.y,-.12)&&near(hole.diameter,.018));
      case 'bolt':return !!bolt;
      case 'bolt-length':return near(bolt?.params.shankLength,45,.001)&&near(bolt.mesh.position.y,-.022)&&near(bolt.mesh.position.x,.12)&&near(bolt.mesh.position.z,.12);
      case 'nut':return bolt&&JSON.stringify(bolt.params.components?.nut)!==this.baseline.nut&&component('nut')?.enabled;
      case 'washer':return near(component('nutWasher')?.thickness,4,.001)&&near(component('nutWasher')?.outerDiameter,32,.001);
      case 'remove-part':return component('nutWasher')?.enabled===false;
      case 'restore-part':return component('nutWasher')?.enabled===true;
      case 'head-washer':return component('headWasher')&&near(component('headWasher').outerDiameter,34,.001)&&near(bolt.params.shankLength-component('headWasher').y-component('headWasher').thickness/2,0,.011);
      case 'clear':return m.objects.length===0;
      case 'library':return m.objects.some(o=>o.type==='detail-part');
      case 'library-piece':return b.selection.selectedSet.size>1&&[...b.selection.selectedSet].every(o=>o.params.assemblyId===b.selection.selected?.params.assemblyId);
      case 'render-style':return m._visualMode==='pbr';
      case 'render-open':return b.render.host&&!b.render.host.hidden&&!!b.render.lastBlob;
      case 'render-export':return this.events.has('render-export');
      case 'aula-photo':return !$('#tut-lightbox')?.classList.contains('hidden');
      case 'aula-answer':return this.events.has('quiz-answer')&&!!$('#q-feedback .q-btn-next');
      default:return id.startsWith('aula-')&&this.events.has(`tut-${id.slice(5)}`);
    }
  }

  _tick(){
    if(!this.active)return;
    this._dock();this._positionRing();this._drawBeacons();
    if(!this.ready&&this._check()){
      this.ready=true;this.completed.add(this.step.id);
      this.host.querySelector('[data-guide="next"]').disabled=false;
      const feedback=this.host.querySelector('.guide-feedback');feedback.textContent='✓ Paso comprobado en el editor';feedback.classList.add('is-success');
      this.host.querySelector('.guide-visual')?.classList.add('is-done');
      const progress=this.host.querySelector('.guide-progress');progress.setAttribute('aria-valuenow',String(stepProgress(this.completed)));progress.firstElementChild.style.width=`${stepProgress(this.completed)}%`;
    }
  }

  async _click(event){
    const action=event.target.closest('[data-guide]')?.dataset.guide;if(!action)return;
    if(action==='close'){this.stop();return;}
    if(action==='minimize'){this.minimized=true;this.host.classList.add('is-minimized');this.ring.hidden=this.connector.hidden=true;this._dock();return;}
    if(action==='start'){this.start();return;}
    if(action==='expand'){this.expand();return;}
    if(action==='locate'){this.locate();return;}
    if(this.busy)return;
    if(action==='back'&&this.index>0)this.showStep(this.index-1);
    if(action==='next'&&this.ready){if(this.index===GUIDE_STEPS.length-1)this.finish();else this.showStep(this.index+1);}
    if(action==='demo'){
      this.busy=true;const button=this.host.querySelector('[data-guide="demo"]');button.disabled=true;button.textContent='Mostrando…';
      try {await this._animateDemoCursor();await this.demonstrate(this.step.action);}
      catch(error){if(this.active&&error.name!=='AbortError')this._message(error.message||'No se ha podido completar el paso.');}
      finally{this.busy=false;if(this.active){button.disabled=false;button.textContent='Repetir';this._tick();}}
    }
  }
  expand(){this.minimized=false;this.host.classList.remove('is-minimized');this.locate();}
  _message(message){const el=this.host.querySelector('.guide-feedback')||this.host.querySelector('.guide-safe');if(el){el.textContent=message;el.classList.add('is-warning');}}
  finish(){this.ring.hidden=this.connector.hidden=true;this.beacons.replaceChildren();this.b.closePanels();this.host.innerHTML=`${this._header('RECORRIDO COMPLETADO','Ya puedes seguir por tu cuenta')}${guideDiagram('frame')}<h3>Un nudo. Todo el recorrido.</h3><p>Perfiles, navegación, cortes, piezas, soldadura, tornillos, biblioteca, aula y render.</p><div class="guide-feedback is-success">✓ ${this.completed.size} ejercicios comprobados</div><button type="button" class="guide-primary" data-guide="close">Volver a mi proyecto →</button>`;this.host.classList.add('is-complete');clearInterval(this.timer);this._dock();}

  _dock(){
    // Native dialogs are in the top layer: keep the tutor reachable inside them.
    const dialog=[...document.querySelectorAll('dialog[open]')].at(-1);
    const lightbox=$('#tut-lightbox:not(.hidden)');
    const modal=lightbox||$('.part-editor-overlay')||(!this.b.aula.overlay?.classList.contains('hidden')?this.b.aula.overlay:null)||(!this.b.render.host?.hidden?this.b.render.host:null);
    const parent=dialog||modal||document.body;
    if(this.host.parentElement!==parent)parent.appendChild(this.host);
    if(this.ring.parentElement!==parent)parent.appendChild(this.ring);
    if(this.connector.parentElement!==parent)parent.appendChild(this.connector);
    if(this.demoCursor.parentElement!==parent)parent.appendChild(this.demoCursor);
    this.host.classList.toggle('is-in-modal',parent!==document.body);
    this.ring.classList.toggle('is-in-modal',parent!==document.body);
    this.connector.classList.toggle('is-in-modal',parent!==document.body);
    this.demoCursor.classList.toggle('is-in-modal',parent!==document.body);
    const r=this.b.manager.container.getBoundingClientRect();
    const available=parent===document.body?r.width:innerWidth;
    const width=Math.min(this.host.classList.contains('is-welcome')?340:328,available-24);
    this.host.style.width=`${Math.max(260,width)}px`;
    if(this.minimized&&!this.host.querySelector('[data-guide="expand"]')){
      const expand=document.createElement('button');expand.type='button';expand.dataset.guide='expand';expand.className='guide-expand';
      // Keep the compact state accessible without stealing editor gestures.
      expand.textContent='Reanudar tutorial →';this.host.appendChild(expand);
    }
    if(this.minimized){
      const space=this._space();
      Object.assign(this.host.style,{left:`${Math.max(12,space.width-247)}px`,top:`${Math.max(12,space.height-96)}px`,right:'auto',bottom:'auto'});
      return;
    }
    if(this.host.classList.contains('is-welcome')||this.host.classList.contains('is-complete')){
      const space=this._space(),canvas=this.b.manager.container.getBoundingClientRect();
      const localX=canvas.left-space.left+(canvas.width-Math.min(width,canvas.width-24))/2;
      const localY=Math.max(18,canvas.top-space.top+(canvas.height-Math.min(this.host.offsetHeight||520,canvas.height-36))/2);
      Object.assign(this.host.style,{left:`${Math.max(12,localX)}px`,top:`${localY}px`,right:'auto',bottom:'auto'});
      return;
    }
    this._positionCoachmark();
  }

  _space(){
    const parent=this.host.parentElement;
    if(!parent||parent===document.body)return {left:0,top:0,width:innerWidth,height:innerHeight,right:innerWidth,bottom:innerHeight};
    const r=parent.getBoundingClientRect();
    return {left:r.left,top:r.top,width:r.width,height:r.height,right:r.right,bottom:r.bottom};
  }

  _targetElement(){
    if(!this.step?.target)return null;
    const parent=this.host.parentElement;
    const nodes=[];
    if(parent&&parent!==document.body)nodes.push(...parent.querySelectorAll(this.step.target));
    nodes.push(...document.querySelectorAll(this.step.target));
    return [...new Set(nodes)].find(node=>{
      if(node===this.host||this.host.contains(node))return false;
      const r=node.getBoundingClientRect(),style=getComputedStyle(node);
      return r.width>0&&r.height>0&&style.display!=='none'&&style.visibility!=='hidden';
    })||null;
  }

  _targetRect(){
    const canvas=this.b.manager.renderer.domElement;
    const resultKind={heb:'HEB',ipe:'IPE','part-create':'stiffener',base:'base',bolt:'bolt'}[this.step?.id];
    const resultObject=this.ready&&(resultKind?this.object(resultKind):this.step?.id?.startsWith('weld-')?this.b.manager.objects.filter(object=>object.type==='weld').at(-1):null);
    if(resultObject?.mesh){
      const box=new THREE.Box3().setFromObject(resultObject.mesh),p=this._screen(box.getCenter(new THREE.Vector3())),raw=canvas.getBoundingClientRect();
      if(Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=raw.left&&p.x<=raw.right&&p.y>=raw.top&&p.y<=raw.bottom)return {left:p.x-58,top:p.y-48,right:p.x+58,bottom:p.y+48,width:116,height:96,element:canvas};
    }
    const element=this._targetElement();
    if(!element){
      if(!this.ready)return null;
      const raw=canvas.getBoundingClientRect(),x=raw.left+raw.width*.52,y=raw.top+raw.height*.48;
      return {left:x-56,top:y-44,right:x+56,bottom:y+44,width:112,height:88,element:canvas};
    }
    const raw=element.getBoundingClientRect();
    if(element.matches('canvas')){
      let x=raw.left+raw.width*.52,y=raw.top+raw.height*.48;
      if(this.weldGuide){const a=this._screen(this.weldGuide.a),b=this._screen(this.weldGuide.b);x=(a.x+b.x)/2;y=(a.y+b.y)/2;}
      else {
        const focus=this.object('IPE')||this.object('HEB')||this.b.selection?.selected;
        if(focus?.mesh){const box=new THREE.Box3().setFromObject(focus.mesh),p=this._screen(box.getCenter(new THREE.Vector3()));if(Number.isFinite(p.x)&&Number.isFinite(p.y)){x=p.x;y=p.y;}}
      }
      return {left:x-56,top:y-44,right:x+56,bottom:y+44,width:112,height:88,element};
    }
    if(element.id==='properties-panel'){
      const height=Math.min(190,raw.height),top=raw.top+Math.min(70,Math.max(0,raw.height-height)/2);
      return {left:raw.left+6,top,right:raw.right-6,bottom:top+height,width:Math.max(0,raw.width-12),height,element};
    }
    return {left:raw.left,top:raw.top,right:raw.right,bottom:raw.bottom,width:raw.width,height:raw.height,element};
  }

  _localRect(rect){
    const space=this._space();
    return {...rect,left:rect.left-space.left,right:rect.right-space.left,top:rect.top-space.top,bottom:rect.bottom-space.top};
  }

  _positionCoachmark(){
    const targetGlobal=this._targetRect();if(!targetGlobal)return;
    const target=this._localRect(targetGlobal),space=this._space(),w=this.host.offsetWidth||328,h=Math.min(this.host.offsetHeight||430,space.height-24),gap=22,pad=12;
    const clamp=(value,min,max)=>Math.min(Math.max(value,min),Math.max(min,max));
    const candidates={
      right:{left:target.right+gap,top:clamp((target.top+target.bottom-h)/2,pad,space.height-h-pad)},
      left:{left:target.left-w-gap,top:clamp((target.top+target.bottom-h)/2,pad,space.height-h-pad)},
      below:{left:clamp((target.left+target.right-w)/2,pad,space.width-w-pad),top:target.bottom+gap},
      above:{left:clamp((target.left+target.right-w)/2,pad,space.width-w-pad),top:target.top-h-gap},
    };
    const element=targetGlobal.element;
    const order=element?.closest('#ribbon')?['below','right','left','above']
      :element?.closest('#properties-panel')?['left','below','above','right']
      :element?.closest('#sidebar')?['right','below','above','left']
      :['right','left','below','above'];
    const fits=point=>point.left>=pad&&point.top>=pad&&point.left+w<=space.width-pad&&point.top+h<=space.height-pad;
    let point=order.map(side=>candidates[side]).find(fits);
    if(!point){
      const scored=order.map(side=>({side,point:candidates[side],room:side==='right'?space.width-target.right:side==='left'?target.left:side==='below'?space.height-target.bottom:target.top})).sort((a,b)=>b.room-a.room)[0].point;
      point={left:clamp(scored.left,pad,space.width-w-pad),top:clamp(scored.top,pad,space.height-h-pad)};
    }
    Object.assign(this.host.style,{left:`${point.left}px`,top:`${point.top}px`,right:'auto',bottom:'auto'});
  }

  locate(){
    if(!this.step||this.minimized)return;
    let target=this._targetElement();
    if((!target&&this.step.target.includes('data-action'))||(target?.closest('#ribbon')&&!target.getClientRects().length)){$('[data-ribbon-category="TODOS"]')?.click();target=$(this.step.target);}
    if(target){
      target.closest('details')?.setAttribute('open','');
      if(target.closest('#sidebar'))this._showBrowser();
      // Scroll the ribbon/inspector, never the page or the 3D camera.
      target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
    }
    this._dock();this._positionRing();
  }
  _positionRing(){
    const global=this._targetRect();
    if(!global||this.minimized||this.host.hidden){this.ring.hidden=this.connector.hidden=true;return;}
    const r=this._localRect(global),space=this._space(),visible=r.right>0&&r.bottom>0&&r.left<space.width&&r.top<space.height;
    this.ring.hidden=this.connector.hidden=!visible;if(!visible)return;
    const inset=global.element?.matches('canvas')?0:4;
    Object.assign(this.ring.style,{left:`${r.left-inset}px`,top:`${r.top-inset}px`,width:`${r.width+inset*2}px`,height:`${r.height+inset*2}px`});
    this.ring.classList.toggle('is-ready',this.ready);this.ring.classList.toggle('label-below',r.top<42);
    this.connector.classList.toggle('is-ready',this.ready);
    this.ring.querySelector('b').textContent=this.ready?'✓':String(this.index+1).padStart(2,'0');
    this.ring.querySelector('em').textContent=this._targetPrompt();
    this._positionConnector(r);
  }

  _positionConnector(target){
    const space=this._space(),hostGlobal=this.host.getBoundingClientRect(),host={left:hostGlobal.left-space.left,top:hostGlobal.top-space.top,right:hostGlobal.right-space.left,bottom:hostGlobal.bottom-space.top};
    const tc={x:(target.left+target.right)/2,y:(target.top+target.bottom)/2},hc={x:(host.left+host.right)/2,y:(host.top+host.bottom)/2};
    const horizontal=Math.abs(tc.x-hc.x)>Math.abs(tc.y-hc.y);let sx,sy,ex,ey,c1x,c1y,c2x,c2y;
    if(horizontal){
      const targetOnRight=tc.x>hc.x;sx=targetOnRight?host.right:host.left;sy=Math.min(Math.max(tc.y,host.top+24),host.bottom-24);ex=targetOnRight?target.left:target.right;ey=tc.y;
      const bend=Math.max(28,Math.abs(ex-sx)*.42);c1x=sx+(targetOnRight?bend:-bend);c1y=sy;c2x=ex+(targetOnRight?-bend*.55:bend*.55);c2y=ey;
    }else{
      const targetBelow=tc.y>hc.y;sx=Math.min(Math.max(tc.x,host.left+28),host.right-28);sy=targetBelow?host.bottom:host.top;ex=tc.x;ey=targetBelow?target.top:target.bottom;
      const bend=Math.max(28,Math.abs(ey-sy)*.42);c1x=sx;c1y=sy+(targetBelow?bend:-bend);c2x=ex;c2y=ey+(targetBelow?-bend*.55:bend*.55);
    }
    const d=`M${sx.toFixed(1)} ${sy.toFixed(1)} C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
    const svg=this.connector.firstElementChild;svg.setAttribute('viewBox',`0 0 ${space.width} ${space.height}`);
    for(const path of svg.querySelectorAll('path.guide-connector-path,path.guide-connector-shadow'))path.setAttribute('d',d);
    const pulse=svg.querySelector('.guide-connector-pulse');pulse.setAttribute('cx',String(ex));pulse.setAttribute('cy',String(ey));
  }

  async _animateDemoCursor(){
    const targetGlobal=this._targetRect();if(!targetGlobal)return;
    const space=this._space(),button=this.host.querySelector('[data-guide="demo"]')?.getBoundingClientRect(),end={x:(targetGlobal.left+targetGlobal.right)/2-space.left,y:(targetGlobal.top+targetGlobal.bottom)/2-space.top};
    const start={x:(button?.left??this.host.getBoundingClientRect().left)+20-space.left,y:(button?.top??this.host.getBoundingClientRect().top)+16-space.top};
    this.demoCursor.hidden=false;this.demoCursor.classList.remove('is-clicking');
    this.cursorAnimation=this.demoCursor.animate([{transform:`translate(${start.x}px,${start.y}px) scale(.9)`,opacity:0},{offset:.18,opacity:1},{transform:`translate(${end.x}px,${end.y}px) scale(1)`,opacity:1}],{duration:680,easing:'cubic-bezier(.22,.8,.3,1)',fill:'forwards'});
    await this.cursorAnimation.finished.catch(()=>{});
    if(this.abort?.signal.aborted)throw new DOMException('Tutorial cerrado','AbortError');
    this.demoCursor.classList.add('is-clicking');await this._wait(260);this.demoCursor.hidden=true;this.demoCursor.classList.remove('is-clicking');
  }

  _field(selector,value,change=true){
    const input=$(selector);if(!input)throw new Error('Abre el panel indicado para continuar.');
    input.closest('details')?.setAttribute('open','');
    if(input.matches('select')){
      const option=[...input.options].find(option=>option.value.replaceAll(' ','')===String(value).replaceAll(' ',''));
      if(!option)throw new Error('Elige una de las opciones disponibles.');value=option.value;
    }
    input.value=String(value);
    input.dispatchEvent(new Event('input',{bubbles:true}));if(change)input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  _press(selector){const button=$(selector);if(!button)throw new Error('La herramienta indicada no está disponible.');button.closest('details')?.setAttribute('open','');button.click();}
  async _wait(ms=420){const signal=this.abort.signal;if(signal.aborted)throw new DOMException('Tutorial cerrado','AbortError');await new Promise((resolve,reject)=>{const id=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},ms);const cancel=()=>{clearTimeout(id);reject(new DOMException('Tutorial cerrado','AbortError'));};signal.addEventListener('abort',cancel,{once:true});});}
  async _transform(object,position,rotation){
    if(!object)throw new Error('Crea primero el perfil del paso anterior.');this.b.select(object);
    for(const [i,axis] of ['x','y','z'].entries())this._field(`#prop-p${axis}`,position[i],false);
    if(rotation)for(const [i,axis] of ['x','y','z'].entries())this._field(`#prop-r${axis}`,rotation[i],false);
    this._openDetails('#btn-apply-transform');this.locate();await this._wait();this._press('#btn-apply-transform');
  }

  async demonstrate(action){
    const b=this.b,m=b.manager;
    if(['sectionSize','sectionSaveX'].includes(action)&&!b.sections.active)b.sections.open('A');
    if(['partOpen','partOutline','partCreate'].includes(action)&&!$('.part-editor-overlay')){
      b.sections.close();b.setTool('select');b.select(this.object('HEB'));m.setCameraView('top');
      this._press('[data-action="open-custom-part"]');this._field('.part-editor [data-work-view]','top');
      if(action==='partCreate')await this.demonstrate('partOutline');
    }
    if(action.startsWith('aula:')){b.aula.show();this._press(`[data-tab="tut-${action.split(':')[1]}"]`);this.events.add(`tut-${action.split(':')[1]}`);return;}
    switch(action){
      case 'heb':if(!this.object('HEB'))this._press('[data-action="add-heb-col"]');break;
      case 'columnSize':b.select(this.object('HEB'));this._field('#prop-length',1200,false);await this._wait();this._press('#btn-apply-profile');await this._transform(this.object('HEB'),[0,620,0],[-90,0,0]);break;
      case 'ipe':if(!this.object('IPE'))this._press('[data-action="add-ipe"]');m.setCameraView('iso');m.fitAll(1.5);break;
      case 'zoom':case 'orbit':case 'pan':await this._cameraDemo(action);break;
      case 'fit':m.fitAll(1.5);this.events.add('fit-demo');break;
      case 'join':await this._transform(this.object('IPE'),[0,820,-600],[0,0,0]);m.setCameraView('iso');m.camera.position.set(2,1.6,-3);m.orbitControls.update();m.fitAll(1.5);break;
      case 'move':b.setTool('move');break;
      case 'axesOff':if(m.profileAxes.enabled)this._press('#inertia-axes-toggle');break;
      case 'axesOn':if(!m.profileAxes.enabled)this._press('#inertia-axes-toggle');break;
      case 'plan':case 'front':case 'lateral':this._press(`[data-action="view-${{plan:'top',front:'front',lateral:'right'}[action]}"]`);m.fitAll(1.4);break;
      case 'cavalier':this._press('[data-tree-view="view-cavalier"]');break;
      case 'sectionX':b.sections.open('A');this._field('[data-cut-axis]','x');this._field('[data-cut-position]',0);break;
      case 'sectionSize':this._press('[data-box-area="3"]');break;
      case 'sectionSaveX':this._press('[data-view-cut]');await this._wait();this._press('[data-save-cut]');break;
      case 'sectionZ':b.sections.open('B');this._field('[data-cut-axis]','z');this._field('[data-cut-position]',0);this._press('[data-view-cut]');await this._wait();this._press('[data-save-cut]');break;
      case 'properties':for(const el of document.querySelectorAll('#properties-panel summary'))if(el.textContent.includes('Propiedades de sección'))el.parentElement.open=true;this.events.add('properties-demo');break;
      case 'grade':this._field('#prop-steel-grade','S355JR');break;
      case 'partOpen':if(!$('.part-editor-overlay'))this._press('[data-action="open-custom-part"]');this._field('.part-editor [data-work-view]','top');break;
      case 'partOutline':{
        this._press('.part-editor [data-clear]');this._field('.part-editor [name="role"]','column-stiffener');this._field('.part-editor [name="name"]','Rigidizador · práctica');this._field('.part-editor [name="thickness"]',12);this._field('.part-editor [name="planeOffset"]',295.75);
        for(const [u,v] of PRACTICE_OUTLINE){this._field('[data-coordinate-u]',u,false);this._field('[data-coordinate-v]',v,false);this._press('[data-add-coordinate]');await this._wait(280);}
        $('.part-editor-overlay').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));break;
      }
      case 'partCreate':this._press('.part-editor [data-create]');break;
      case 'weldStiffener':case 'weldBeam':await this._weldDemo();break;
      case 'base':if(!this.object('base'))this._press('[data-action="add-baseplate"]');await this._transform(this.object('base'),[0,10,0],[-90,0,0]);m.setCameraView('iso');m.fitAll(1.5);break;
      case 'baseHole':if(!$('.plate-hole-row'))this._press('#btn-add-plate-hole');this._field('[data-hole-u]',120,false);this._field('[data-hole-v]',-120,false);this._field('[data-hole-d]',18,false);await this._wait();this._press('#btn-apply-plate-holes');break;
      case 'bolt':{
        if(this.object('bolt'))break;
        m.setCameraView('top');m.focusOnObject(this.object('base'),{animate:false,padding:1.8});this._press('[data-action="add-bolt-set"]');
        const p=this._screen(new THREE.Vector3(.12,.02,.12));m.renderer.domElement.dispatchEvent(new MouseEvent('click',{clientX:p.x,clientY:p.y,button:0,bubbles:true}));break;
      }
      case 'boltLength':this._field('#prop-fastener-component','bolt');this._field('#prop-component-thickness',45,false);await this._wait();this._press('#btn-apply-fastener-component');await this._transform(this.object('bolt'),[120,-22,120],[0,0,0]);break;
      case 'nut':this._field('#prop-fastener-component','nut');this._field('#prop-component-y',11.5,false);this._field('#prop-component-rotation',30,false);await this._wait();this._press('#btn-apply-fastener-component');break;
      case 'washer':this._field('#prop-fastener-component','nutWasher');this._field('#prop-component-thickness',4,false);this._field('#prop-component-outer',32,false);this._field('#prop-component-y',20,false);await this._wait();this._press('#btn-apply-fastener-component');break;
      case 'removePart':this._press('#btn-remove-fastener-part');break;
      case 'restorePart':this._press('#btn-restore-fastener-part');break;
      case 'headWasher':this._field('#prop-fastener-component','headWasher');this._field('#prop-component-outer',34,false);this._field('#prop-component-gap',0,false);await this._wait();this._press('#btn-apply-fastener-component');break;
      case 'clear':this._press('#clear-editor');break;
      case 'library':await b.library.show();await this._wait();this._dock();this._press('[data-insert-detail]');break;
      case 'librarySelect':{const first=m.objects.find(o=>o.params.assemblyId);if(first)b.selection.selectObject(first,{ctrlKey:true});break;}
      case 'aulaPhoto':this._press('#tut-gallery-grid [data-gallery-image]');break;
      case 'aulaAnswer':{
        if(!$('#q-options .q-opt')){b.aula.currentQ=0;b.aula.loadQuiz();}
        const answer=b.aula.questions[b.aula.currentQ].ans;
        $('#q-options').children[answer].click();this.events.add('quiz-answer');break;
      }
      case 'renderStyle':this._press('[data-action="mode-pbr"]');m.fitAll(1.4);break;
      case 'renderOpen':b.render.open();await this._wait(700);break;
      case 'renderExport':this._press('[data-render-export]');this.events.add('render-export');break;
    }
  }

  async _cameraDemo(kind){
    const m=this.b.manager;m.cancelCameraMotion();const start=m.camera.position.clone(),target=m.orbitControls.target.clone();
    for(let i=1;i<=24;i++){
      const t=i/24;
      if(kind==='zoom')m.camera.position.copy(target).add(start.clone().sub(target).multiplyScalar(1-.25*t));
      if(kind==='orbit')m.camera.position.copy(start.clone().sub(target).applyAxisAngle(new THREE.Vector3(0,1,0),.55*t).add(target));
      if(kind==='pan'){const offset=new THREE.Vector3(.2*t,.1*t,0);m.camera.position.copy(start).add(offset);m.orbitControls.target.copy(target).add(offset);}
      m.orbitControls.update();await this._wait(22);
    }
    this.events.add(kind==='zoom'?'wheel':kind==='orbit'?'drag:0':'drag:2');
  }

  _screen(point){const r=this.b.manager.renderer.domElement.getBoundingClientRect(),p=point.clone().project(this.b.manager.camera);return{x:r.left+(p.x+1)*r.width/2,y:r.top+(1-p.y)*r.height/2};}
  _setupWeld(kind){
    const b=this.b,m=b.manager,owner=this.object(kind==='stiffener'?'stiffener':'IPE'),neighbour=this.object('HEB');
    if(!owner||!neighbour)return;
    m.setCameraView('iso');b.select(null);m.scene.updateMatrixWorld(true);b.weld.radius=.003;
    b.snap.preparePointer({clientX:0,clientY:0});b.weld.joints.pick(owner);
    // A chained seam can wrap around flange, radius and web. Its end-to-end
    // chord may cross empty space: teach on one real straight edge of its path.
    const candidates=b.weld.joints.segments.filter(s=>s.neighbour===neighbour).flatMap(segment=>{
      const path=segment.polyline||[{point:segment.a,normal:segment.normal},{point:segment.b,normal:segment.normal}];
      return path.slice(1).map((node,i)=>({a:path[i].point,b:node.point,
        normal:path[i].normal.clone().add(node.normal).normalize(),owner,neighbour}));
    }).filter(s=>s.a.distanceTo(s.b)>.03);
    candidates.sort((a,c)=>{
      const score=s=>kind==='beam'?Math.abs(s.a.y-s.b.y)*5-s.a.distanceTo(s.b):s.a.distanceTo(s.b);
      return score(c)-score(a);
    });
    const segment=candidates[0];if(!segment)return;
    const mid=segment.a.clone().lerp(segment.b,.5);
    m.camera.position.copy(mid).add(segment.normal.clone().multiplyScalar(.5)).add(new THREE.Vector3(.32,.2,-.36));
    m.orbitControls.target.copy(mid);m.orbitControls.update();m.camera.updateMatrixWorld(true);
    const desired=kind==='beam'?(this.object('IPE').sectionGeometry?.dimensions?.h||200)/1000*2/3:null;
    const length=segment.a.distanceTo(segment.b),fraction=desired?Math.min(.92,desired/length):.7;
    this.weldGuide={owner,segment,a:segment.a.clone().lerp(segment.b,(1-fraction)/2),b:segment.a.clone().lerp(segment.b,(1+fraction)/2)};
  }
  _drawBeacons(){
    if(!this.weldGuide||this.ready||this.minimized){this.beacons.replaceChildren();return;}
    if(!this.beacons.childElementCount)this.beacons.innerHTML='<span>1</span><span>2</span>';
    const rect=this.b.manager.container.getBoundingClientRect();[this.weldGuide.a,this.weldGuide.b].forEach((point,i)=>{const p=this._screen(point);this.beacons.children[i].style.cssText=`left:${p.x-rect.left}px;top:${p.y-rect.top}px`;});
  }
  async _weldDemo(){
    if(!this.weldGuide)throw new Error('No hay contacto entre estas piezas. Revisa las cotas de los pasos anteriores.');
    this.b.setTool('weld');const guide=this.weldGuide;
    for(const point of [guide.a,guide.b]){
      const p=this._screen(point),event={clientX:p.x,clientY:p.y,button:0};
      this.b.weld.handleMouseMove(event);await this._wait(650);this.b.weld.handleClick(event);
    }
    if(!this._check())throw new Error('No se ha creado el cordón. Acerca el cursor a la junta marcada y fija los dos extremos.');
  }
  _weldCompleted(){
    if(!this.weldGuide)return false;
    const axis=new THREE.Line3(this.weldGuide.segment.a,this.weldGuide.segment.b);
    const tolerance=.0002;
    return this.b.manager.objects.some(object=>object.type==='weld'&&!this.baseline.weldIds.includes(object.id)
      &&[object.pointA,object.pointB].every(point=>axis.closestPointToPoint(point,true,new THREE.Vector3()).distanceTo(point)<tolerance)
      &&(this.step.id!=='weld-beam'||object.getLength()+tolerance>=.2*2/3));
  }
}
