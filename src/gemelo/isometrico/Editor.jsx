import {useRef,useState} from 'react'
import {ArrowLeft,Undo2,Redo2,Check,Plus,Minus,Grid2x2,Box,RotateCw,PanelTop,Columns2,DoorOpen,Footprints,SquareDashed,Eye,EyeOff,Move,ChevronRight,Copy,Trash2} from 'lucide-react'
import Plano, {MiniMueble} from './Plano'
import {area,room,keyOf,dims,fits,models,vacant,levels,cellsIn} from './modelo'
import {coordenadas,diferenciasEstructura,tieneContenido} from './estructura'
const tools=[
  ['floor','Piso',Grid2x2],['cut','Recortar',SquareDashed],['wall','Muro',PanelTop],
  ['post','Columna',Columns2],['entry','Entrada',DoorOpen],['aisle','Pasillo',Footprints]
]
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
function Step({label,v,min=1,max=8,on,unit=1,suffix=''}) {
  return <div className="adjust"><span>{label}</span><button aria-label={'Reducir '+label} disabled={v<=min} onClick={()=>on(v-1)}><Minus size={14}/></button><b>{+(v*unit).toFixed(2)}{suffix}</b><button aria-label={'Aumentar '+label} disabled={v>=max} onClick={()=>on(v+1)}><Plus size={14}/></button></div>
}
function relocate({items,s}){
  for(const a of items)if(!a.off&&!fits(a,s,items))a.off=true
}
function posiciones(caras, niveles, ranuras) {
  const celdas = [];
  for (let face = 1; face <= caras; face++) {
    for (let level = 0; level < niveles; level++) {
      for (let slot = 1; slot <= ranuras; slot++) celdas.push({ face, level, slot });
    }
  }
  return celdas;
}
const celdasVacias = (id, celdas) => celdas.map(({ face, level, slot }) => ({
  uid: [id, face, level, slot].join("-"), face, level, slot,
}));
export default function Editor({plano,store,save,exit,onDirty,fullscreen,muebleInicial,onEstructura}){
  const [history,stack]=useState([plano])
  const [inicial]=useState(plano)
  const [index,at]=useState(0)
  const [id,pick]=useState(muebleInicial ?? null),[page,tab]=useState(muebleInicial ? 'muebles' : 'surface')
  const [top,view]=useState(false),[hide,toggle]=useState(false)
  const [tool,pen]=useState('cut')
  const [notice,warn]=useState(''),[ghost,preview]=useState(null)
  const gesture=useRef(null)
  const consecutivo = useRef(0);
  const [catalogo, verCatalogo] = useState(false);
  const [caraActiva, elegirCara] = useState(1);
  const current=history[index]
  const {s,items}=ghost||current
  const m=items.find(a=>a.id===id)
  const cara = Math.min(caraActiva, m?.caras ?? 1);
  const nivelesCara = m && levels(m, cara);
  const retirados = inicial.items.filter(item => !current.items.some(i => i.dbId === item.dbId));
  const paint=page==='surface'
  const loose=items.filter(a=>a.off)
  function commit(next){
    const h=[...history.slice(0,index+1),next].slice(-65)
    onDirty(true);stack(h);at(h.length-1);warn('');preview(null)
  }
  function rewind(n){onDirty(history[n]!==inicial);at(n);warn('');preview(null)}
  function change(fn) {
    const next={s:structuredClone(current.s),items:current.items.map(item=>({...item}))}
    fn(next)
    relocate(next)
    commit(next)
  }
  function choose(a){
    pick(a?.id||null);tab('muebles');warn('');verCatalogo(false);elegirCara(1)}
  function agregarBorrador(tipo, original) {
    const id = "N" + (++consecutivo.current);
    const [nombre, w, d, h] = models[tipo];
    const estructura = original ? null : { caras: store && tipo === "gondola" ? 2 : 1, niveles: 4, ranuras: 4 };
    const cells = celdasVacias(id, original?.cells ?? posiciones(estructura.caras, estructura.niveles, estructura.ranuras));
    const nuevo = {
      id, type: tipo, w: original?.w ?? w, d: original?.d ?? d, h: original?.h ?? h,
      name: original ? (original.name.slice(0, 92) + " · copia") : nombre,
      turn: original?.turn ?? false, x: 0, y: 0, cells, estructura,
      origen: original?.dbId ?? original?.origen ?? null,
      nota1: original?.nota1 ?? null, nota2: original?.nota2 ?? null,
    };
    Object.assign(nuevo, vacant(nuevo, s, items));
    commit({ s, items: [...items, nuevo] });
    choose(nuevo);
  }
  function cambiarEstructura(cambios) {
    const estructura = { ...m.estructura, ...cambios };
    const { caras, niveles, ranuras } = estructura;
    patch({ estructura, cells: celdasVacias(m.id, posiciones(caras, niveles, ranuras)),
      ...(store && caras === 1 ? { nota2: null, orientacionesEditadas: { ...m.orientacionesEditadas, nota2: null } } : {}) });
  }
  function editarCaras(caras) {
    if (m.cells.some(tieneContenido)) {
      warn("Vacía y desbloquea todas las ranuras antes de cambiar las caras.");
      return;
    }
    const cells = caras === 1 ? m.cells.filter(c => c.face === 1)
      : [...m.cells, ...celdasVacias(m.id, m.cells.map(c => ({ ...c, face: 2 })))];
    patch({ caras, cells, nota2: caras === 1 ? null : m.nota2 });
  }
  function ajustarNivel(cantidad) {
    const [superior] = nivelesCara;
    const fila = cellsIn(m, cara, superior);
    if (cantidad < nivelesCara.length) {
      if (fila.some(tieneContenido)) { warn("Vacía y desbloquea el nivel superior antes de quitarlo."); return; }
      patch({ cells: m.cells.filter(c => !fila.includes(c)) });
    } else if (superior == null || superior < 9) {
      const nuevaFila = Array.from({ length: Math.max(1, fila.length) },
        (_, i) => ({ face: cara, level: (superior ?? -1) + 1, slot: i + 1 }));
      patch({ cells: [...m.cells, ...celdasVacias(m.id, nuevaFila)] });
    }
  }
  function ajustarRanura(nivel, cantidad) {
    const fila = cellsIn(m, cara, nivel);
    const ultima = fila.reduce((mayor, c) => c.slot > (mayor?.slot ?? 0) ? c : mayor, null);
    if (!ultima) return;
    if (cantidad < fila.length) {
      if (tieneContenido(ultima)) { warn("Vacía y desbloquea la última ranura antes de quitarla."); return; }
      patch({ cells: m.cells.filter(c => c !== ultima) });
    } else if (ultima.slot < 8) {
      patch({ cells: [...m.cells, ...celdasVacias(m.id, [{ face: cara, level: nivel, slot: ultima.slot + 1 }])] });
    }
  }
  function patch(changes){
    const a={...m,...changes}
    if(!a.off&&!fits(a,s,items)){warn('No cabe ahí. Deja el pasillo libre y evita otros muebles.');return}
    commit({s,items:items.map(b=>b.id===id?a:b)})
  }
  function size(key,v){
    change(next=>{
      next.s[key]=v
      for(const k of Object.keys(next.s.tiles)){
        const [x,y]=k.split(',').map(Number)
        if(x>=next.s.w||y>=next.s.d)delete next.s.tiles[k]
      }
    })
  }
  function motion(pt){
    const a=gesture.current
    if(!a)return
    const [dx,dy]=pt.map((v,i)=>Math.round(v-a.start[i]))
    if(a.end&&a.end[0]===Math.floor(pt[0])&&a.end[1]===Math.floor(pt[1])&&paint)return
    a.end=pt.map(Math.floor)
    const next={s:paint?structuredClone(current.s):current.s,items:current.items.map(item=>({...item}))}
    if(paint){
      const [x0,y0]=a.start.map(Math.floor),[x1,y1]=pt.map(Math.floor)
      for(let x=Math.max(0,Math.min(x0,x1));x<=Math.min(s.w-1,Math.max(x0,x1));x++)
        for(let y=Math.max(0,Math.min(y0,y1));y<=Math.min(s.d-1,Math.max(y0,y1));y++){
          if(tool==='floor')delete next.s.tiles[keyOf(x,y)]
          else next.s.tiles[keyOf(x,y)]=tool
        }
    }else{
      const b=next.items.find(v=>v.id===a.id)
      if(!b)return
      if(a.handle){
        b.w=clamp(b.w+(b.turn?dy:dx),2,14)
        b.d=clamp(b.d+(b.turn?dx:dy),1,8)
      }else if(b.off){
        b.x=Math.floor(pt[0]);b.y=Math.floor(pt[1]);b.off=false
      }else{
        b.x+=dx;b.y+=dy
      }
      if(!fits(b,next.s,next.items)){
        a.next=null;preview(null);warn('Posición ocupada o fuera del piso.');return
      }
    }
    a.next=next;preview(next);warn('')
  }
  const edit={
    paint,place:m?.off,
    start(pt,key,handle){
      warn('')
      if(!paint&&key)choose(items.find(a=>a.id===key))
      gesture.current={start:pt,id:key||id,handle}
      if(paint||!key)motion(pt)
    },motion,
    finish(){
      const next=gesture.current?.next
      gesture.current=null;preview(null)
      if(!next)return
      if(!area(next.s)){warn('Deja al menos una celda de piso.');return}
      relocate(next);commit(next)
    },
    cancel(){gesture.current=null;preview(null)}
  }
  function done(){
    if(!area(s)){warn('Hace falta una superficie.');return}
    const originales = new Map(inicial.items.map(i => [i.dbId, i]));
    for (const copia of current.items.filter(i => i.origen)) {
      const original = current.items.find(i => i.dbId === copia.origen) ?? originales.get(copia.origen);
      if (original && JSON.stringify(coordenadas(copia)) !== JSON.stringify(coordenadas(original))) {
        warn("Cambiaste los niveles o ranuras del original después de duplicarlo. Quita esa copia del borrador y vuelve a duplicar el mueble.");
        return;
      }
    }
    if (retirados.length && !window.confirm(
      "Al guardar se eliminarán del gemelo estos muebles vacíos y sus ranuras: " + retirados.map(i => i.id).join(", ") + ".",
    )) return;
    save({ ...current, bajas: retirados.map(i => i.dbId),
      ajustes: diferenciasEstructura(inicial.items, current.items) })
  }
  const tips=paint?'Arrastra sobre la cuadrícula para pintar un rectángulo. Usa Piso para restaurar.':m?.off?'Toca el piso para colocar el mueble.':'Arrastra un mueble para moverlo. En planta, estira su esquina azul.'
  return <div className="studio">
    <header><div className="bar row">
      <button className="icon" aria-label="Salir de edición" onClick={exit}><ArrowLeft/></button>
      <h2>Editar plano</h2>{fullscreen}
      <div className="spacer"/>
      <button className="icon" disabled={index===0} aria-label="Deshacer" title="Deshacer" onClick={()=>rewind(index-1)}><Undo2/></button>
      <button className="icon" disabled={index>=history.length-1} aria-label="Rehacer" title="Rehacer" onClick={()=>rewind(index+1)}><Redo2/></button>
      <button className="btn primary" onClick={done}><Check/>Guardar plano</button>
    </div></header>
    <main className="board">
      <section className="panel canvas">
        <div className="row toolbar">
          <div className="segments row">{[Box,Grid2x2].map((Icon,i)=><button key={i} className={top===!!i?'on':''} onClick={()=>view(!!i)}><Icon/>{i?'Planta':'Isométrico'}</button>)}</div>
          <div className="spacer"/>
          <small>{s.w/2} × {s.d/2} m</small><b>{area(s)/4} m²</b>
          {paint&&<button className="icon" title="Mostrar u ocultar muebles" aria-label="Mostrar u ocultar muebles" onClick={()=>toggle(!hide)}>{hide?<EyeOff/>:<Eye/>}</button>}
        </div>
        <Plano key={page} s={s} items={items} hover={!paint?id:null} go={choose} store={store} top={top} edit={edit} hide={paint&&hide}/>
        <footer className="row"><span><Move/>{tips}</span></footer>
      </section>
      <section className="panel inspector">
        <div className="tabs row">
          <button className={paint?'active':''} onClick={()=>{tab('surface');warn('')}}>1 · Superficie</button>
          <button className={!paint?'active':''} onClick={()=>choose(null)}>2 · Muebles ({items.length})</button>
        </div>
        <div className="inner">
        {notice&&<p role="alert" className="warning">{notice}</p>}
        {!!retirados.length && <p className="warning">Pendientes de eliminar al guardar · {retirados.map(i => i.id).join(", ")}</p>}
        {!!loose.length&&<div className="tray">Sin colocar {loose.map(a=><button key={a.id} onClick={()=>choose(a)}>{a.id}</button>)}</div>}
        {paint?<><h3>Dimensiones</h3>
          <Step label="Ancho" v={s.w} min={5} max={60} unit={.5} suffix=" m" on={v=>size('w',v)}/>
          <Step label="Fondo" v={s.d} min={5} max={60} unit={.5} suffix=" m" on={v=>size('d',v)}/>
          <h3>Forma inicial</h3>
          <div className="presets">{['rect','L','U'].map((shape,i)=><button key={shape} onClick={()=>change(d=>{d.s=room(s.w,s.d,shape)})}>
            <svg viewBox="0 0 50 34"><path d={['M1 1H49V33H1Z','M1 1H49V18H30V33H1Z','M1 1H49V33H34V16H16V33H1Z'][i]} fill="#dae7ff" stroke="#4f85e7" strokeWidth="1.5" strokeLinejoin="round"/></svg>
            {i?'En '+shape:'Rectángulo'}</button>)}</div>
          <small>Al elegir una forma se sustituyen los trazos del piso. Puedes deshacer el cambio.</small>
          <h3>Dibujar · 50 cm por celda</h3>
          <div className="paint">{tools.map(([key,name,Icon])=><button key={key} aria-pressed={key===tool} onClick={()=>pen(key)}><Icon/>{name}</button>)}</div>
          <small>Los muebles afectados pasan a «Sin colocar» con sus productos y ranuras.</small>
          <button className="btn primary" onClick={()=>choose(null)}>Continuar con muebles<ChevronRight/></button>
        </>:!m?<><h3>En esta zona</h3>
          <button className="btn primary" aria-expanded={catalogo} onClick={() => verCatalogo(!catalogo)}><Plus/>Nuevo mueble</button>
          {catalogo && <div className="presets" aria-label="Catálogo del plano">
            {Object.entries(models).map(([tipo,[nombre]]) => <button key={tipo} onClick={() => agregarBorrador(tipo)}>
              <span className="iso-mini"><MiniMueble tipo={tipo}/></span>{nombre}
            </button>)}
          </div>}
          {onEstructura && <button className="btn" onClick={() => onEstructura()}>Administrar muebles</button>}
          {items.map(a=><button className="row entry" key={a.id} aria-label={"Seleccionar mueble " + a.id} onClick={()=>choose(a)}><b className="code">{a.id}</b>{a.name}<span className="spacer"/><ChevronRight size={15}/></button>)}
        </>:<>
          <div className="row between"><button className="link" onClick={()=>choose(null)}><ArrowLeft/>Muebles</button><b>Mueble {id}</b></div>
          {m.dbId != null ? <>
            <label>Nombre<input value={m.nombreBorrador ?? ""} placeholder={m.name} maxLength={100}
              onChange={e => patch({ nombreBorrador: e.target.value, name: e.target.value || "Mueble " + m.id })}/></label>
            {m.cells.length > 0 && <button className="btn" onClick={() => agregarBorrador(m.type, m)}><Copy/>Duplicar vacío</button>}
            <button className="btn" disabled={m.cells.some(c => c.p || c.bloqueada)}
              onClick={() => { commit({ s, items: items.filter(i => i.id !== m.id) }); choose(null); }}>
              <Trash2/>Eliminar mueble vacío
            </button>
            {m.cells.some(c => c.p || c.bloqueada) && <small>Para eliminarlo, primero vacía y desbloquea sus ranuras.</small>}
            <h3>Estructura</h3>
            {store && <>
              <Step label="Caras" v={m.caras} max={2} on={editarCaras}/>
              {m.caras === 2 && <div className="segments row">{[1, 2].map(n =>
                <button className={n === cara ? "on" : ""} key={n} aria-pressed={n === cara}
                  onClick={() => elegirCara(n)}>Cara {n}</button>)}</div>}
              <label>Orientación de la cara {cara}<input maxLength={100} value={m["nota" + cara] ?? ""}
                placeholder={cara === 1 ? "Hacia la entrada" : "Hacia la pared"}
                onChange={e => patch({ ["nota" + cara]: e.target.value })}/></label>
            </>}
            <Step label="Niveles" v={nivelesCara.length} max={nivelesCara[0] === 9 ? nivelesCara.length : 10}
              on={ajustarNivel}/>
            {nivelesCara.map(nivel => {
              const fila = cellsIn(m, cara, nivel);
              const max = fila.some(c => c.slot === 8) ? fila.length : 8;
              return <Step key={nivel} label={nivel ? "Nivel " + nivel : "Piso"}
                v={fila.length} max={max} on={cantidad => ajustarRanura(nivel, cantidad)}/>;
            })}
            <small>Las ranuras que conservas mantienen sus productos y su código. Cambiar las caras de Tienda cambia los códigos.</small>
          </> : <>
            <label>Nombre<input value={m.name} maxLength={100} onChange={e => patch({ name: e.target.value })}/></label>
            <small>{m.origen ? "Copia sin productos ni bloqueos. Conserva las ranuras y caras del original." : "Mueble nuevo. Se crea al guardar el plano."}</small>
            {m.estructura && <>
              {store && <Step label="Caras" v={m.estructura.caras} max={2} on={caras => cambiarEstructura({ caras })}/>}
              <Step label="Niveles por cara" v={m.estructura.niveles} max={10} on={niveles => cambiarEstructura({ niveles })}/>
              <Step label="Ranuras por nivel" v={m.estructura.ranuras} on={ranuras => cambiarEstructura({ ranuras })}/>
            </>}
            {store && (m.cells.some(c => c.face === 2) ? [1, 2] : [1]).map(n => {
              const campo = "nota" + n;
              return <label key={n}>Orientación de la cara {n}
                <input maxLength={100} value={m[campo] ?? ""} placeholder={n === 1 ? "Hacia la entrada" : "Hacia la pared"}
                  onChange={e => patch({ [campo]: e.target.value,
                    orientacionesEditadas: { ...m.orientacionesEditadas, [campo]: e.target.value } })}/>
              </label>;
            })}
            <button className="btn" onClick={() => { commit({ s, items: items.filter(i => i.id !== m.id) }); choose(null); }}>
              <Trash2/>Quitar del borrador
            </button>
          </>}
          <label>Modelo<select value={m.type} onChange={e=>patch({type:e.target.value})}>{Object.entries(models).map(([k,[name]])=><option key={k} value={k}>{name}</option>)}</select></label>
          <button className="btn" onClick={()=>patch({turn:!m.turn})}><RotateCw/>Girar 90°</button>
          <Step label="Largo" min={2} max={14} v={m.w} unit={.5} suffix=" m" on={w=>patch({w})}/>
          <Step label="Profundidad" v={m.d} unit={.5} suffix=" m" on={d=>patch({d})}/>
          <Step label="Altura" min={5} max={40} v={m.h/10} unit={10} suffix=" cm" on={h=>patch({h:h*10})}/>
          {!m.off&&<><Step label="Posición X" min={0} max={s.w-dims(m)[0]} v={m.x} unit={.5} suffix=" m" on={x=>patch({x})}/>
          <Step label="Posición Y" min={0} max={s.d-dims(m)[1]} v={m.y} unit={.5} suffix=" m" on={y=>patch({y})}/></>}
          {m.off?<button className="btn" onClick={()=>{const p=vacant(m,s,items);if(p.off)warn('No hay espacio disponible.');else patch(p)}}>Buscar espacio libre</button>:<button className="link" onClick={()=>patch({off:true})}>Retirar del plano y conservar contenido</button>}
        </>}
        </div>
      </section>
    </main>
  </div>
}
