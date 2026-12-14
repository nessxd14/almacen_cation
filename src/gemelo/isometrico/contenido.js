// Una ranura conserva su identidad incluso cuando sale la primera caja.
export const contents=slots=>slots.flatMap(a=>[a,...(a.more||[])])
export const boxes=a=>a?.p?[a,...(a.more||[])]:[]
export function sample(rows,layer){
  const priority=a=>layer==='age'?a.days:Number(a.alert)
  const matching=a=>Number(Boolean(a.match))
  const ordered=[...rows].sort((a,b)=>matching(b)-matching(a)||priority(b)-priority(a))
  const visible=ordered.slice(0,rows.length>4?3:4)
  return {visible,extra:rows.length-visible.length}
}
export const sized=p=>({Chica:.72,Mediana:.88,Grande:1}[p.size]??.88)
