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
