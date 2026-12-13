import {useRef,useState} from 'react'
import {ArrowLeft,Undo2,Redo2,Check,Plus,Minus,Grid2x2,Box,RotateCw,PanelTop,Columns2,DoorOpen,Footprints,SquareDashed,Eye,EyeOff,Move,ChevronRight} from 'lucide-react'
import Plano from './Plano'
import {area,room,keyOf,dims,fits,models,vacant} from './modelo'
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
export default function Editor({plano,store,save,exit,onDirty,fullscreen,muebleInicial,onEstructura}){
  const [history,stack]=useState([plano])
  const inicial=useRef(plano)
  const [index,at]=useState(0)
  const [id,pick]=useState(muebleInicial ?? null),[page,tab]=useState(muebleInicial ? 'muebles' : 'surface')
  const [top,view]=useState(false),[hide,toggle]=useState(false)
  const [tool,pen]=useState('cut')
  const [notice,warn]=useState(''),[ghost,preview]=useState(null)
  const gesture=useRef(null)
  const current=history[index]
  const {s,items}=ghost||current
  const m=items.find(a=>a.id===id)
  const paint=page==='surface'
  const loose=items.filter(a=>a.off)
  function commit(next){
    const h=[...history.slice(0,index+1),next].slice(-65)
    onDirty(true);stack(h);at(h.length-1);warn('');preview(null)
  }
  function rewind(n){onDirty(history[n]!==inicial.current);at(n);warn('');preview(null)}
  function change(fn) {
    const next={s:structuredClone(current.s),items:current.items.map(item=>({...item}))}
    fn(next)
    relocate(next)
    commit(next)
  }
  function choose(a){
    pick(a?.id||null);tab('muebles');warn('')}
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
    save(current)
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
        </>:!m?<><h3>En esta zona</h3><small>Para cambiar las ranuras o los niveles, abre la estructura del mueble.</small>
          {onEstructura && <button className="btn" onClick={() => onEstructura()}>Administrar muebles</button>}
          {items.map(a=><button className="row entry" key={a.id} onClick={()=>choose(a)}><b className="code">{a.id}</b>{a.name}<span className="spacer"/><ChevronRight size={15}/></button>)}
        </>:<>
          <div className="row between"><button className="link" onClick={()=>choose(null)}><ArrowLeft/>Muebles</button><b>Mueble {id}</b></div>
          <strong>{m.name}</strong>
          {onEstructura && <button className="btn" onClick={() => onEstructura(m.dbId)}>Editar niveles y ranuras</button>}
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
