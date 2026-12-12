import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Search, Store, X } from 'lucide-react';
import { supabase } from './supabaseClient';
import { buscarRanuraTienda, ranurasMueble } from './lib/tienda';
import { horaCorta } from './lib/trasladosPiso';
import TareasReposicionTienda from './TareasReposicionTienda';
import './operaciones-movil.css';

const APROBADORES = new Set(['admin', 'gerente', 'almacenero']);
const llamar = async (nombre, args = {}) => {
  const { data, error } = await supabase.rpc(nombre, args);
  if (error) throw new Error(error.message);
  return data;
};
const fechaCorta = valor => valor ? new Date(valor).toLocaleDateString('es-BO', { dateStyle: 'short' }) : '';

export default function EnTienda({ usuario, onVolver }) {
  const puedeResolver = APROBADORES.has(usuario?.rol);
  const [plano, setPlano] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [productos, setProductos] = useState([]);
  const [producto, setProducto] = useState(null);
  const [buscando, setBuscando] = useState(false);
  const [muebleId, setMuebleId] = useState('');
  const [ranuraId, setRanuraId] = useState('');
  const [cantidad, setCantidad] = useState('');
  const [nota, setNota] = useState('');
  const [pendientes, setPendientes] = useState([]);
  const [totalPendientes, setTotalPendientes] = useState(0);
  const [inconsistencias, setInconsistencias] = useState([]);
  const [totalInconsistencias, setTotalInconsistencias] = useState(0);
  const [offsetInconsistencias, setOffsetInconsistencias] = useState(0);
  const [historial, setHistorial] = useState([]);
  const [motivos, setMotivos] = useState({});
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const formularioRef = useRef(null);

  async function cargar(offset = 0, acumular = false) {
    setError('');
    try {
      const [gemelo, reportes, porValidar] = await Promise.all([
        llamar('tienda_gemelo'), llamar('tienda_reportes_pendientes', { p_limite: 200 }),
        llamar('tienda_por_validar', { p_limite: 100, p_offset: offset }),
      ]);
      setPlano(gemelo);
      setPendientes(reportes?.pendientes || []);
      setTotalPendientes(reportes?.total_pendientes || 0);
      setHistorial(reportes?.historial || []);
      setInconsistencias(actuales => acumular ? [...actuales, ...(porValidar?.items || [])] : (porValidar?.items || []));
      setTotalInconsistencias(porValidar?.total || 0);
      setOffsetInconsistencias(offset);
    } catch (e) { setError(e.message); }
  }
  useEffect(() => { // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar();
  }, []);

  useEffect(() => {
    let vigente = true;
    const texto = busqueda.trim();
    if (texto.length < 2 || producto) return () => { vigente = false; };
    const timer = setTimeout(async () => {
      try {
        const data = await llamar('tienda_buscar_productos', { p_texto: texto });
        if (vigente) setProductos(data || []);
      } catch (e) { if (vigente) setError(e.message); }
      finally { if (vigente) setBuscando(false); }
    }, 180);
    return () => { vigente = false; clearTimeout(timer); };
  }, [busqueda, producto]);

  useEffect(() => { if (producto) formularioRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); }, [producto]);
  const muebles = plano?.muebles || [];
  const mueble = muebles.find(m => String(m.id) === String(muebleId));
  const ranuras = useMemo(() => mueble ? ranurasMueble(mueble) : [], [mueble]);
  const lugarActual = ranuraId ? buscarRanuraTienda(plano, Number(ranuraId)) : null;

  function seleccionarProducto(p) {
    setBuscando(false); setProducto(p); setProductos([p]); setBusqueda(`${p.nombre} · ${p.sku || 'Sin código'}`);
  }
  async function enviar(evento) {
    evento.preventDefault(); setError(''); setAviso('');
    if (!producto || !muebleId) { setError('Elige un producto y al menos un mueble.'); return; }
    if (cantidad !== '' && (!Number.isFinite(Number(cantidad)) || Number(cantidad) < 0)) { setError('La cantidad observada debe ser igual o mayor que 0.'); return; }
    setOcupado(true);
    try {
      await llamar('tienda_reportar_encontrado', { p_producto_id: producto.id, p_ranura_id: ranuraId ? Number(ranuraId) : null,
        p_mueble_id: ranuraId ? null : Number(muebleId), p_cantidad_observada: cantidad === '' ? null : Number(cantidad), p_nota: nota || null });
      setAviso('Reporte enviado para validar. El stock no cambió.'); setProducto(null); setBusqueda(''); setProductos([]); setCantidad(''); setNota(''); setRanuraId(''); setMuebleId(''); await cargar();
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }
  async function resolver(id, accion) {
    setError(''); setAviso(''); setOcupado(true);
    const reporte = pendientes.find(r => r.id === id);
    const destino = reporte?.ranura_id ? null : ranuraDestino[id];
    if (accion === 'aprobar' && !reporte?.ranura_id && !destino) { setError('Elige una ranura para aprobar este reporte.'); setOcupado(false); return; }
    try {
      await llamar('tienda_resolver_reporte', { p_reporte_id: id, p_accion: accion, p_motivo: motivos[id] || null,
        p_ranura_id: accion === 'aprobar' ? Number(reporte?.ranura_id || destino) : null });
      setAviso(accion === 'aprobar' ? 'Producto agregado a la exhibición.' : 'Reporte rechazado.'); await cargar();
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }
  function abrirInconsistencia(p) {
    if (p.reporte_pendiente_id) return;
    seleccionarProducto({ id: p.producto_id, nombre: p.nombre, sku: p.sku, estado_tienda: 'libre' });
  }

  const [ranuraDestino, setRanuraDestino] = useState({});
  return <main className="om-en-tienda" aria-label="En tienda">
    <header className="om-en-tienda-header">
      {onVolver && <button type="button" className="om-back" aria-label="Volver a operaciones" onClick={onVolver}><ArrowLeft size={21} /></button>}
      <Store aria-hidden="true" /><div><h1>En tienda</h1><small>Reporta productos encontrados fuera de su exhibición registrada.</small></div>
    </header>
    <p className="om-aviso">Los reportes no cambian existencias ni movimientos de Kardex.</p>
    {puedeResolver && <TareasReposicionTienda usuario={usuario} compacto />}
    {error && <p className="om-aviso om-error" role="alert">{error}</p>}{aviso && <p className="om-aviso" role="status">{aviso}</p>}
    <section aria-labelledby="por-validar-titulo">
      <div className="om-section-title"><h2 id="por-validar-titulo">Por validar</h2><button type="button" className="om-secondary" onClick={() => void cargar()}>Actualizar</button></div>
      {inconsistencias.length > 0 && <div><h3>Stock en Tienda sin ubicación de exhibición</h3>{inconsistencias.map(p => <article key={p.producto_id} className="om-pedido om-en-tienda-inconsistencia">
        <div><b>{p.nombre}</b><p>{p.sku || 'Sin código'} · {p.cantidad} en Total Tienda</p></div>
        {p.reporte_pendiente_id ? <span className="om-en-tienda-chip om-en-tienda-chip-pendiente">Reporte pendiente</span> : <button type="button" className="om-secondary" onClick={() => abrirInconsistencia(p)}>Reportar encontrado</button>}
      </article>)}
      {inconsistencias.length < totalInconsistencias && <p className="om-en-tienda-paginacion">Mostrando {inconsistencias.length} de {totalInconsistencias}<button type="button" className="om-secondary" onClick={() => void cargar(offsetInconsistencias + 100, true)}>Ver más</button></p>}</div>}
      {pendientes.map(r => <article className="om-pedido" key={r.id}>
        <b>{r.producto_nombre}</b><p>{r.sku || 'Sin código'} · {r.lugar}{r.cantidad_observada != null ? ` · Observó ${r.cantidad_observada}` : ''}</p>
        {r.nota && <p>{r.nota}</p>}
        {puedeResolver && <>
          {!r.ranura_id && <label className="om-en-tienda-label">Ranura para aprobar
            <select aria-label={`Ranura para aprobar ${r.producto_nombre}`} value={ranuraDestino[r.id] || ''} onChange={e => setRanuraDestino(x => ({ ...x, [r.id]: e.target.value }))}>
              <option value="">Elige ranura</option>{(muebles.find(m => m.id === r.mueble_id) ? ranurasMueble(muebles.find(m => m.id === r.mueble_id)) : []).map(s => <option key={s.id} value={s.id}>{s.codigo}</option>)}
            </select>
          </label>}
          <label className="om-en-tienda-label">Motivo de rechazo (opcional)<input value={motivos[r.id] || ''} maxLength={500} onChange={e => setMotivos(x => ({ ...x, [r.id]: e.target.value }))} /></label>
          <div className="om-en-tienda-actions"><button type="button" className="om-primary" disabled={ocupado} onClick={() => void resolver(r.id, 'aprobar')}><Check size={18} /> Aprobar</button><button type="button" className="om-secondary" disabled={ocupado} onClick={() => void resolver(r.id, 'rechazar')}><X size={18} /> Rechazar</button></div>
        </>}
      </article>)}
      {!inconsistencias.length && !pendientes.length && <p className="om-aviso">No hay elementos pendientes de validar.</p>}
      {totalPendientes > pendientes.length && <p className="om-muted">Mostrando {pendientes.length} de {totalPendientes} reportes pendientes.</p>}
    </section>
    <section className="om-en-tienda-busqueda" aria-labelledby="encontre-titulo">
      <h2 id="encontre-titulo">Encontré un producto aquí</h2>
      <label>Buscar en todo el catálogo (nombre o código)
        <span className="om-en-tienda-search"><Search size={18} /><input value={busqueda} onChange={e => { setBusqueda(e.target.value); setProducto(null); setProductos([]); setBuscando(e.target.value.trim().length >= 2); }} placeholder="Escribe al menos 2 caracteres" /></span>
      </label>
      {busqueda.trim().length < 2 ? <p>Escribe al menos 2 caracteres para buscar.</p> : producto ? <div className="om-en-tienda-seleccion"><div><b>{producto.nombre}</b><small>{producto.sku || 'Sin código'}</small></div><button type="button" className="om-secondary" onClick={() => { setProducto(null); setBusqueda(''); setProductos([]); }}>Cambiar</button></div> : buscando ? <p role="status">Buscando…</p> : <div className="om-en-tienda-resultados">{productos.map(p => {
        const estado = p.estado_tienda || 'libre';
        const deshabilitado = estado !== 'libre';
        const razon = estado === 'exhibido' ? `Exhibido · ${(p.lugares || []).join(', ')}` : estado === 'reporte_pendiente' ? 'Reporte pendiente' : 'Libre';
        return <button key={p.id} type="button" disabled={deshabilitado} onClick={() => seleccionarProducto(p)} aria-pressed={false} className="om-en-tienda-resultado"><span>{p.nombre}<small>{p.sku || 'Sin código'}</small></span><span className={`om-en-tienda-chip ${estado === 'libre' ? 'om-en-tienda-chip-libre' : 'om-en-tienda-chip-pendiente'}`}>{razon}</span></button>;
      })}{!productos.length && <p>No encontramos productos.</p>}</div>}
      {producto && <form ref={formularioRef} onSubmit={enviar} className="om-pedido om-en-tienda-form">
        <label className="om-en-tienda-label">Mueble
          <select required value={muebleId} onChange={e => { setMuebleId(e.target.value); setRanuraId(''); }}><option value="">Elige un mueble</option>{muebles.map(m => <option key={m.id} value={m.id}>{m.nombre || `Mueble ${m.letra}`}</option>)}</select>
        </label>
        {mueble && <label className="om-en-tienda-label">Ranura (puedes reportar solo el mueble)
          <select value={ranuraId} onChange={e => setRanuraId(e.target.value)}><option value="">No sé la ranura / solo el mueble</option>{ranuras.map(s => <option key={s.id} value={s.id}>{s.codigo} · Cara {s.cara} · Nivel {s.nivel}</option>)}</select>
        </label>}
        {lugarActual && <small>{lugarActual.mueble.nombre || `Mueble ${lugarActual.mueble.letra}`} · {lugarActual.codigo}</small>}
        <label className="om-en-tienda-label">Cantidad observada (opcional)<input type="number" min="0" step="any" value={cantidad} onChange={e => setCantidad(e.target.value)} /></label>
        <label className="om-en-tienda-label">Nota (opcional)<textarea maxLength={500} value={nota} onChange={e => setNota(e.target.value)} rows={3} /></label>
        <button type="submit" disabled={ocupado} className="om-primary om-wide">Enviar para validar</button>
      </form>}
    </section>
    {historial.length > 0 && <section className="om-en-tienda-historial"><h2>Historial reciente</h2>{historial.map(r => <article className="om-pedido" key={r.id}><div className="om-en-tienda-history-head"><b>{r.producto_nombre}</b><span className={`om-en-tienda-chip ${r.estado === 'Aprobado' ? 'om-en-tienda-chip-libre' : 'om-en-tienda-chip-pendiente'}`}>{r.estado}</span></div><p>{r.lugar}</p>{r.motivo_rechazo && <p>Motivo: {r.motivo_rechazo}</p>}<small>Reportó {r.reportado_por_nombre} · {fechaCorta(r.reportado_en)} {horaCorta(r.reportado_en)}</small><small>{r.estado} por {r.resuelto_por_nombre} · {fechaCorta(r.resuelto_en)} {horaCorta(r.resuelto_en)}</small></article>)}</section>}
  </main>;
}
