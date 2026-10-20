// Each exercise is checked against the live model or a real interface action.
export const GUIDE_CHAPTERS = [
  'Perfiles', 'Navegación y unión', 'Vistas y secciones', 'Propiedades',
  'Rigidizador', 'Soldadura', 'Base atornillada', 'Biblioteca', 'Aula virtual', 'Render',
];

export const GUIDE_STEPS = [
  { id:'heb', chapter:0, title:'Tu primer pilar', text:'Pulsa HEB. Creas un pilar vertical, con su sección y sus ejes locales.', target:'[data-action="add-heb-col"]', action:'heb', visual:'frame' },
  { id:'column-size', chapter:0, title:'Cotas, sin aproximaciones', text:'Longitud: 1200 mm. En Posición y rotación: Y = 620 mm. La base del pilar queda a +20 mm.', target:'#prop-length', action:'columnSize', visual:'dimension', values:'L 1200 · Y 620 mm' },
  { id:'ipe', chapter:0, title:'Añade la viga IPE', text:'Pulsa IPE. Después colocaremos su extremo contra el ala del pilar.', target:'[data-action="add-ipe"]', action:'ipe', visual:'frame' },
  { id:'zoom', chapter:1, title:'Acerca el detalle', text:'Sitúa el cursor sobre la unión y gira la rueda. El zoom sigue al cursor.', target:'#canvas-container > canvas', action:'zoom', gesture:'zoom', visual:'mouse' },
  { id:'orbit', chapter:1, title:'Mira alrededor', text:'Arrastra con el botón izquierdo sobre un espacio vacío. Giras la cámara; las piezas no se mueven.', target:'#canvas-container > canvas', action:'orbit', gesture:'orbit', visual:'mouse' },
  { id:'pan', chapter:1, title:'Desplaza la vista', text:'Arrastra con el botón derecho. Desplazas el encuadre sin mover el modelo.', target:'#canvas-container > canvas', action:'pan', gesture:'pan', visual:'mouse' },
  { id:'fit', chapter:1, title:'Recupera el encuadre', text:'Pulsa Inicio / Home para ver todas las piezas. F encuadra solo la selección.', target:'#canvas-container > canvas', action:'fit', visual:'frame', values:'Home · todo / F · selección' },
  { id:'join', chapter:1, title:'Une viga y pilar', text:'Selecciona la IPE. Posición: X 0, Y 820, Z −600 mm; giros 0°. Su extremo queda en Z −100 mm, en contacto con el ala.', target:'#btn-apply-transform', action:'join', visual:'dimension', values:'X 0 · Y 820 · Z −600 mm' },
  { id:'move', chapter:1, title:'Mover una pieza ≠ mover la cámara', text:'Con la IPE seleccionada, pulsa G. Arrastra una flecha para mover solo ese eje; las cotas exactas se editan en Propiedades. Esc vuelve a seleccionar.', target:'.sb-tool[data-action="move"]', action:'move', visual:'dimension' },
  { id:'axes-off', chapter:1, title:'Ejes locales de la sección', text:'Azul: x. Naranja: y. Cruzan el centroide de cada sección y giran con la pieza. Pulsa el botón de ejes para ocultarlos.', target:'#inertia-axes-toggle', action:'axesOff', visual:'axes' },
  { id:'axes-on', chapter:1, title:'Inercia: dónde leerla', text:'Vuelve a mostrar los ejes. Ix e Iy miden la distribución del área respecto a cada eje; junto con E determinan la rigidez a flexión. Son ejes locales, no los globales del editor.', target:'#inertia-axes-toggle', action:'axesOn', visual:'axes' },
  { id:'plan', chapter:2, title:'Planta ortogonal', text:'Pulsa Planta: miras desde arriba, sin perspectiva. Aquí se dibuja el contorno del rigidizador.', target:'[data-action="view-top"]', action:'plan', visual:'section' },
  { id:'front', chapter:2, title:'Alzados y lateral', text:'Pulsa Alzado para comprobar alturas. Lateral muestra el encuentro desde el costado. Estas vistas no cortan el modelo.', target:'[data-action="view-front"]', action:'front', visual:'section' },
  { id:'lateral', chapter:2, title:'Comprueba el contacto', text:'Abre Lateral y revisa que el extremo de la viga llegue al ala, sin separación ni penetración.', target:'[data-action="view-right"]', action:'lateral', visual:'section' },
  { id:'cavalier', chapter:2, title:'Montaje en caballera', text:'3D MONTAJE usa proyección caballera a 45°. Conserva las medidas del plano frontal y permite leer la profundidad.', target:'[data-tree-view="view-cavalier"]', action:'cavalier', visual:'frame' },
  { id:'section-x', chapter:2, title:'Primer corte · X', text:'Abre SECCIÓN A-A. Eje X, posición 0 mm. La caja limita el volumen visible; ninguna pieza se destruye.', target:'.tree-view[data-section-id="A"]', action:'sectionX', visual:'section' },
  { id:'section-size', chapter:2, title:'Una caja de tamaño exacto', text:'Pulsa Planta 3 m². Puedes editar ancho X, altura Y y fondo Z en metros; las cotas de los límites están en mm.', target:'[data-box-area="3"]', action:'sectionSize', visual:'section', values:'X × Z = 3 m²' },
  { id:'section-save-x', chapter:2, title:'Guarda tu sección', text:'Pulsa Ver sección 2D y Guarda el corte. La vista conserva plano, caja y encuadre dentro del proyecto.', target:'[data-save-cut]', action:'sectionSaveX', visual:'section' },
  { id:'section-z', chapter:2, title:'Segundo plano de corte · Z', text:'Abre SECCIÓN B-B: eje Z, cota 0 mm. Ver sección 2D y Guardar. Y es vertical en este editor: el corte Y es horizontal; X y Z dan cortes verticales.', target:'.tree-view[data-section-id="B"]', action:'sectionZ', visual:'section' },
  { id:'properties', chapter:3, title:'Lee la ficha de la pieza', text:'Selecciona el pilar: croquis, cotas, acero, serie, longitud, inserción, propiedades resistentes y transformación. Abre Propiedades de sección para ver A, Ix e Iy.', target:'#properties-panel', action:'properties', visual:'axes' },
  { id:'grade', chapter:3, title:'Material y acabado', text:'Cambia la calidad a S355JR. El color se edita en Acabado y color; el modo Básico conserva el color elegido.', target:'#prop-steel-grade', action:'grade', visual:'dimension', values:'S355JR · fy / fu · E' },
  { id:'part-open', chapter:4, title:'Dibuja sobre el pilar', text:'Selecciona el HEB y vuelve a Planta. Abre Pieza libre: dibujas en mm sobre la sección real del pilar.', target:'[data-action="open-custom-part"]', action:'partOpen', visual:'stiffener' },
  { id:'part-outline', chapter:4, title:'Contorno preciso con alivios', text:'Rigidizador de pilar; espesor 12 mm; desfase +295,75 mm. Así alineas su centro con el ala superior de la IPE. Añade los puntos U/V y pulsa Enter. Los chaflanes evitan los acuerdos del HEB.', target:'.part-editor__coords', action:'partOutline', visual:'stiffener', values:'(22,5;−85) (100;−85) (100;85) (22,5;85) (4,5;67) (4,5;−67)' },
  { id:'part-create', chapter:4, title:'Del plano a una pieza 3D', text:'Pulsa Crear pieza 3D. El contorno se extruye 12 mm y queda a la altura del ala superior de la viga.', target:'.part-editor [data-create]', action:'partCreate', visual:'stiffener' },
  { id:'weld-stiffener', chapter:5, title:'Suelda el rigidizador', text:'Pulsa Soldadura. Marca 1 → 2 sobre la junta iluminada entre chapa y alma. El cordón sigue el contacto real; las chispas solo duran durante el soldeo.', target:'[data-action="tool-weld"]', action:'weldStiffener', visual:'weld' },
  { id:'weld-beam', chapter:5, title:'Suelda la viga al pilar', text:'Marca 1 → 2 en el alma. Práctica: L ≥ 2/3 h, siendo h el canto de la IPE. Usa a = 3 mm; CTE § 8.6.2 exige a ≥ 3 mm en cordones en ángulo. Dimensiona la unión por cálculo.', target:'[data-action="tool-weld"]', action:'weldBeam', visual:'weld', values:'2/3 h: ejemplo docente, no regla normativa universal', reference:true },
  { id:'base', chapter:6, title:'Placa base horizontal', text:'Añade Placa base y sitúala en X 0, Y 10, Z 0 mm. Sus 20 mm de espesor apoyan bajo el pilar.', target:'[data-action="add-baseplate"]', action:'base', visual:'bolt' },
  { id:'base-hole', chapter:6, title:'Un taladro real para el tornillo', text:'En Taladros de placa pulsa Añadir taladro. U = 120, V = −120, Ø = 18 mm; aplica. U/V son locales: en esta placa horizontal V apunta hacia −Z global.', target:'#btn-add-plate-hole', action:'baseHole', visual:'bolt', values:'M16 · taladro Ø18 · centro U120 / V−120 mm' },
  { id:'bolt', chapter:6, title:'Coloca un tornillo completo', text:'Pulsa Tornillo completo y después una esquina libre de la placa. Se seleccionan juntos tornillo, tuerca y dos arandelas.', target:'[data-action="add-bolt-set"]', action:'bolt', visual:'bolt' },
  { id:'bolt-length', chapter:6, title:'Cabeza, vástago y longitud', text:'Aislamos el conjunto para ver sus piezas. Elige Tornillo · cabeza y vástago: 45 mm. Después, Posición del conjunto: X 120, Y −22, Z 120 mm; giros 0°. La arandela de cabeza apoyará sobre la placa.', target:'#prop-fastener-component', action:'boltLength', visual:'bolt', values:'L 45 · conjunto (120, −22, 120) mm' },
  { id:'nut', chapter:6, title:'Edita solo la tuerca', text:'En Componentes del conjunto elige Tuerca. Posición axial local Y = 11,5 mm; giro 30°. Confirma el campo o pulsa Aplicar componente. Puedes editar también altura y distancia a cabeza.', target:'#prop-fastener-component', action:'nut', visual:'bolt', values:'Tuerca · Y local 11,5 mm · giro 30°' },
  { id:'washer', chapter:6, title:'Edita una arandela', text:'Elige Arandela bajo tuerca: espesor 4 mm, diámetro exterior 32 mm, Y local 20 mm. Queda entre placa y tuerca; la otra arandela conserva sus cotas.', target:'#prop-component-thickness', action:'washer', visual:'bolt', values:'e 4 mm · Ø 32 mm · Y local 20 mm' },
  { id:'remove-part', chapter:6, title:'Elimina un componente', text:'Con esa arandela seleccionada pulsa Eliminar pieza. Desaparece solo esa pieza del conjunto.', target:'#btn-remove-fastener-part', action:'removePart', visual:'bolt' },
  { id:'restore-part', chapter:6, title:'Repón la arandela', text:'Pulsa Reponer pieza. Recuperas la arandela con sus cotas. Ctrl+Z / Ctrl+Y también deshacen y rehacen cambios.', target:'#btn-restore-fastener-part', action:'restorePart', visual:'bolt' },
  { id:'head-washer', chapter:6, title:'La segunda arandela es independiente', text:'Elige Arandela bajo cabeza. Cambia su diámetro exterior a 34 mm y conserva Distancia a cabeza = 0 mm: queda apoyada bajo la cabeza.', target:'#prop-fastener-component', action:'headWasher', visual:'bolt', values:'Arandela de cabeza · Ø 34 · distancia 0 mm' },
  { id:'clear', chapter:7, title:'Limpia la práctica', text:'Pulsa la papelera inferior. Borra las piezas del ejercicio; tu proyecto original sigue protegido y vuelve al cerrar el tutorial.', target:'#clear-editor', action:'clear', visual:'frame' },
  { id:'library', chapter:7, title:'Nudos ya construidos', text:'Abre Biblioteca de nudos, en Familias / Grupos. Explora la clasificación y pulsa Insertar: el detalle llega montado, con piezas independientes.', target:'[data-construction-library]', action:'library', visual:'frame' },
  { id:'library-piece', chapter:7, title:'Una pieza o todo el nudo', text:'Clic: una pieza. Ctrl+clic: todas las piezas del nudo. Con G desplazas el conjunto; Ctrl+D duplica y Ctrl+C / V copia y pega.', target:'#canvas-container > canvas', action:'librarySelect', visual:'mouse', gesture:'select', values:'Ctrl + clic → conjunto montado' },
  ...[
    ['theory','Teoría','Recorre los conceptos y los ejemplos constructivos. Las referencias enlazan con la documentación del aula.'],
    ['tables','Prontuario','Consulta las tablas de perfiles, tornillos y cotas. Pulsa una hoja escaneada para ampliarla.'],
    ['practice','Práctica guiada','Sigue el enunciado, las referencias de nudos y la lista de comprobación de la entrega.'],
    ['notes','Apuntes','Abre el material de estudio y los documentos de apoyo.'],
    ['gallery','Galería','Explora las fotografías reales. Pulsa una para estudiar su unión y ampliarla.'],
    ['quiz','Cuestionario','Selecciona una respuesta para recibir corrección y explicación. El aula conserva su propio progreso.'],
  ].map(([id,title,text])=>({id:`aula-${id}`,chapter:8,title:`Aula · ${title}`,text,target:`.tut-tab[data-tab="tut-${id}"]`,action:`aula:${id}`,visual:'aula'})),
  { id:'aula-photo', chapter:8, title:'Lee el detalle ampliado', text:'Vuelve a Galería y pulsa una fotografía. Puedes estudiar el detalle a mayor tamaño y cerrar la imagen con × o Esc.', target:'#tut-gallery-grid [data-gallery-image]', action:'aulaPhoto', visual:'aula' },
  { id:'aula-answer', chapter:8, title:'Comprueba lo aprendido', text:'En Cuestionario elige una respuesta. Aparece la corrección y su explicación; Siguiente pasa a la siguiente pregunta.', target:'#q-options', action:'aulaAnswer', visual:'aula' },
  { id:'render-style', chapter:9, title:'Prepara la imagen', text:'Cierra el aula, elige Realismo y encuadra con Home. Gira la cámara hasta leer bien el nudo; los ejes se pueden ocultar.', target:'[data-action="mode-pbr"]', action:'renderStyle', visual:'render' },
  { id:'render-open', chapter:9, title:'Captura tu vista', text:'Pulsa Render. La imagen usa la cámara actual. Capturar toma actualiza la imagen si cambias el encuadre.', target:'[data-action="open-render-studio"]', action:'renderOpen', visual:'render' },
  { id:'render-export', chapter:9, title:'Exporta el PNG', text:'Pulsa Exportar imagen para descargar la toma. Al terminar, cerrar el tutorial devuelve tu proyecto y su historial.', target:'[data-render-export]', action:'renderExport', visual:'render' },
];

export function stepProgress(completed, steps = GUIDE_STEPS) {
  return Math.round(100 * steps.filter(step => completed.has(step.id)).length / steps.length);
}

export const PRACTICE_OUTLINE = Object.freeze([[22.5,-85],[100,-85],[100,85],[22.5,85],[4.5,67],[4.5,-67]].map(point=>Object.freeze(point)));

// A closed outline may start at any corner and may be drawn in either direction.
export function matchesPracticeOutline(points, tolerance=.011) {
  if(!Array.isArray(points)||points.length!==PRACTICE_OUTLINE.length)return false;
  return [1,-1].some(direction=>PRACTICE_OUTLINE.some((_,offset)=>points.every((point,i)=>{
    const expected=PRACTICE_OUTLINE[(offset+direction*i+PRACTICE_OUTLINE.length)%PRACTICE_OUTLINE.length];
    return Math.hypot(Number(point.x??point[0])-expected[0],Number(point.y??point[1])-expected[1])<=tolerance;
  })));
}

export function guideMouse(gesture = 'zoom') {
  return `<svg class="guide-mouse guide-mouse--${gesture}" viewBox="0 0 260 112" fill="none" aria-hidden="true">
    <path class="guide-mouse-trail" d="M30 66h50m-10-9 10 9-10 9M186 66h44m-9-9 9 9-9 9"/>
    <g class="guide-mouse-body"><path d="M94 45c0-24 16-37 36-37s36 13 36 37v28c0 24-16 33-36 33s-36-9-36-33Z" fill="var(--guide-surface)" stroke="currentColor" stroke-width="1.7"/>
      <path class="guide-mouse-left" d="M129 10c-20 0-33 13-33 35v8h33Z"/>
      <path class="guide-mouse-right" d="M132 10c20 0 32 13 32 35v8h-32Z"/>
      <path d="M130 12v41m-34 0h68" stroke="currentColor" opacity=".3"/>
      <rect class="guide-mouse-wheel" x="124" y="23" width="12" height="27" rx="6" stroke="currentColor" stroke-width="1.5"/>
      <path class="guide-wheel-ticks" d="M127 29h6m-6 5h6m-6 5h6m-6 5h6" stroke="currentColor" stroke-width="1.5"/>
      <circle class="guide-mouse-pulse" cx="130" cy="36" r="19" stroke="currentColor"/>
    </g><path class="guide-wheel-arrows" d="m121 15 9-8 9 8m-18 42 9 8 9-8" stroke="currentColor" stroke-width="1.8"/>
  </svg>`;
}

export function guideDiagram(kind) {
  const frame='<path d="m98 14 25-5 21 8-25 5ZM98 14v68l21 9V22m25-5v69l-25 5M119 46l78-17 17 8-78 19v12l78-19v13l-78 20-17-8"/>';
  const diagrams={
    frame, dimension:frame+'<path class="guide-dim" d="M78 17v74m-5-69 5-5 5 5m-10 64 5 5 5-5m52-6 80-20"/>',
    axes:'<path d="M99 17h62v10h-25v56h25v10H99V83h25V27H99Z"/><path class="guide-axis-x" d="M78 55h106m-7-5 7 5-7 5"/><path class="guide-axis-y" d="M130 106V5m-5 7 5-7 5 7"/><circle cx="130" cy="55" r="3" fill="currentColor"/><text x="188" y="59" class="guide-axis-x">x</text><text x="139" y="13" class="guide-axis-y">y</text>',
    section:frame+'<path class="guide-cut-plane" d="m75 30 88-20 18 72-88 20Z"/><path class="guide-dim" d="m65 32 21-5m85 60 21-5"/>',
    stiffener:'<path d="M72 12h116v10H72Zm0 79h116v10H72Zm53-69h10v69h-10Z"/><path class="guide-stiffener-fill" d="M146 22h42v69h-42l-11-11V33Z"/><circle cx="146" cy="22" r="3"/><circle cx="188" cy="22" r="3"/><circle cx="188" cy="91" r="3"/><circle cx="146" cy="91" r="3"/>',
    weld:frame+'<path class="guide-weld-line" d="M145 41v29"/><path class="guide-sparks" d="m146 49 14-14m-13 15 21 1m-20 1 12 14m-13-17-4-19m3 20-16-8"/>',
    bolt:'<path d="m112 10 18-7 18 7v12l-18 7-18-7Zm18 19v62m-9-58 18-6m-18 16 18-6m-18 16 18-6m-18 16 18-6m-18 16 18-6m-18 16 18-6"/><ellipse class="guide-bolt-washer" cx="130" cy="38" rx="24" ry="7"/><path class="guide-bolt-nut" d="m111 71 19-7 19 7v13l-19 7-19-7Zm0 0 19 8 19-8m-19 8v12"/><ellipse class="guide-bolt-washer" cx="130" cy="61" rx="24" ry="7"/>',
    aula:'<path d="M54 31h68l8 9 8-9h68v60h-68l-8 9-8-9H54Zm76 9v60M65 43h44m-44 12h44m-44 12h30m52-24h44m-44 12h44m-44 12h30"/><path class="guide-dim" d="m166 12 10 10 19-20"/>',
    render:'<rect x="57" y="18" width="146" height="79" rx="5"/><path d="M67 30h20m-20 0v14m126-14h-20m20 0v14M67 85h20m-20 0V71m126 14h-20m20 0V71"/>'+frame,
  };
  return `<svg class="guide-diagram guide-diagram--${kind}" viewBox="0 0 260 112" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${diagrams[kind]||frame}</svg>`;
}
