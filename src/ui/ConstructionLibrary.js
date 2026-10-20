import './construction-library.css';
import {CONSTRUCTION_DETAILS,DETAIL_CATEGORIES,NORMATIVE_LINKS} from '../core/ConstructionCatalog.js';

const BASE=import.meta.env.BASE_URL||'/';
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export class ConstructionLibrary {
  constructor({onInsert}={}){this.onInsert=onInsert;this.cache=new Map();this.category='all';this.query='';this.inventory=[];}
  async show(){
    if(!this.dialog){
      this.dialog=document.createElement('dialog');this.dialog.className='construction-library';
      this.dialog.setAttribute('aria-label','Biblioteca de nudos constructivos');
      this.dialog.innerHTML=`<header class="construction-library-header"><div class="construction-library-mark"><i class="fa-solid fa-shapes"></i></div><div><h2>Nudos constructivos</h2><p>Familias / Grupos · Modelos originales · Piezas independientes</p></div><button type="button" class="construction-library-close" aria-label="Cerrar biblioteca">×</button></header>
      <div class="construction-library-body"><aside class="construction-library-nav"><div class="construction-library-eyebrow">TIPOLOGÍA CONSTRUCTIVA</div><nav aria-label="Tipos de nudos"></nav><div class="construction-library-standards"><b>REFERENCIAS</b><a href="${NORMATIVE_LINKS.joints}" target="_blank" rel="noopener">Código Estructural · Anejo 26 ↗</a><a href="${NORMATIVE_LINKS.cte}" target="_blank" rel="noopener">CTE DB-SE-A · Uniones ↗</a><p>Tipología identificada en el modelo. La rigidez y la resistencia se clasifican según cálculo.</p></div></aside>
      <main class="construction-library-main"><div class="construction-library-toolbar"><label><i class="fa-solid fa-magnifying-glass"></i><input type="search" placeholder="Buscar nudo, apoyo, empalme…" aria-label="Buscar nudos"></label><span class="construction-library-count"></span></div><div class="construction-library-grid"></div><div class="construction-library-message" role="status" aria-live="polite"></div></main></div>
      <footer class="construction-library-footer"><span><b>Clic</b> pieza &nbsp;·&nbsp; <b>Ctrl+clic</b> nudo &nbsp;·&nbsp; <b>Shift+clic</b> añadir pieza</span><span><b>G</b> mover &nbsp;·&nbsp; <b>Ctrl+D</b> duplicar &nbsp;·&nbsp; <b>Ctrl+C / V</b> copiar / pegar</span></footer>`;
      document.body.appendChild(this.dialog);
      this.dialog.querySelector('.construction-library-close').addEventListener('click',()=>this.dialog.close());
      this.dialog.addEventListener('click',event=>{if(event.target===this.dialog){const r=this.dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)this.dialog.close();}});
      this.dialog.querySelector('input').addEventListener('input',event=>{this.query=event.target.value;this.render();});
    }
    this.render();this.dialog.showModal();
    if(!this.inventory.length){try{const response=await fetch(`${BASE}construction-details/inventory.json`);if(!response.ok)throw new Error('No se ha podido cargar la biblioteca.');this.inventory=await response.json();this.render();}catch(error){this.message(error.message);}}
  }
  message(text){this.dialog.querySelector('.construction-library-message').textContent=text;}
  render(){
    const categories=[{id:'all',label:'Todos los nudos',icon:'shapes'},...DETAIL_CATEGORIES];
    const nav=this.dialog.querySelector('nav');
    nav.innerHTML=categories.map(category=>`<button type="button" data-detail-category="${category.id}" aria-pressed="${category.id===this.category}"><i class="fa-solid fa-${category.icon}"></i><span>${esc(category.label)}</span><small>${CONSTRUCTION_DETAILS.filter(detail=>category.id==='all'||detail.category===category.id).length}</small></button>`).join('');
    nav.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>{this.category=button.dataset.detailCategory;this.render();}));
    const query=this.query.trim().toLocaleLowerCase('es');
    const details=CONSTRUCTION_DETAILS.filter(detail=>(this.category==='all'||detail.category===this.category)&&`${detail.code} ${detail.title} ${detail.description} ${detail.reference}`.toLocaleLowerCase('es').includes(query));
    this.dialog.querySelector('.construction-library-count').textContent=`${details.length} detalles`;
    const grid=this.dialog.querySelector('.construction-library-grid');
    grid.innerHTML=details.length?details.map(detail=>{
      const item=this.inventory.find(entry=>entry.id===detail.id), category=DETAIL_CATEGORIES.find(c=>c.id===detail.category);
      return `<article class="construction-detail-card"><button type="button" class="construction-detail-preview" data-preview-detail="${detail.id}" aria-label="Ver detalle ${esc(detail.code)}"><img src="${BASE}${detail.thumbnail}" alt="${esc(detail.title)}" loading="lazy"><span>${esc(detail.code)}</span></button><div class="construction-detail-info"><div class="construction-detail-category">${esc(category.label)}</div><h3>${esc(detail.title)}</h3><p>${esc(detail.description)}</p><div class="construction-detail-meta"><span>${item?`${item.parts} piezas`:'Modelo original'}</span><button type="button" data-insert-detail="${detail.id}" aria-label="Insertar ${esc(detail.code)}">Insertar <i class="fa-solid fa-plus"></i></button></div></div></article>`;
    }).join(''):'<div class="construction-library-empty">No hay nudos que coincidan con esta búsqueda.</div>';
    grid.querySelectorAll('[data-insert-detail]').forEach(button=>button.addEventListener('click',()=>this.insert(button.dataset.insertDetail,button)));
    grid.querySelectorAll('[data-preview-detail]').forEach(button=>button.addEventListener('click',()=>this.preview(button.dataset.previewDetail)));
  }
  async getModel(detail){
    if(!this.cache.has(detail.id)){
      const response=await fetch(`${BASE}${detail.model}`);
      if(!response.ok)throw new Error(`No se ha podido cargar ${detail.code}.`);
      const data=await response.json();
      if(!Array.isArray(data.parts)||!data.parts.length)throw new Error('El detalle no contiene piezas.');
      this.cache.set(detail.id,data);
    }
    return this.cache.get(detail.id);
  }
  async insert(id,button){
    const detail=CONSTRUCTION_DETAILS.find(item=>item.id===id);if(!detail)return;
    const revision=this._insertionRevision||0;
    button.disabled=true;this.message(`Cargando ${detail.code}…`);
    try{const data=await this.getModel(detail);if(revision!==(this._insertionRevision||0))return;await this.onInsert?.(detail,data);this.dialog.close();this.message('');}
    catch(error){this.message(error.message);}finally{button.disabled=false;}
  }
  cancelPending(){this._insertionRevision=(this._insertionRevision||0)+1;}
  preview(id){
    const detail=CONSTRUCTION_DETAILS.find(item=>item.id===id), item=this.inventory.find(entry=>entry.id===id);
    const preview=document.createElement('dialog');preview.className='construction-detail-sheet';
    preview.setAttribute('aria-label',detail.title);
    preview.innerHTML=`<header><div><small>${esc(detail.code)}</small><h2>${esc(detail.title)}</h2></div><button type="button" aria-label="Cerrar detalle">×</button></header><img src="${BASE}${detail.thumbnail}" alt="${esc(detail.title)}"><div class="construction-detail-sheet-data"><p>${esc(detail.description)}</p><dl><div><dt>Componentes</dt><dd>${item?.parts||'—'} piezas seleccionables</dd></div><div><dt>Dimensiones del conjunto</dt><dd>${item?.size.map(value=>Math.round(value*1000).toLocaleString('es-ES')).join(' × ')||'—'} mm</dd></div><div><dt>Referencia</dt><dd>${esc(detail.reference)}</dd></div><div><dt>Comportamiento</dt><dd>${esc(detail.rigidity)}</dd></div></dl><a href="${BASE}${detail.source}" download>Descargar modelo 3DS original ↗</a><button type="button" class="construction-detail-insert" aria-label="Insertar detalle ${esc(detail.code)}">Insertar conjunto montado</button></div>`;
    document.body.appendChild(preview);preview.showModal();
    preview.addEventListener('close',()=>preview.remove());
    preview.querySelector('header button').addEventListener('click',()=>preview.close());
    const insert=preview.querySelector('.construction-detail-insert');insert.addEventListener('click',async()=>{await this.insert(id,insert);if(!this.dialog.open)preview.close();});
  }
}
