import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from './supabaseClient';
import { AppNavContext } from './lib/appNavContext';
import { SucursalContext } from './lib/sucursalContext';
import { sugerenciaReposicionTarea } from './lib/tienda';

const supervisores = new Set(['admin', 'gerente', 'almacenero']);
async function rpc(nombre, args = {}) {
  const { data, error } = await supabase.rpc(nombre, args);
  if (error) throw new Error(error.message);
  return data;
}

export default function TareasReposicionTienda({ usuario, compacto = false }) {
  const [tareas, setTareas] = useState([]);
  const [reposiciones, setReposiciones] = useState([]);
  const [indicadores, setIndicadores] = useState(null);
  const [ubicacionTienda, setUbicacionTienda] = useState({ sucursalId: null, pisoId: null });
  const [conteos, setConteos] = useState({});
  const [notas, setNotas] = useState({});
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const previous = useRef([]);
  const esSupervisor = supervisores.has(usuario?.rol);
  const irAConteo = useContext(AppNavContext)?.irAConteo || (() => {});
  const { sucursalActivaId, setSucursalActiva, puedeElegir } = useContext(SucursalContext) || {};
  const cargar = useCallback(async () => {
    try {
      const data = await rpc('tienda_tareas_listar');
      const next = data?.tareas || [];
      if (previous.current.some(old => old.tomada_por === usuario?.id && ['TOMADA', 'CONFIRMADO'].includes(old.estado) && next.some(t => t.id === old.id && t.estado === 'DISPONIBLE'))) setAviso('Tu tarea se liberó por inactividad. Puedes volver a tomarla.');
      previous.current = next;
      setTareas(next); setReposiciones(data?.reposiciones_abiertas || []); setIndicadores(data?.indicadores || null);
      setUbicacionTienda({ sucursalId: data?.sucursal_tienda_id ?? null, pisoId: data?.piso_id ?? null }); setError('');
    }
    catch (e) { setError(e.message); }
  }, [usuario?.id]);
  useEffect(() => { // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void cargar(); }, 60000);
    const alVolver = () => { if (document.visibilityState === 'visible') void cargar(); };
    window.addEventListener('focus', alVolver);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', alVolver);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [cargar]);
  async function accion(nombre, args, mensaje) {
    setOcupado(true); setError(''); setAviso('');
    try { const data = await rpc(nombre, args); setAviso(mensaje(data)); await cargar(); }
    catch (e) { setError(e.message); await cargar(); }
    finally { setOcupado(false); }
  }
  const abiertas = tareas.filter(t => ['DISPONIBLE', 'TOMADA'].includes(t.estado));
  const diferencias = tareas.filter(t => t.estado === 'DIFERENCIA');
  const agotados = tareas.filter(t => Number(t.stock_tienda) === 0 || Number(t.cantidad_contada) === 0).length;
  const bajoMinimo = tareas.filter(t => Number(t.stock_tienda) > 0 && Number(t.stock_tienda) < Number(t.minimo)).length;
  const edad = segundos => { const min = Math.max(0, Math.floor(Number(segundos || 0) / 60)); return min < 60 ? `hace ${min} min` : `hace ${Math.floor(min / 60)} h`; };
  return <section className={`om-tareas ${compacto ? 'om-tareas-compacto' : ''}`} aria-label="Tareas de reposición en tienda">
    <div className="om-section-title"><h2>{esSupervisor ? 'Reposición · Tienda' : 'Revisar en tienda'}</h2><button className="om-secondary" type="button" onClick={() => void cargar()}>Actualizar</button></div>
    {esSupervisor && <div className="om-tareas-indicadores" aria-label="Indicadores de tienda">
      <span><b>{Number(indicadores?.agotados ?? agotados)}</b> agotados</span><span><b>{Number(indicadores?.bajo_minimo ?? bajoMinimo)}</b> bajo mínimo</span><span><b>{Number(indicadores?.en_revision ?? abiertas.filter(t => t.estado === 'TOMADA').length)}</b> en revisión</span>
      <span><b>{Number(indicadores?.reposicion_pedida ?? new Set(reposiciones.map(r => r.producto_id)).size)}</b> reposición pedida</span><span><b>{Number(indicadores?.diferencias ?? diferencias.length)}</b> diferencias</span>
    </div>}
    {error && <p role="alert" className="om-aviso om-error">{error}</p>}{aviso && <p role="status" className="om-aviso">{aviso}</p>}
    {!esSupervisor && <>
      <h3>Mis tareas</h3>{tareas.filter(t => ['TOMADA', 'CONFIRMADO', 'PEDIDA'].includes(t.estado) && t.tomada_por === usuario?.id).map(t => <Tarea key={t.id} t={t} ocupado={ocupado} count={conteos[t.id] ?? ''} setCount={v => setConteos(x => ({ ...x, [t.id]: v }))} accion={accion} usuarioId={usuario?.id} />)}
      {abiertas.filter(t => t.estado === 'TOMADA' && t.tomada_por !== usuario?.id).length > 0 && <>
        <h3>Tomadas por otra persona</h3>{abiertas.filter(t => t.estado === 'TOMADA' && t.tomada_por !== usuario?.id).map(t => <article key={t.id} className="om-pedido">
          <div className="om-section-title"><b>{t.nombre}</b><span className="om-badge">En revisión</span></div>
          <p>{t.sku || 'Sin código'} · {t.lugar || 'Sin ubicación de exhibición'}</p><p>Sistema: {t.stock_tienda} · Umbral: {t.umbral} ({t.umbral_origen}) · {edad(t.edad_segundos)}</p>
          <p>La tomó {t.tomada_por_nombre || 'otra persona'}</p>
        </article>)}
      </>}
      <h3>Disponibles <span className="om-badge">{abiertas.filter(t => t.estado === 'DISPONIBLE').length}</span></h3>
      {abiertas.filter(t => t.estado === 'DISPONIBLE').map(t => <article key={t.id} className="om-pedido">
        <div className="om-section-title"><b>{t.nombre}</b><span className="om-badge">{Number(t.stock_tienda) === 0 ? 'Agotado' : 'Bajo mínimo'}</span></div>
        <p>{t.sku || 'Sin código'} · {t.lugar || 'Sin ubicación de exhibición'}</p><p>Sistema: {t.stock_tienda} · Umbral: {t.umbral} ({t.umbral_origen}) · {edad(t.edad_segundos)}</p>
        {t.traslado_abierto_id && <p>Reposición en traslado {t.traslado_abierto_numero || `#${t.traslado_abierto_id}`}</p>}
        <button type="button" className="om-primary om-wide" disabled={ocupado} onClick={() => void accion('tienda_tarea_tomar', { p_tarea_id: t.id }, () => 'Tarea tomada. Cuenta el producto en el estante.')}>Tomar</button>
      </article>)}
      {!abiertas.length && <p className="om-aviso">No hay tareas abiertas. Actualiza para revisar.</p>}
    </>}
    {esSupervisor && <>
      <h3>Tareas tomadas</h3>{tareas.filter(t => ['TOMADA', 'CONFIRMADO'].includes(t.estado)).map(t => <article key={t.id} className="om-pedido">
        <b>{t.nombre}</b><p>{t.tomada_por_nombre || 'Reponedor'} · {t.estado === 'CONFIRMADO' ? `contado ${t.cantidad_contada}` : 'conteo pendiente'} · libera en {Math.ceil(Number(t.segundos_para_liberar || 0) / 60)} min</p>
        <label className="om-en-tienda-label">Motivo de liberación<input maxLength={500} value={notas[t.id] || ''} onChange={e => setNotas(x => ({ ...x, [t.id]: e.target.value }))} /></label>
        <button className="om-secondary om-wide" type="button" disabled={ocupado || !(notas[t.id] || '').trim()} onClick={() => void accion('tienda_tarea_liberar', { p_tarea_id: t.id, p_motivo: notas[t.id] }, () => 'Tarea liberada para otro reponedor.')}>Liberar tarea</button>
      </article>)}
      <h3>Diferencias para revisar</h3>{diferencias.map(t => <article key={t.id} className="om-pedido">
      <b>{t.nombre}</b><p>{t.lugar || 'Sin ubicación'} · contado {t.cantidad_contada} · sistema {t.stock_sistema}</p>
        {t.conteo_sesion_id && <p>Conteo controlado #{t.conteo_sesion_id} · {t.conteo_estado || 'En curso'}</p>}
        {(!t.conteo_sesion_id || t.conteo_estado === 'CANCELADA') && (puedeElegir || sucursalActivaId === ubicacionTienda.sucursalId ? <button className="om-secondary om-wide" type="button" disabled={ocupado} onClick={() => { if (puedeElegir) setSucursalActiva?.(ubicacionTienda.sucursalId); irAConteo({ productoId: t.producto_id, ubicacionId: ubicacionTienda.pisoId, tareaId: t.id }); }}>{t.conteo_sesion_id ? 'Iniciar otro conteo en PISO' : 'Iniciar conteo controlado en PISO'}</button> : <p>Tu perfil solo puede iniciar conteos en su sucursal asignada. Pide a un gerente o administrador que abra el conteo en Tienda PISO.</p>)}
        <label className="om-en-tienda-label">Nota de revisión<input maxLength={500} value={notas[t.id] || ''} onChange={e => setNotas(x => ({ ...x, [t.id]: e.target.value }))} /></label>
        <button className="om-secondary om-wide" type="button" disabled={ocupado} onClick={() => void accion('tienda_tarea_diferencia_resolver', { p_tarea_id: t.id, p_nota: notas[t.id] || null }, () => 'Diferencia revisada. El stock no cambió.')}>Cerrar revisión</button>
      </article>)}
      {!diferencias.length && <p className="om-aviso">No hay diferencias pendientes.</p>}
    </>}
    {reposiciones.length > 0 && <>
      <h3>Reposición pedida · en curso</h3>{reposiciones.map(r => <article key={`${r.solicitud_id}:${r.producto_id}`} className="om-pedido">
        <b>{r.nombre}</b><p>{r.sku || 'Sin código'} · traslado {r.numero || `#${r.solicitud_id}`} · {r.cantidad_base} unidades base</p>
      </article>)}
    </>}
  </section>;
}

function Tarea({ t, ocupado, count, setCount, accion, usuarioId }) {
  const [sugerida, setSugerida] = useState(null);
  const lastTouch = useRef(0);
  const [segundosRestantes, setSegundosRestantes] = useState(Number(t.segundos_para_liberar || 900));
  const actividad = useCallback(() => {
    const now = Date.now();
    if (now - lastTouch.current < 60000) return;
    lastTouch.current = now;
    setSegundosRestantes(900);
    void rpc('tienda_tarea_actividad', { p_tarea_id: t.id }).catch(() => {});
  }, [t.id]);
  useEffect(() => {
    if (['TOMADA', 'CONFIRMADO'].includes(t.estado) && t.tomada_por === usuarioId) actividad();
    const timer = window.setInterval(() => setSegundosRestantes(s => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [actividad, t.estado, t.tomada_por, usuarioId]);
  const factor = Math.max(1, Number(t.presentacion_factor) || 1);
  const recomendada = sugerenciaReposicionTarea({ umbral: t.umbral, contado: t.cantidad_contada, almacen: t.stock_almacen, factor });
  const minutos = Math.ceil(Math.max(0, segundosRestantes) / 60);
  const tocar = () => { actividad(); };
  const confirmar = () => void accion('tienda_tarea_contar', { p_tarea_id: t.id, p_cantidad: Number(count) }, resultado =>
    resultado === 'confirmado' ? 'Conteo confirmado. Puedes solicitar reposición.' : 'Hay una diferencia; un supervisor debe revisarla.');
  return <article className="om-pedido">
    <div className="om-section-title"><b>{t.nombre}</b><span className="om-badge">{t.estado === 'PEDIDA' ? 'Reposición pedida' : t.estado === 'CONFIRMADO' ? 'Conteo confirmado' : 'En revisión'}</span></div>
    <p>{t.sku || 'Sin código'} · {t.lugar || 'Sin ubicación de exhibición'}</p><p>Sistema: {t.stock_tienda} · Umbral: {t.umbral} ({t.umbral_origen})</p>
    {['TOMADA','CONFIRMADO'].includes(t.estado) && <p role="status">Se libera en {minutos} min si no hay actividad.</p>}
    {t.estado === 'PEDIDA' ? <p>Reposición pedida · traslado {t.traslado_abierto_numero || `#${t.solicitud_traslado_id || t.traslado_abierto_id}`}</p> : t.estado === 'CONFIRMADO' ? <>
      <p>Conteo confirmado: {t.cantidad_contada} · Sistema: {t.stock_sistema}</p>
      {t.traslado_abierto_id || t.solicitud_traslado_id ? <p>Reposición pedida · traslado {t.traslado_abierto_numero || `#${t.solicitud_traslado_id || t.traslado_abierto_id}`}</p> : <>
        {Number(t.stock_almacen) > 0 ? <>
          <label className="om-en-tienda-label">Cantidad a pedir · {t.unidad_base || 'unidad base'}<input type="number" min="1" max={Math.floor(Number(t.stock_almacen))} step={factor} value={sugerida ?? recomendada} onFocus={tocar} onChange={e => { tocar(); setSugerida(e.target.value); }} /></label>
          <small>Sugerida para llegar al doble del mínimo, limitada al stock disponible en almacén.</small>
          <button type="button" className="om-primary om-wide" disabled={ocupado || Number(sugerida ?? recomendada) <= 0} onClick={() => { tocar(); void accion('tienda_tarea_pedir_reposicion', { p_tarea_id: t.id, p_cantidad_base: Number(sugerida ?? recomendada) }, id => `Solicitud de traslado #${id} creada.`); }}>Pedir reposición</button>
        </> : <p>No hay stock disponible en almacén para este producto.</p>}
      </>}
    </> : <>
      <label className="om-en-tienda-label">Cantidad contada<input type="number" min="0" step="1" inputMode="numeric" value={count} onFocus={tocar} onInput={e => { tocar(); setCount(e.currentTarget.value); }} onChange={e => { tocar(); setCount(e.target.value); }} /></label>
      <div className="om-tareas-atajos"><button type="button" className="om-secondary" onClick={() => { tocar(); setCount('0'); }}>No hay · 0</button><button type="button" className="om-secondary" onClick={() => { tocar(); setCount('1'); }}>Hay 1</button></div>
      <button type="button" className="om-primary om-wide" disabled={ocupado || count === '' || !Number.isInteger(Number(count)) || Number(count) < 0} onClick={() => { tocar(); confirmar(); }}>Enviar conteo</button>
    </>}
  </article>;
}
