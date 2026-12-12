export const models={
  estante:['Estante',6,2,200],
  gondola:['Góndola',6,2,160],
  pared:['Pared',6,1,220],
  vitrina:['Vitrina',5,2,180],
  exhibidor:['Exhibidor',4,2,150],
  mostrador:['Mostrador',5,2,100],
  pallet:['Pallet',3,2,80],
  libros:['Librero',5,2,190],
  mesa:['Mesa de ofertas',4,3,90],
  rack:['Rack industrial',8,2,220]
}
export const cellsIn=(m,face,level)=>m.cells.filter(a=>a.face===face&&a.level===level)
export const levels=(m,face=1)=>[...new Set(m.cells.filter(a=>a.face===face).map(a=>a.level))].sort((a,b)=>b-a)
export const keyOf=(x,y)=>x+','+y
export const dims=m=>m.turn?[m.d,m.w]:[m.w,m.d]
export const pathKey=(s,x,y)=>x<0||y<0||x>=s.w||y>=s.d?'cut':s.tiles[keyOf(x,y)]||'floor'
export const area=s=>s.w*s.d-Object.values(s.tiles).filter(t=>t==='cut').length
export function fits(a,s,items){
  const [w,h]=dims(a)
  if(a.x<0||a.y<0||a.x+w>s.w||a.y+h>s.d)return false
  for(let x=a.x;x<a.x+w;x++)for(let y=a.y;y<a.y+h;y++)if(pathKey(s,x,y)!=='floor')return false
  return !items.some(b=>{
    if(b.id===a.id||b.off)return false
    const [bw,bh]=dims(b)
    return a.x<b.x+bw&&a.x+w>b.x&&a.y<b.y+bh&&a.y+h>b.y
  })
}
export function vacant(m,s,items){
  for(let y=0;y<s.d;y++)for(let x=0;x<s.w;x++){
    if(fits({...m,x,y},s,items))return {x,y,off:false}
  }
  return {off:true}
}
export function room(w=24,d=20,shape='rect'){
  const tiles={}
  for(let x=0;x<w;x++)for(let y=0;y<d;y++){
    if((shape==='L'&&x>=Math.ceil(w*.68)&&y>=Math.ceil(d*.64)||
        shape==='U'&&x>=Math.ceil(w*.34)&&x<Math.floor(w*.66)&&y>=Math.ceil(d*.6)))tiles[keyOf(x,y)]='cut'
  }
  return {w,d,tiles}
}
