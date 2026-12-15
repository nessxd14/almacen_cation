import {useLayoutEffect,useRef} from 'react'

const ease='cubic-bezier(.2,.8,.22,1)'
const preference=window.matchMedia?.('(prefers-reduced-motion: reduce)')
const playing=new Set()
preference?.addEventListener?.('change',()=>{
  if(preference?.matches) for(const animation of playing)animation.cancel()
})
function play(el,frames,duration,options={}){
  if(!el?.animate||preference?.matches)return
  const animation=el.animate(frames,{duration,easing:ease,...options})
  playing.add(animation)
  animation.finished.then(()=>playing.delete(animation),()=>playing.delete(animation))
  return animation
}
export function useProjection(top,w,d){
  const svg=useRef(null)
  const previous=useRef(null)
  useLayoutEffect(()=>{
    const el=svg.current
    if(!el)return
    const ctm=el.getScreenCTM?.()
    if(!ctm||!ctm.a||!ctm.d)return
    const matrix=DOMMatrix.fromMatrix(ctm)
    const floor=top?new DOMMatrix():new DOMMatrix([1,.45,-1,.45,0,0])
    const projected=matrix.multiply(floor)
    const old=previous.current
    previous.current={projected,top}
    if(!old||old.top===top||preference?.matches)return
    const delta=matrix.inverse().multiply(old.projected).multiply(floor.inverse())
    const group=el.querySelector('.projection')
    const bounds=el.viewBox.baseVal
    group.style.transformOrigin=(-bounds.x)+'px '+(-bounds.y)+'px'
    const fx=play(group,[{transform:delta.toString(),opacity:.25},{transform:'matrix(1,0,0,1,0,0)',opacity:1}],340)
    return ()=>fx?.cancel()
  },[top,w,d])
  return svg
}
const encontrarRanura = id => document.querySelector('[data-ranura-gemelo="' + CSS.escape(String(id)) + '"]');
const visible = rect => rect && rect.width && rect.height && rect.right > 0 && rect.bottom > 0
  && rect.left < window.innerWidth && rect.top < window.innerHeight;

export function origenMovimiento(id) {
  const rect = encontrarRanura(id)?.getBoundingClientRect();
  if (visible(rect)) return rect;
  return document.querySelector(".gd-estructura, .gd-acciones")?.getBoundingClientRect();
}

export function animarOperacion(id, { origen, conteo = false } = {}) {
  if (preference?.matches) return;
  const ranura = encontrarRanura(id);
  const destino = ranura?.getBoundingClientRect();
  if (!visible(destino)) return;
  const color = conteo ? "#079466" : "#205bf1";
  play(ranura, [{ outline: "3px solid " + color, outlineOffset: "1px" },
    { outline: "0 solid transparent", outlineOffset: "8px" }], 790);
  if (!conteo && visible(origen)) {
    const grafico = document.createElement("div");
    grafico.setAttribute("aria-hidden", "true");
    grafico.className = "gd-caja-en-movimiento";
    grafico.style.left = origen.left + origen.width / 2 + "px";
    grafico.style.top = origen.top + origen.height / 2 + "px";
    document.body.appendChild(grafico);
    const dx = destino.left + destino.width / 2 - parseFloat(grafico.style.left);
    const dy = destino.top + destino.height / 2 - parseFloat(grafico.style.top);
    const animacion = play(grafico, [
      { transform: "translate(-50%, -50%) scale(.8)" },
      { transform: "translate(calc(-50% + " + dx / 2 + "px), calc(-50% + " + (dy / 2 - 28) + "px))", offset: .5 },
      { transform: "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px)) scale(.55)", opacity: .25 },
    ], 480);
    if (animacion) animacion.finished.then(() => grafico.remove(), () => grafico.remove());
    else grafico.remove();
  }
}
