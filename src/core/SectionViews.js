import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { cutSurface } from './CutSurface.js';
import '../ui/section-views.css';

const AXES=['x','y','z'];
const copy=value=>JSON.parse(JSON.stringify(value));
const titles={A:'SECCIÓN A-A',B:'SECCIÓN B-B',C:'SECCIÓN C-C'};

export class SectionViews {
  constructor(manager,{onSave,onViewChange,toast}={}) {
    this.manager=manager;this.onSave=onSave;this.onViewChange=onViewChange;this.toast=toast;
    this.views={};this.active=null;this.editing=true;this.originalMaterials=new Map();
    this.planes=Array.from({length:6},()=>new THREE.Plane());
    this.caps=new THREE.Group();this.caps.name='Superficies reales del corte';manager.scene.add(this.caps);
    this.box=new THREE.Box3();this.boxHelper=new THREE.Box3Helper(this.box,0x337fa5);
    this.boxHelper.material.transparent=true;this.boxHelper.material.opacity=.85;this.boxHelper.material.depthTest=false;
    this.boxHelper.visible=false;this.boxHelper.renderOrder=100;manager.scene.add(this.boxHelper);
    this.face=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({color:0x368cc0,transparent:true,opacity:.08,side:THREE.DoubleSide,depthWrite:false,depthTest:false}));
    this.face.visible=false;manager.scene.add(this.face);
    this.pivot=new THREE.Object3D();manager.scene.add(this.pivot);
    this.controls=new TransformControls(manager.camera,manager.renderer.domElement);
    this.controls.setSize(.8);this.controls.setTranslationSnap(.00001); // 0.01 mm.
    manager.scene.add(this.controls.getHelper());this.controls.enabled=false;
    this.controls.addEventListener('dragging-changed',event=>{manager.orbitControls.enabled=!event.value;manager._isDragging=event.value;});
    this.controls.addEventListener('objectChange',()=>this._drag());
    this.controls.addEventListener('mouseDown',()=>{this.dragStart=this.pivot.position.clone();this.dragState=copy(this.state);});
    this.controls.addEventListener('mouseUp',()=>{
      manager._justFinishedDragging=true;setTimeout(()=>{manager._justFinishedDragging=false;},150);
      this._updateFields();this._rebuildCaps();
    });
    manager.transformControls.addEventListener('objectChange',()=>{if(this.active&&!this.editing)this._scheduleCaps();});
    document.addEventListener('camera-view-changed',()=>{this.controls.camera=manager.camera;});
    manager.sectionViews=this;manager.renderer.localClippingEnabled=true;
    this.panel=document.createElement('section');this.panel.className='section-cut-panel';this.panel.hidden=true;
    this.panel.setAttribute('aria-label','Caja de sección');manager.container.appendChild(this.panel);
  }
  get state(){return this.views[this.active];}
  modelBounds(){
    const box=new THREE.Box3();
    this.manager.objects.filter(object=>object.mesh?.visible!==false).forEach(object=>box.expandByObject(object.mesh));
    if(box.isEmpty())box.set(new THREE.Vector3(-.5,0,-.5),new THREE.Vector3(.5,1,.5));
    return box;
  }
  _newState(id){
    const box=this.modelBounds(),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
    box.expandByScalar(Math.max(.01,size.length()*.04));
    const axis=id==='B'?'z':id==='C'?'y':'x';
    return {axis,keep:'negative',position:center[axis],min:box.min.toArray(),max:box.max.toArray(),saved:false,camera:null};
  }
  open(id){
    if(!titles[id])return;
    this.active=id;this.views[id]||=this._newState(id);this.editing=this.state.camera?.mode!=='ortho';
    this.panel.hidden=false;this._render();this._apply();
    if(this.state.camera)this._restoreCamera(this.state.camera);
    else this.edit3D();
    this._setControls();this.onViewChange?.(`section-${id}`);
  }
  close(){
    if(!this.active)return;
    this.active=null;this.panel.hidden=true;this.boxHelper.visible=this.face.visible=false;
    this.controls.detach();this.controls.enabled=false;
    this.manager.transformControls.enabled=true;this.manager.transformControls.getHelper().visible=true;
    for(const [material,original] of this.originalMaterials){material.clippingPlanes=original.planes;material.clipShadows=original.shadows;material.clipIntersection=original.intersection;material.needsUpdate=true;}
    this.originalMaterials.clear();this._clearCaps();
  }
  exportState(){return {version:1,views:copy(this.views),active:this.active};}
  importState(data){
    this.close();this.views={};
    for(const id of ['A','B','C']) {
      const state=data?.views?.[id];
      if(state&&AXES.includes(state.axis)&&['negative','positive'].includes(state.keep)&&Number.isFinite(state.position)
        &&['min','max'].every(key=>Array.isArray(state[key])&&state[key].length===3&&state[key].every(Number.isFinite))
        &&state.min.every((value,i)=>value<state.max[i]))this.views[id]=copy(state);
    }
    if(titles[data?.active]&&this.views[data.active])this.open(data.active);
  }
  save(){
    if(!this.active)return;
    const m=this.manager;
    this.state.camera={mode:m._cameraMode,position:m.camera.position.toArray(),target:m.orbitControls.target.toArray(),up:m.camera.up.toArray(),zoom:m.camera.zoom};
    this.state.saved=true;this._updateFields();this.onSave?.();
    this.toast?.(`${titles[this.active]} · corte y encuadre guardados en el proyecto`);
  }
  _restoreCamera(state){
    const m=this.manager;
    if(!['position','target','up'].every(key=>Array.isArray(state?.[key])&&state[key].length===3&&state[key].every(Number.isFinite)))return;
    this._setCameraView(state.mode==='ortho'?(this.state.axis==='x'?'right':this.state.axis==='y'?'top':'front'):'iso');
    m.camera.position.fromArray(state.position);m.camera.up.fromArray(state.up);m.camera.zoom=Number(state.zoom)||1;
    m.camera.updateProjectionMatrix();m.orbitControls.target.fromArray(state.target);m.orbitControls.update();m._updateZoomLabel();
  }
  edit3D(){
    this.editing=true;this._setCameraView('iso');
    this._focusBox(1.4);this._setControls();
    this._updateFields();
  }
  view2D(){
    const state=this.state,m=this.manager;
    const view=state.axis==='x'?(state.keep==='negative'?'right':'left'):state.axis==='y'?(state.keep==='negative'?'top':'bottom'):(state.keep==='negative'?'front':'back');
    this.editing=false;this._setCameraView(view);
    this._focusBox(1.2);
    this._setControls();this._updateFields();
  }
  containsPoint(point){return !this.active||this.planes.every(plane=>plane.distanceToPoint(point)>=-1e-6);}
  _setCameraView(view){this.changingCamera=true;try{this.manager.setCameraView(view);}finally{this.changingCamera=false;}}
  _focusBox(padding){
    const m=this.manager,width=m.container.clientWidth,height=m.container.clientHeight;
    const reserved=Math.min(this.panel.offsetWidth+30,width*.55),available=width-reserved;
    m.focusOnObject({mesh:this.boxHelper},{animate:false,padding});
    if(m._cameraMode==='ortho') {
      const projected=m._orthographicBounds(this.box);
      m.camera.zoom=Math.min(m._baseFrustumSize/Math.max(.001,projected.height),m._baseFrustumSize*(available/height)/Math.max(.001,projected.width))/padding;
      m.camera.updateProjectionMatrix();
    } else {
      const projected=m._orthographicBounds(this.box);
      const distance=m.camera.position.distanceTo(m.orbitControls.target);
      const required=projected.width*padding/(2*Math.tan(THREE.MathUtils.degToRad(m.camera.fov/2))*available/height)+this.box.getSize(new THREE.Vector3()).length()*.5;
      if(required>distance)m.camera.position.sub(m.orbitControls.target).multiplyScalar(required/distance).add(m.orbitControls.target);
    }
    const distance=m.camera.position.distanceTo(m.orbitControls.target);
    const worldPerPixel=m._cameraMode==='ortho'?m._baseFrustumSize/m.camera.zoom/height:2*distance*Math.tan(THREE.MathUtils.degToRad(m.camera.fov/2))/height;
    const offset=new THREE.Vector3(1,0,0).applyQuaternion(m.camera.quaternion).multiplyScalar(reserved*.5*worldPerPixel);
    m.camera.position.sub(offset);m.orbitControls.target.sub(offset);m.orbitControls.update();m._updateZoomLabel();
  }
  filterHits(hits){return this.active?hits.filter(hit=>this.containsPoint(hit.point)):hits;}
  selectableCaps(){return this.active?this.caps.children.filter(child=>child.isMesh):[];}
  sync(){if(this.active){this._applyMaterials();this._rebuildCaps();}}
  _applyMaterials(){
    for(const object of this.manager.objects)object.mesh?.traverse(mesh=>{
      if(!mesh.isMesh)return;
      for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]) {
        if(!material)continue;
        if(!this.originalMaterials.has(material)){this.originalMaterials.set(material,{planes:material.clippingPlanes,shadows:material.clipShadows,intersection:material.clipIntersection});material.needsUpdate=true;}
        material.clippingPlanes=this.planes;
        material.clipShadows=true;material.clipIntersection=false;
      }
    });
  }
  _apply(){
    const state=this.state;if(!state)return;
    const min=state.min.slice(),max=state.max.slice(),index=AXES.indexOf(state.axis);
    if(state.keep==='negative')max[index]=Math.min(max[index],state.position);
    else min[index]=Math.max(min[index],state.position);
    for(let i=0;i<3;i++) {
      const unit=new THREE.Vector3();unit.setComponent(i,1);
      this.planes[i*2].set(unit,-min[i]);this.planes[i*2+1].set(unit.clone().negate(),max[i]);
    }
    // Keep the complete editable box visible, including the part being removed.
    this.box.min.fromArray(state.min);this.box.max.fromArray(state.max);
    this.boxHelper.updateMatrixWorld(true);
    const remaining=AXES.filter(axis=>axis!==state.axis),points=[];
    for(const [a,b] of [[0,0],[1,0],[1,1],[0,1]]) {
      const point=new THREE.Vector3();point[state.axis]=state.position;
      point[remaining[0]]=state[a?'max':'min'][AXES.indexOf(remaining[0])];
      point[remaining[1]]=state[b?'max':'min'][AXES.indexOf(remaining[1])];points.push(point);
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,1,2,0,2,3].flatMap(i=>points[i].toArray()),3));
    this.face.geometry.dispose();this.face.geometry=geometry;
    this._applyMaterials();this._setControls();this._scheduleCaps();
  }
  _setControls(){
    if(!this.active)return;
    this.boxHelper.visible=this.face.visible=this.editing;
    this.manager.transformControls.enabled=!this.editing;
    this.manager.transformControls.getHelper().visible=!this.editing;
    this.controls.enabled=this.editing;this.controls.camera=this.manager.camera;
    if(!this.editing){this.controls.detach();return;}
    const center=this.box.getCenter(new THREE.Vector3());center[this.state.axis]=this.state.position;
    if(!this.controls.dragging)this.pivot.position.copy(center);
    this.controls.showX=this._controlTarget==='box'||this.state.axis==='x';
    this.controls.showY=this._controlTarget==='box'||this.state.axis==='y';
    this.controls.showZ=this._controlTarget==='box'||this.state.axis==='z';
    this.controls.attach(this.pivot);
  }
  _drag(){
    if(!this.active||!this.controls.dragging||!this.dragState)return;
    const delta=this.pivot.position.clone().sub(this.dragStart);
    if(this._controlTarget==='box') {
      this.state.min=this.dragState.min.map((value,i)=>value+delta.getComponent(i));
      this.state.max=this.dragState.max.map((value,i)=>value+delta.getComponent(i));
    }
    const index=AXES.indexOf(this.state.axis);
    this.state.position=THREE.MathUtils.clamp(this.dragState.position+delta[this.state.axis],this.state.min[index],this.state.max[index]);this.state.saved=false;
    this._apply();this._updateFields();
  }
  _scheduleCaps(){
    if(this.capFrame)return;
    this.capFrame=requestAnimationFrame(()=>{this.capFrame=null;if(this.active)this._rebuildCaps();});
  }
  _clearCaps(){
    for(const child of [...this.caps.children]){child.geometry?.dispose();child.material?.dispose();this.caps.remove(child);}
  }
  _rebuildCaps(){
    this._clearCaps();if(!this.active)return;
    for(const object of this.manager.objects) {
      if(!object.mesh||object.mesh.visible===false)continue;
      object.mesh.traverse(mesh=>{
        if(!mesh.isMesh)return;
        this.planes.forEach((plane,index)=>{
          const surface=cutSurface(mesh,plane);if(!surface)return;
          const otherPlanes=this.planes.filter((_,i)=>i!==index);
          const material=new THREE.ShaderMaterial({
            uniforms:{pitch:{value:.003},paper:{value:new THREE.Color(object.params.materialKind==='concrete'?'#ccd2d2':'#d7e6ec')},ink:{value:new THREE.Color('#416777')}},
            vertexShader:`#include <clipping_planes_pars_vertex>\nvarying vec2 hatchUv;\nvoid main(){hatchUv=uv;vec4 mvPosition=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*mvPosition;\n#include <clipping_planes_vertex>\n}`,
            fragmentShader:`#include <clipping_planes_pars_fragment>\nuniform float pitch;uniform vec3 paper;uniform vec3 ink;varying vec2 hatchUv;\nvoid main(){\n#include <clipping_planes_fragment>\nfloat value=(hatchUv.x+hatchUv.y)/pitch;float width=max(fwidth(value),0.01);float stripe=1.0-smoothstep(0.035,0.035+width,abs(fract(value)-0.5));gl_FragColor=vec4(mix(paper,ink,stripe*0.65),1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
            side:THREE.DoubleSide,clipping:true,clippingPlanes:otherPlanes,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
          });
          const cap=new THREE.Mesh(surface.cap,material);cap.position.copy(surface.origin);cap.userData.bimId=object.id;cap.userData.sectionCap=true;cap.renderOrder=2;this.caps.add(cap);
          const edge=new THREE.LineSegments(surface.outline,new THREE.LineBasicMaterial({color:0x305a70,clippingPlanes:otherPlanes}));edge.position.copy(surface.origin);edge.renderOrder=3;this.caps.add(edge);
        });
      });
    }
  }
  _render(){
    const state=this.state;
    this.panel.innerHTML=`<header><div><small>CORTE ORTOGONAL · mm</small><strong>${titles[this.active]}</strong></div><button type="button" data-section-close aria-label="Cerrar corte">×</button></header>
      <div class="section-cut-body"><label>Eje del corte<select data-cut-axis aria-label="Eje del corte"><option value="x">X · lateral</option><option value="y">Y · horizontal</option><option value="z">Z · frontal</option></select></label>
      <label>Posición del corte<input data-cut-position aria-label="Posición del corte en milímetros" type="number" step="0.01"></label>
      <label>Conservar<select data-cut-keep aria-label="Lado conservado"><option value="negative">Lado negativo (≤ cota)</option><option value="positive">Lado positivo (≥ cota)</option></select></label>
      <label>Arrastrar<select data-cut-target aria-label="Control de la caja"><option value="plane">Plano de corte</option><option value="box">Caja completa</option></select></label>
      <button type="button" class="section-cut-apply" data-apply-cut>Aplicar cotas</button>
      <details class="section-cut-bounds" open><summary>Tamaño de la caja · metros</summary>
      ${AXES.map((axis,i)=>`<label>${['Ancho X','Altura Y','Fondo Z'][i]}<input data-box-size="${axis}" type="number" min="0.00001" step="any" aria-label="Tamaño ${axis.toUpperCase()} en metros"></label>`).join('')}
      <div class="section-cut-actions"><button type="button" data-box-area="1">Planta 1 m²</button><button type="button" data-box-area="3">Planta 3 m²</button></div><output data-box-area-status></output></details>
      <details class="section-cut-bounds"><summary>Límites de la caja · mm</summary><div class="section-cut-limits"><b>Eje</b><b>Mínimo</b><b>Máximo</b>${AXES.map(axis=>`<span>${axis.toUpperCase()}</span>${['min','max'].map(key=>`<input data-bound="${key}" data-bound-axis="${axis}" type="number" step="0.01" aria-label="${key==='min'?'Mínimo':'Máximo'} ${axis.toUpperCase()} en milímetros">`).join('')}`).join('')}</div><button type="button" data-fit-box>Ajustar caja al modelo</button></details>
      <p class="section-cut-note">Ejes globales del editor: Y vertical. Arrastre la flecha o introduzca cotas de 0,01 mm. El modelo permanece intacto.</p>
      <div class="section-cut-actions"><button type="button" data-edit-box>Editar caja 3D</button><button type="button" data-view-cut>Ver sección 2D</button></div>
      <p class="section-cut-error" role="alert" hidden></p><button type="button" class="section-cut-save" data-save-cut>Guardar corte en esta vista</button><output data-cut-status></output></div>`;
    this.panel.querySelector('[data-section-close]').onclick=()=>{this.close();this.manager.setCameraView('iso');this.manager.fitAll();this.onViewChange?.('general');};
    this.panel.querySelector('[data-cut-axis]').onchange=event=>{
      state.axis=event.target.value;const i=AXES.indexOf(state.axis);state.position=(state.min[i]+state.max[i])/2;state.saved=false;
      this._apply();this._updateFields();if(!this.editing)this.view2D();
    };
    this.panel.querySelector('[data-cut-keep]').onchange=event=>{state.keep=event.target.value;state.saved=false;this._apply();this._updateFields();if(!this.editing)this.view2D();};
    this.panel.querySelector('[data-cut-target]').onchange=event=>{this._controlTarget=event.target.value;this._setControls();};
    const apply=()=>{
      const inputs=[...this.panel.querySelectorAll('[data-bound], [data-cut-position]')];if(inputs.some(input=>!input.value.trim()||!input.reportValidity()))return false;
      const min=AXES.map(axis=>Number(this.panel.querySelector(`[data-bound="min"][data-bound-axis="${axis}"]`).value)/1000);
      const max=AXES.map(axis=>Number(this.panel.querySelector(`[data-bound="max"][data-bound-axis="${axis}"]`).value)/1000);
      const position=Number(this.panel.querySelector('[data-cut-position]').value)/1000,i=AXES.indexOf(state.axis);
      const error=this.panel.querySelector('.section-cut-error');
      if(!min.every((value,i)=>value<max[i])||position<min[i]||position>max[i]){error.hidden=false;error.textContent='El mínimo debe ser menor que el máximo y el corte debe estar dentro de la caja.';return false;}
      error.hidden=true;state.min=min;state.max=max;state.position=position;state.saved=false;this._apply();this._updateFields();
      return true;
    };
    this.panel.querySelectorAll('[data-bound], [data-cut-position]').forEach(input=>input.addEventListener('change',apply));
    const resize=dimensions=>{
      if(!dimensions.every(value=>Number.isFinite(value)&&value>0))return;
      const center=state.min.map((value,i)=>(value+state.max[i])/2);
      state.min=center.map((value,i)=>value-dimensions[i]/2);
      state.max=center.map((value,i)=>value+dimensions[i]/2);
      const index=AXES.indexOf(state.axis);state.position=THREE.MathUtils.clamp(state.position,state.min[index],state.max[index]);
      state.saved=false;this._apply();this._updateFields();
    };
    this.panel.querySelectorAll('[data-box-size]').forEach(input=>input.addEventListener('input',()=>resize(AXES.map(axis=>Number(this.panel.querySelector(`[data-box-size="${axis}"]`).value)))));
    this.panel.querySelectorAll('[data-box-area]').forEach(button=>button.onclick=()=>{
      const side=Math.sqrt(Number(button.dataset.boxArea));resize([side,state.max[1]-state.min[1],side]);
    });
    this.panel.querySelector('[data-fit-box]').onclick=()=>{
      const box=this.modelBounds();box.expandByScalar(Math.max(.01,box.getSize(new THREE.Vector3()).length()*.04));state.min=box.min.toArray();state.max=box.max.toArray();
      const i=AXES.indexOf(state.axis);state.position=THREE.MathUtils.clamp(state.position,state.min[i],state.max[i]);state.saved=false;this._apply();this._updateFields();
    };
    this.panel.querySelector('[data-apply-cut]').onclick=apply;
    this.panel.querySelector('[data-edit-box]').onclick=()=>{if(apply())this.edit3D();};
    this.panel.querySelector('[data-view-cut]').onclick=()=>{if(apply())this.view2D();};
    this.panel.querySelector('[data-save-cut]').onclick=()=>{if(apply())this.save();};
    this._updateFields();
  }
  _updateFields(){
    if(!this.state)return;
    const state=this.state;
    this.panel.querySelector('[data-cut-axis]').value=state.axis;
    this.panel.querySelector('[data-cut-keep]').value=state.keep;
    this.panel.querySelector('[data-cut-position]').value=(state.position*1000).toFixed(2);
    for(const input of this.panel.querySelectorAll('[data-bound]'))input.value=(state[input.dataset.bound][AXES.indexOf(input.dataset.boundAxis)]*1000).toFixed(2);
    for(const input of this.panel.querySelectorAll('[data-box-size]')){const i=AXES.indexOf(input.dataset.boxSize);if(input!==document.activeElement)input.value=Number((state.max[i]-state.min[i]).toFixed(8));}
    this.panel.querySelector('[data-box-area-status]').textContent=`Superficie de planta: ${((state.max[0]-state.min[0])*(state.max[2]-state.min[2])).toLocaleString('es-ES',{maximumFractionDigits:6})} m²`;
    this.panel.querySelector('[data-cut-status]').textContent=state.saved?'Corte guardado · se incluye al guardar el proyecto':'Corte editable · guarde la vista para conservar el encuadre';
    this.panel.querySelector('[data-edit-box]').setAttribute('aria-pressed',String(this.editing));
    this.panel.querySelector('[data-view-cut]').setAttribute('aria-pressed',String(!this.editing));
  }
}
