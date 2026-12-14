import {useProjection} from './movimiento'
import {contents,boxes,sample,sized} from './contenido'
import {dims,pathKey,models,cellsIn,levels} from './modelo'
import {memo, useRef, useState} from 'react'
import {Plus,Minus,Scan,Hand} from 'lucide-react'
import {DIAS_CONTEO_ATRASADO,DIAS_CONTEO_RECIENTE,plural} from '../../lib/gemelo'

const point = (x,y,z) => [x-y, (x+y)*.45-z]
const quad = (p,fill,key) => <polygon key={key} points={p.map(v=>point(...v).join(',')).join(' ')} fill={fill} />
const metal = ['#a6b8ce','#445d7b','#2e425d']
const blue = ['#659af7','#2461cf','#1f479d']
const orange = ['#ffba66','#f57622','#c54d12']
const kraft = [
  ['#f8d7a5','#d9a365','#b27a43'],['#f8e2c6','#e5bb8c','#bf9061'],
  ['#ffdfaf','#ecb576','#c48549'],['#f3c88f','#daa063','#a66d3c']
]
const shop = [blue,['#7edac5','#3aaf9d','#248574'],['#f6b2ac','#e0797d','#aa535d'],['#ffe195','#ffb73a','#dc802b']]
const coloresConteo={reciente:shop[1],media:orange,vieja:shop[2]}
const tramoConteo=dias=>dias>DIAS_CONTEO_ATRASADO?'vieja':dias>DIAS_CONTEO_RECIENTE?'media':'reciente'
function block(x,y,z,w,d,h,colors,key) {
  const X=x+w,Y=y+d,Z=z+h
  return <g key={key}>
    {quad([[x,Y,z],[X,Y,z],[X,Y,Z],[x,Y,Z]],colors[1])}
    {quad([[X,y,z],[X,Y,z],[X,Y,Z],[X,y,Z]],colors[2])}
    {quad([[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]],colors[0])}
  </g>
}
const plane = (x,y,w,d,fill,z=.1) => quad([[x,y,z],[x+w,y,z],[x+w,y+d,z],[x,y+d,z]],fill)
const series = (n,render) => Array.from({length:n},(_,i)=><g key={i}>{render(i)}</g>)
function carton(x,y,z,w,d,h,colors) {
  return <>
    {block(x,y,z,w,d,h,colors)}
    {plane(x+w*.43,y,w*.14,d,'#fff4d388',z+h+.02)}
    {quad([[x+w*.43,y+d,z+h],[x+w*.57,y+d,z+h],[x+w*.57,y+d,z+h-4],[x+w*.43,y+d,z+h-4]],'#fff3cd99')}
    {quad([[x+2,y+d,z+2],[x+w*.37,y+d,z+2],[x+w*.37,y+d,z+h*.44],[x+2,y+d,z+h*.44]],'#fff8eb')}
  </>
}
const white=['#fff','#dce7f3','#9db2cc']
const wood=['#f7d8aa','#cd985f','#ab7749']
const glass=['#c7f5ff9c','#8edff330','#57b8dd5c']
const teal=['#6edaca','#219e95','#12726e']
const shelves=['estante','rack','libros','gondola','vitrina','pared','exhibidor']
function Fixture({m,store,layer}){
  const w=m.w*20,d=m.d*20,h=m.h*.4,t=m.type
  const industrial=t==='rack',lib=t==='libros',glassCase=t==='vitrina',wall=t==='pared',step=t==='exhibidor',gondola=t==='gondola'
  const twoFaces=m.caras===2
  const beam=industrial?blue:lib?wood:glassCase?metal:step?teal:white
  function goods(c,x,y,z,W,D,H,i){
    if(!c?.p)return null
    const color=layer==='age'?coloresConteo[tramoConteo(c.days)]:c.alert?orange:store?shop[(i+m.id.charCodeAt(0))%4]:kraft[i%4]
    if(!store&&W>9&&H>7){
      const f=sized(c.p)
      return carton(x+W*(1-f)/2,y+D*(1-f),z,W*f,D*f,H*f,color)
    }
    const n=Math.max(1,Math.floor(W/(lib?4:6)))
    return series(n,j=>block(x+W*j/n,y,z,W/n*.88,D,H*(1-.09*(j%3)),lib&&layer==='normal'&&!c.alert?shop[(i+j)%4]:color))
  }
  function load(base,x,y,z,W,D,H,i){
    const group=boxes(base)
    if(group.length<2)return goods(base,x,y,z,W,D,H,i)
    const {visible,extra}=sample(group,layer)
    const part=W/2
    const half=group.length>2
    const step=half?H*.52:H
    return <g data-shared={base.code}>
      {visible.map((a,j)=>{
        const h=step*.96,dx=x+j%2*part,dz=z+Math.floor(j/2)*step
        const color=layer==='age'?coloresConteo[tramoConteo(a.days)]:a.alert?orange:store?shop[(i+j)%4]:kraft[(i+j)%4]
        const f=store?.95:sized(a.p)
        const width=part*f,height=h*f
        const left=dx+(part-width)/2
        return <g key={a.uid}>
          {store||width<8||height<4?block(left,y,dz,width,D,height,color):carton(left,y,dz,width,D,height,color)}
          {a.alert&&layer!=='age'&&<circle cx={left+width/2-y-D} cy={(left+width/2+y+D)*.45-dz-height/2} r={Math.min(2,height*.36)} fill="#fff" stroke="#df600d" strokeWidth=".8"/>}
        </g>
      })}
      {extra>0&&<g transform={`translate(${point(x+part*1.5,y+D,z+step*1.33)}) ${m.turn?'scale(-1 1)':''}`}>
        <rect x="-7" y="-5" width="14" height="10" rx="3" fill="#1646a6" stroke="#fff" strokeWidth=".7"/>
        <text y="2.7" fill="white" fontSize="8" fontWeight="850" textAnchor="middle">+{extra}</text>
      </g>}
    </g>
  }
  if(t==='pallet')return <>
    {series(3,j=>block(j*(w-6)/2,0,0,6,d,5,wood))}
    {series(6,j=>block(j*w/6,0,5,w/6-1,d,2,wood))}
    {m.cells.slice(0,4).map((c,i)=><g key={c.uid}>{load(c,(i%2)*w/2+1,2,7+Math.floor(i/2)*(h-7)/2,w/2-3,d-4,(h-8)/2,i)}</g>)}
  </>
  if(t==='mostrador'||t==='mesa')return <>
    {t==='mesa'?series(4,i=>block(i%2*(w-10)+3,Math.floor(i/2)*(d-10)+3,0,4,4,h,metal)):<>
      {block(2,2,0,w-4,d-4,h,white)}{block(1,d-3,4,w-2,2,h-6,teal)}
      {series(3,i=>block(w*.38+i*5,d,10+i*1.8,3,1,8,white))}
    </>}
    {block(0,0,h,w,d,4,wood)}
    {t==='mostrador'?<>
      {block(w*.62,6,h+4,w*.3,12,3,metal)}{block(w*.74,8,h+6,4,4,10,metal)}
      {block(w*.62,7,h+14,w*.31,3,16,metal)}{block(w*.63,10,h+15,w*.29,1,13,blue)}
      {block(7,d*.48,h+4,w*.25,13,3,white)}
    </>:m.cells.slice(0,6).map((c,i)=><g key={i}>{load(c,(i%3)*w/3+3,5+Math.floor(i/3)*d/2,h+4,w/3-6,d/2-8,9,i)}</g>)}
  </>
  function drawShelves(face,start,sideDepth){
    const rows=levels(m,face),pitch=h/Math.max(1,rows.length)
    return <g data-cara={face}>{[...rows].reverse().map((level,n)=>{
      const cs=cellsIn(m,face,level),z=n*pitch,width=(w-4)/cs.length
      const depth=step?sideDepth*(rows.length-n)/rows.length:sideDepth
      const margin=Math.min(1,width/4)
      return <g key={level} data-nivel={level}>
        {block(0,start,z+1,w,depth,Math.min(3,pitch*.17),beam)}
        {cs.map((base,j)=>{
          const group=boxes(base)
          const c=(layer==='age'?group.sort((a,b)=>b.days-a.days)[0]:group.find(a=>a.alert))||base
          const x=2+j*width,H=Math.min(pitch*.79,pitch*(.56+((n*2+j)%4)*.07))
          return <g key={c.uid} data-codigo-ranura={base.code}>
            {load(base,x+margin,start+depth*.11,z+pitch*.19+1,width-2*margin,depth*.81,group.length>1?pitch*.72:H,n*2+j)}
            {group.length===1&&c.alert&&layer!=='age'&&<g transform={`translate(${point(x+width/2,start+depth,z+pitch*.48)})`}><circle r="5" fill="white"/><text y="3.4" fontSize="10" fontWeight="900" textAnchor="middle" fill="#d04705">!</text></g>}
          </g>
        })}
        {block(0,start+depth-2,z,w,2,3,beam)}
        {series(cs.length,j=>block(2+width*(j+.33),start+depth,z+.5,width*.33,.3,1.5,white))}
      </g>
    })}</g>
  }
  const start=twoFaces?d*.45:0
  return shelves.includes(t)&&<>
    {twoFaces&&drawShelves(2,0,start)}
    {series(3,j=>block(j*(w-3)/2,0,0,3,3,h,metal))}
    {(lib||wall||gondola||twoFaces)&&block(0,start,0,w,3,h,lib?wood:white)}
    {wall&&series(9,i=>block(0,3,i*h/10,w,1,1,metal))}
    {drawShelves(1,start,d-start)}
    {industrial&&<>
      {quad([[w,1,6],[w,1,9],[w,d,h-6],[w,d,h-9]],'#516d8f')}
      {quad([[w,d,6],[w,d,9],[w,1,h-6],[w,1,h-9]],'#516d8f')}
    </>}
    {!(step||wall||gondola)&&series(industrial?3:2,i=>{
      const x=i*(w-3)/(industrial?2:1)
      return <>{block(x,lib?0:d-3,0,3,lib?d:4,h,lib?wood:metal)}
        {industrial&&block(x-.4,d-3,0,4,4,5,orange)}</>
    })}
    {glassCase&&<>{block(2,1,3,w-4,d-1,h-4,glass)}
      {series(2,i=>quad([[w*.27+6*i,d,4],[w*.29+6*i,d,4],[w*.6+6*i,d,h-1],[w*.58+6*i,d,h-1]],'#ffffff88'))}
      {block(0,0,h,w,d,3,metal)}{block(2,2,h+3,w-4,d-4,1,glass)}</>}
    {(lib||wall||gondola)&&block(0,0,h,w,wall?5:d,3,lib?wood:wall?teal:blue)}
    {wall&&block(0,3,h-4,w,3,5,teal)}
  </>
}
export function MiniMueble({ tipo }) {
  const [, w, d, h] = models[tipo];
  const m = { id: "A", type: tipo, w, d, h, cells: Array.from({ length: 4 }, (_, level) => ({
    uid: level, face: 1, level, p: { size: "Mediana" },
  })) };
  const ancho = (w + d) * 20;
  const altura = h * .4 + 40;
  return <svg aria-hidden="true" viewBox={[-d*20-7, -altura, ancho+14, ancho*.45+altura+6].join(" ")}>
    <Fixture m={m} store layer="normal"/>
  </svg>;
}

function Unit({m,store,layer,hover,focus,go,top,editor,index}){
  const [w,d]=dims(m).map(a=>a*20),x=m.x*20,y=m.y*20
  const productos=contents(m.cells).filter(c=>c.p)
  const porConteo=layer==='age'
  const num=productos.filter(c=>porConteo?c.days>DIAS_CONTEO_ATRASADO:c.alert).length
  const dias=porConteo&&productos.length?productos.reduce((mayor,c)=>Math.max(mayor,c.days),0):null
  const tramo=dias===null?null:tramoConteo(dias)
  const colorPlanta=porConteo?(tramo?coloresConteo[tramo][0]:'#edf3fb'):null
  const atrasadas=store?plural(num,'exhibición atrasada','exhibiciones atrasadas'):plural(num,'caja atrasada','cajas atrasadas')
  const faded=(layer==='alert'&&!num)||(focus&&!focus.includes(m.id))
  const selected=hover===m.id||focus?.includes(m.id)
  const [tx,ty]=top?[x,y]:point(x,y,0)
  const [mx,my]=top?[w/2,d/2]:point(w/2,d/2,m.h*.4+24)
  return <g transform={`translate(${tx} ${ty})`} className={'rack'+(selected?' selected':'')+(focus?(selected?' is-hallado':' is-atenuado'):'')}
    style={{'--order':Math.min(index,7)}} opacity={faded?.32:1} role="button" tabIndex={0} data-id={m.id} data-gd-mueble={m.dbId}
    aria-label={editor ? 'Editar mueble '+m.id : 'Abrir '+(store ? m.name : 'mueble '+m.id)}
    aria-description={porConteo&&num?atrasadas:undefined}
    onClick={e=>{if(!editor)go(m,e.currentTarget)}} onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();go(m,e.currentTarget)}}}>
    <title>{m.id} · {models[m.type][0]} · {m.name} · {m.cells.length} ranuras</title>
    {top?<><rect x="1" y="1" width={w-2} height={d-2} rx="3" fill={colorPlanta??(selected?'#97c1ff':'#b6cfea')} stroke="#406690"
      data-antiguedad={porConteo?(tramo??'vacia'):undefined}/>
      {series(Math.max(1,Math.floor(w/20)),i=><path d={`M${i*20+4} 4v${d-8}`} stroke="white"/>)}
      {editor&&<rect data-handle="size" x={w-10} y={d-10} width="11" height="11" rx="2" stroke="#fff" fill="#2563eb" style={{cursor:'nwse-resize'}}/>}
    </>:<>
      <g filter="url(#shadow)">{plane(2,3,w+4,d+3,'#233b5d55')}</g>
      <polygon className="halo" points={[[-4,-4],[w+4,-4],[w+4,d+4],[-4,d+4]].map(a=>point(...a,0)).join(' ')} stroke="#215fef" strokeWidth="2" fill="#215fef44"/>
      <g className="fixtureBody" transform={m.turn?'scale(-1 1)':undefined}><Fixture m={m} store={store} layer={layer}/></g>
    </>}
    <g transform={`translate(${mx} ${my}) scale(${top?.69:1})`}><g className="badge">
      {!top&&<path d="M0 10 V23" stroke="#7088a7" strokeWidth="1.6"/>}
      <rect x="-16" y="-15" width="32" height="30" rx="8" fill="white" stroke="#bdcbe1"/>
      <text textAnchor="middle" y="6" fontSize="17" fontWeight="850" fill="#162b4d">{m.id}</text>
      {!!num&&!editor&&<><circle cx="15" cy="-12" r="8.5" fill={layer==='age'?'#e24855':'#f47622'} stroke="white" strokeWidth="2"/><text x="15" y="-8.5" fontSize="10" fontWeight="850" textAnchor="middle" fill="white">{num}</text></>}
    </g></g>
  </g>
}
const shades={floor:'#e6eef9',aisle:'#cfdef1',entry:'#73d5be',wall:'#9aacbf',post:'#6a7e98',cut:'#eff3fa55'}
const Floor = memo(function Floor({s,top,edit}){
  const pieces=[],obstacles=[]
  for(let j=0;j<s.d;j++)for(let i=0;i<s.w;i++){
    const x=i*20,y=j*20,key=i+'-'+j,type=pathKey(s,i,j)
    const bare=(dx,dy)=>pathKey(s,i+dx,j+dy)==='cut'
    const border=type!=='cut'
    const fill=shades[type]
    if(top){
      pieces.push(<rect key={key} x={x} y={y} width="20" height="20" fill={fill} stroke={edit?'#b6c8de':'#d7e1ed'} strokeWidth=".65" strokeDasharray={border?'':'2 2'}/>)
    }else if(border){
      pieces.push(<g key={key}>
        {bare(0,1)&&quad([[x,y+20,0],[x+20,y+20,0],[x+20,y+20,-8],[x,y+20,-8]],'#a9bdd7')}
        {bare(1,0)&&quad([[x+20,y,0],[x+20,y+20,0],[x+20,y+20,-8],[x+20,y,-8]],'#8ea7c8')}
        <polygon points={[[x,y],[x+20,y],[x+20,y+20],[x,y+20]].map(a=>point(...a,0)).join(' ')} fill={fill} stroke={edit?'#b7cce4':'#d8e3ef'} strokeWidth=".8"/>
        {type!=='entry'&&bare(0,-1)&&block(x,y,0,20,4,i%5?20:25,white)}
        {type!=='entry'&&bare(-1,0)&&block(x,y,0,4,20,j%5?20:25,white)}
        {type==='aisle'&&plane(x+9,y+4,2,12,'#fff')}
        {type==='entry'&&quad([[x+3,y+13,1],[x+10,y+5,1],[x+17,y+13,1]],'white')}
      </g>)
      if(type==='post'||type==='wall')obstacles.push(<g key={key}>{block(x,y,0,20,20,type==='wall'?36:82,metal)}
        {type==='post'&&block(x,y,9,20,20,7,orange)}</g>)
    }else if(edit)pieces.push(<g key={key}>{plane(x,y,19,19,'#cedaeb44')}</g>)
  }
  return <>{pieces}{obstacles}</>
})
export default function Plano({items,store,layer='normal',hover,go,focus,s,top=false,edit,hide=false}) {
  const [zoom,setZoom]=useState(1)
  const [pos,setPos]=useState([0,0])
  const [moverVista,setMoverVista]=useState(false)
  const drag=useRef(null)
  const w=s.w*20,d=s.d*20
  const scene=useProjection(top,w,d)
  const height=Math.max(110,...items.map(m=>m.h*.4+48))
  const box=top?[-10,-10,w+20,d+20]:[-d-18,-height,w+d+36,(w+d)*.45+height+22]
  const project=e=>{
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM().inverse())
    return top?[p.x/20,p.y/20]:[(p.y/.45+p.x)/40,(p.y/.45-p.x)/40]
  }
  const change=v=>{setZoom(Math.max(.75,Math.min(3,v)));if(v<=1)setPos([0,0])}
  function start(e){
    if(e.button!==0||drag.current)return
    const svg=e.currentTarget
    svg.querySelector('.projection').getAnimations?.().forEach(a=>a.finish())
    const id=e.target.closest('[data-id]')?.dataset.id
    if(edit&&!moverVista&&!e.shiftKey&&(id||edit.paint||edit.place)){
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current={editing:true,pointerId:e.pointerId}
      edit.start(project(e),id,e.target.dataset.handle)
    }else if(zoom>1||moverVista){
      svg.classList.add('panning')
      drag.current={x:e.clientX-pos[0],y:e.clientY-pos[1],origin:pos,pointerId:e.pointerId}
    }
  }
  function motion(e){
    const a=drag.current
    if(!a||a.pointerId!==e.pointerId)return
    if(a.editing){edit.motion(project(e));return}
    const p=[e.clientX-a.x,e.clientY-a.y]
    if(!e.currentTarget.hasPointerCapture(e.pointerId)){
      if(Math.hypot(p[0]-a.origin[0],p[1]-a.origin[1])<=4)return
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    setPos(p)
  }
  function end(e,cancelar=false){
    const a=drag.current
    if(!a||a.pointerId!==e.pointerId)return
    drag.current=null
    e.currentTarget.classList.remove('panning')
    if(a.editing){
      if(cancelar)edit.cancel()
      else edit.finish()
    }
  }
  function moverConTeclado(e){
    if(!moverVista||e.currentTarget!==e.target)return
    const desplazamiento={ArrowLeft:[-30,0],ArrowRight:[30,0],ArrowUp:[0,-30],ArrowDown:[0,30]}[e.key]
    if(!Array.isArray(desplazamiento))return
    e.preventDefault()
    setPos(([x,y])=>[x+desplazamiento[0],y+desplazamiento[1]])
  }
  return <div className="drawing">
    <svg ref={scene} className={'map'+(top?' topview':'')+(moverVista?' is-mover-vista':'')} viewBox={box.join(' ')}
      tabIndex={moverVista?0:undefined} onKeyDown={moverConTeclado}
      style={{transform:`translate(${pos[0]}px,${pos[1]}px) scale(${zoom})`,touchAction:edit||zoom>1?'none':'pan-y'}}
      onPointerDown={start} onPointerMove={motion}
      onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)}
      onPointerLeave={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))end(e,true)}}
      aria-label="Plano esquemático de muebles">
      <defs><filter id="shadow" x="-30%" y="-40%" width="170%" height="190%"><feGaussianBlur stdDeviation="5"/></filter></defs>
      <g className="projection"><g className="surface"><Floor s={s} top={top} edit={edit?.paint}/></g>
      <g pointerEvents={edit?.paint?'none':'auto'} opacity={edit?.paint?.32:1}>
        {!hide&&items.filter(m=>!m.off).sort((a,b)=>a.x+a.y-b.x-b.y).map((m,index)=><Unit index={index} key={m.id} m={m} store={store} layer={layer} hover={hover} go={go} focus={focus} top={top} editor={!!edit}/>)}
      </g></g>
    </svg>
    <div className="map-controls">
      <div className="tools">
        {[[Plus,'Acercar',()=>change(zoom+.25)],[Minus,'Alejar',()=>change(zoom-.25)],[Scan,'Centrar plano',()=>change(1)]].map(([Icon,label,fn])=><button key={label} aria-label={label} title={label} onClick={fn}><Icon size={17}/></button>)}
        {edit&&<button type="button" aria-label="Mover vista" title="Mover vista" aria-pressed={moverVista} onClick={()=>setMoverVista(v=>!v)}><Hand size={17}/></button>}
      </div>
      <span className="scale">{Math.round(zoom*100)}%</span>
    </div>
  </div>
}
