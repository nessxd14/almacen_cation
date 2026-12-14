import { useCallback, useContext, useEffect, useState } from 'react';
import { ActividadContext } from './gemelo/actividadContext';
import { Boton } from './gemelo/ui';
import { ordenarPendientes, resumenConteos } from './gemelo/tienda/prioridadConteo';
import { supabase } from './supabaseClient';
const fecha = x => new Date(x).toLocaleDateString('es-BO', {day:'2-digit',month:'2-digit'});
export default function ConteoMuebles(props) {
 return <PanelConteoMuebles key={props.productoId ?? 'todos'} {...props}/>;
}

function PanelConteoMuebles({ productoId=null, editable=false, supervision=false, mostrarSistema=true, buscable=false, revisarProductos=null, sugerencias=false, entrada=null }) {
 const registrarActividad=useContext(ActividadContext)?.registrar;
 const [lugares,setLugares]=useState([]),[capturas,setCapturas]=useState({}),[motivos,setMotivos]=useState({}),[aviso,setAviso]=useState(''),[error,setError]=useState(''),[ocupado,setOcupado]=useState(false),[cargando,setCargando]=useState(true);
 const [sesion,setSesion]=useState(null);
 const [registrado,setRegistrado]=useState(null);
 const pendientes=sugerencias && editable ? ordenarPendientes(lugares) : [];
 const actualId=sesion?.ids[sesion.indice];
 const lugarActual=sesion ? lugares.find(l=>l.asignacion_id===actualId && l.puede_contar) : null;

 function iniciar(filas){
  setRegistrado(null);
  setSesion({ids:filas.map(l=>l.asignacion_id),indice:0});
 }

 function siguiente(){
  const indice=sesion.indice+1;
  setRegistrado(null);
  setSesion(indice<sesion.ids.length ? {...sesion,indice} : null);
 }

 const cargar=useCallback(async()=>{const {data,error}=await supabase.rpc('tienda_conteo_lugares',{p_producto:productoId});if(error)throw Error(error.message);setLugares(data||[]);},[productoId]);
 useEffect(() => {
  let vivo = true;
  supabase.rpc('tienda_conteo_lugares', { p_producto: productoId }).then(({ data, error }) => {
   if (error) throw Error(error.message);
   if (!vivo) return;
   const actuales = data ?? [];
   setLugares(actuales);
   if (editable && entrada?.lugar) {
    const { muebleId, codigo } = entrada.lugar;
    const lugar = actuales.find(l => l.mueble_id === muebleId && l.codigo === codigo);
    setRegistrado(null);
    setSesion(lugar?.puede_contar ? { ids: [lugar.asignacion_id], indice: 0 } : null);
    if (!lugar?.puede_contar) setAviso(lugar
     ? "Este lugar está fuera de tu asignación de conteo."
     : "El producto ya no se exhibe en la ranura seleccionada.");
   } else if (editable && (entrada?.asignacionId != null || entrada?.sugeridos)) {
    const pendientes = ordenarPendientes(actuales);
    const lugaresIniciales = entrada.sugeridos ? pendientes : pendientes.filter(l => l.asignacion_id === entrada.asignacionId);
    setRegistrado(null);
    setSesion(lugaresIniciales.length ? { ids: lugaresIniciales.map(l => l.asignacion_id), indice: 0 } : null);
    if (!lugaresIniciales.length) setAviso('La sugerencia ya no está pendiente o tu asignación cambió.');
   }
  }).catch(e => { if (vivo) setError(e.message); }).finally(() => { if (vivo) setCargando(false); });
  return () => { vivo = false; };
 }, [productoId, editable, entrada]);
 async function ejecutar(nombre,args){
  setOcupado(true);
  setError('');
  try{
   const {error}=await supabase.rpc(nombre,args);
   if(error)throw Error(error.message);
   const registro=nombre==='tienda_conteo_lugar_registrar';
   const lugar=lugares.find(l=>registro ? l.asignacion_id===args.p_asignacion : l.conteo_id===args.p_id);
   if(lugar)registrarActividad?.(registro
    ? `Conteo en ${lugar.codigo} · ${lugar.nombre} · ${args.p_cantidad}`
    : `Conteo anulado en ${lugar.codigo} · ${lugar.nombre}`);
   setCapturas({});
   setAviso('Conteo guardado');
   await cargar();
   if(registro){
    setRegistrado(args.p_asignacion);
    if(lugar)await revisar(lugar.producto_id);
   }
  }catch(e){setError(e.message);}finally{setOcupado(false);}
 }
 const [revisiones,setRevisiones]=useState({});
 const quitarRevision=useCallback(id=>{setRevisiones(actual=>{const copia={...actual};delete copia[id];return copia;});},[]);
 const revisar=useCallback(async(id,confirmacion=null)=>{setOcupado(true);setError('');try{
 const {data,error}=await supabase.rpc('tienda_conteo_mueble_revisar',{p_producto:id,p_revision:confirmacion});
 if(error)throw Error(error.message);
 if(confirmacion!=null&&data.estado==='CONFIRMADO')registrarActividad?.(`Total de Tienda ajustado a ${data.contado} · Producto ${id}`);
 if(data.estado==='CONFIRMAR')setRevisiones(actual=>({...actual,[id]:{...data,producto:id}}));else quitarRevision(id);
 setAviso(data.estado==='CONFIRMADO'?`Stock actualizado a ${data.contado}`:data.mensaje||'');await cargar();
 }catch(e){setError(e.message);quitarRevision(id);await cargar();}finally{setOcupado(false);}},[cargar,quitarRevision,registrarActividad]);
 useEffect(()=>{if(revisarProductos)void (async()=>{for(const id of revisarProductos)await revisar(id);})();},[revisarProductos,revisar]);
 const [busqueda,setBusqueda]=useState('');
 const q=busqueda.trim().toLocaleLowerCase();
 const visibles=sesion ? (lugarActual ? [lugarActual] : []) : buscable&&q?lugares.filter(l=>`${l.nombre} ${l.mueble} ${l.codigo}`.toLocaleLowerCase().includes(q)):lugares;
 const productos=[...new Set(visibles.map(l=>l.producto_id))];
 return <section className="om-conteo-muebles" aria-label="Conteo por mueble"><h2>Dónde está en la Tienda</h2>{sugerencias && editable && <section aria-label="Para contar hoy" className="my-3 rounded-xl border border-slate-200 p-3">
   <h3>Para contar hoy</h3>
   {!sesion && !cargando && (pendientes.length ? <>
    <ul className="my-2 grid gap-1.5">
     {pendientes.slice(0, 5).map(l=><li key={l.asignacion_id}>
      <Boton onClick={()=>iniciar([l])}>{l.nombre} · {l.codigo} · {!l.conteo_id ? "Sin contar" : l.movimientos_posteriores ? "Hubo movimientos" : "Conteo antiguo"}</Boton>
     </li>)}
    </ul>
    <Boton tono="primario" onClick={()=>iniciar(pendientes)}>Iniciar conteo ({pendientes.length})</Boton>
   </> : !error && <p>No hay conteos pendientes en tus lugares.</p>)}
   {sesion && <div className="my-2 flex flex-wrap items-center gap-2">
    <span role="status">Conteo {sesion.indice+1} de {sesion.ids.length}{lugarActual ? " · "+lugarActual.nombre+" · "+lugarActual.codigo : " · Lugar no disponible"}</span>
    <Boton onClick={()=>setSesion(null)} disabled={ocupado}>Volver a todos los lugares</Boton>
    <Boton tono="primario" onClick={siguiente}
      disabled={ocupado || Boolean(lugarActual && (registrado!==actualId || revisiones[lugarActual.producto_id]))}>
      {sesion.indice+1===sesion.ids.length ? "Finalizar conteo" : "Siguiente lugar"}
    </Boton>
   </div>}
  </section>}{buscable&&!sesion&&<label>Buscar producto, mueble o posición<input type="search" className="block min-h-11 w-full rounded-lg border border-slate-300 p-2" value={busqueda} onChange={e=>setBusqueda(e.target.value)}/></label>}{buscable&&!sesion&&q&&!cargando&&lugares.length>0&&!visibles.length&&<p>Sin coincidencias.</p>}{cargando&&<p role="status">Cargando lugares y conteos…</p>}{error&&<p role="alert">{error}</p>}{aviso&&<p role="status">{aviso}</p>}{!cargando&&!lugares.length&&!error&&<p>Este producto no está ubicado en ningún mueble</p>}{productos.map(id=>{const ls=lugares.filter(l=>l.producto_id===id),r=resumenConteos(ls),revision=revisiones[id];return <section key={id}>{productoId==null&&<h3>{ls[0].nombre}</h3>}{(sesion ? visibles : ls).map(l=><article key={l.asignacion_id}><b>{String(l.mueble).startsWith('Mueble ') ? l.mueble : `Mueble ${l.mueble}`} · posición {l.codigo}</b><p>{l.cantidad==null?'Sin contar':`${l.cantidad} · contado ${fecha(l.contado_en)} por ${l.actor_nombre}`}</p>{l.antiguo&&<p>Antiguo · 7 días o más</p>}{l.movimientos_posteriores&&<p>Hubo movimientos en Tienda después del conteo</p>}{l.sin_asignacion&&<p>Sin asignación de turno</p>}{l.anterior_cantidad!=null&&<p>RECONTADO {fecha(l.contado_en)} por {l.actor_nombre} (antes {l.anterior_cantidad})</p>}{editable&&l.puede_contar&&<><label>Cantidad en {l.codigo}<input type="number" inputMode="numeric" min="0" step="1" value={capturas[l.asignacion_id]??''} onChange={e=>setCapturas({...capturas,[l.asignacion_id]:e.target.value})}/></label><button disabled={ocupado||capturas[l.asignacion_id]==null||capturas[l.asignacion_id]===''||!Number.isInteger(Number(capturas[l.asignacion_id]))||Number(capturas[l.asignacion_id])<0} onClick={()=>ejecutar('tienda_conteo_lugar_registrar',{p_asignacion:l.asignacion_id,p_cantidad:Number(capturas[l.asignacion_id])})}>Registrar conteo</button></>}{supervision&&l.conteo_id&&<><label>Motivo de anulación<input value={motivos[l.conteo_id]||''} onChange={e=>setMotivos({...motivos,[l.conteo_id]:e.target.value})}/></label><button disabled={ocupado||!motivos[l.conteo_id]?.trim()} onClick={()=>ejecutar('tienda_conteo_lugar_anular',{p_id:l.conteo_id,p_motivo:motivos[l.conteo_id]})}>Anular conteo</button></>}</article>)}<p>Salón · contado en muebles: {r.contados?r.suma:'Sin contar'} · {r.contados<r.total?'Suma parcial · ':''}{r.contados} de {r.total} lugares{new Set(ls.filter(l=>l.contado_en).map(l=>fecha(l.contado_en))).size>1 && ' · fechas distintas'}</p>{mostrarSistema&&<p className="mt-3 border-t border-slate-200 pt-3">Total Tienda · sistema: {ls[0].total_sistema}</p>}{editable&&ls.some(l=>l.puede_contar)&&<button disabled={ocupado} onClick={()=>revisar(id)}>Revisar total contado</button>}<p>El ajuste requiere todos los lugares vigentes; si difiere, pide confirmación.</p>{revision?.producto===id&&<div role="dialog" aria-label="Confirmar ajuste"><p>El sistema dice {revision.sistema} y contaste {revision.contado}. ¿Actualizar a {revision.contado}?</p><button disabled={ocupado} onClick={()=>revisar(id,revision.revision)}>Confirmar</button><button disabled={ocupado} onClick={()=>{quitarRevision(id);setAviso('Conteo guardado; stock sin actualizar');}}>No actualizar</button></div>}</section>;})}</section>;
}
