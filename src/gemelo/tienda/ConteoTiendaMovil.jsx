import FotoProductoTienda from "./FotoProductoTienda";
import { useContext, useEffect, useRef, useState } from 'react';
import { ActividadContext } from '../actividadContext';
import { indiceProductos, rpcTienda } from '../../lib/tienda';
import { DialogoConteo } from './DialogosTienda';
import { useUsuarioActual } from '../../lib/useAuth';
import { Link } from 'react-router-dom';

// Vista acotada: solamente lectura de Tienda y registro de conteos.
export default function ConteoTiendaMovil({ selector }) {
  const actividad = useContext(ActividadContext);
  const usuario = useUsuarioActual();
  const puedeContar = ['admin', 'reponedor'].includes(usuario?.rol);
  const [datos, setDatos] = useState(null);
  const [texto, setTexto] = useState('');
  const [producto, setProducto] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const bloqueo = useRef(false);
  async function cargar() { setDatos(await rpcTienda('tienda_gemelo')); }
  useEffect(() => {
    let vivo = true;
    rpcTienda('tienda_gemelo').then(d => { if (vivo) setDatos(d); })
      .catch(e => { if (vivo) setMensaje(e.message); });
    return () => { vivo = false; };
  }, []);
  async function contar(n) {
    if (bloqueo.current) return;
    bloqueo.current = true; setOcupado(true); setMensaje('');
    try {
      const r = await rpcTienda('tienda_conteo_registrar', { p_producto_id: producto.id,
        p_contado_base: n, p_saldo_esperado: producto.stock_tienda });
      actividad?.registrar(`Conteo de Tienda · ${producto.nombre} · ${r.contado}`);
      setProducto(null); setMensaje(`Conteo guardado: ${r.contado}. Resultado: ${r.resultado}.`);
      await cargar();
    } catch (e) {
      setMensaje(e.message);
      if (e.cambio) { setProducto(null); try { await cargar(); } catch (error) { setMensaje(error.message); } }
    } finally { bloqueo.current = false; setOcupado(false); }
  }
  const productos = new Map([...indiceProductos(datos).values()].map(x => [x.producto.id, x.producto]));
  for (const p of datos?.sin_ubicacion || []) productos.set(p.id, p);
  const q = texto.trim().toLocaleLowerCase();
  const coincidencias = q ? [...productos.values()].filter(p => `${p.nombre} ${p.sku || ''}`.toLocaleLowerCase().includes(q)) : [];
  return <section style={{ width: '100%', maxWidth: 640, minWidth: 0, margin: 'auto', padding: 12, boxSizing: 'border-box' }}>
    {usuario?.rol === 'reponedor' && <Link to="/operaciones">Volver a operaciones</Link>}
    {selector}<h1>Contar stock de Tienda</h1>
    <p>Cuenta todas las unidades del producto en toda la Tienda.</p>
    <label>Buscar por nombre o código<input style={{ width: '100%', minHeight: 44, boxSizing: 'border-box' }} value={texto} onChange={e => setTexto(e.target.value)} /></label>
    <p role="status">{mensaje || (!datos ? 'Cargando…' : '')}</p>
    {coincidencias.slice(0, 50).map(p =>
      <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
      <FotoProductoTienda producto={p} />
      <button className="om-secondary om-wide" disabled={ocupado || !puedeContar} onClick={() => setProducto(p)} style={{ display: 'block', width: '100%', minHeight: 48, padding: 10, marginBottom: 8, textAlign: 'left', overflowWrap: 'anywhere' }}>
        {p.nombre} · Total Tienda: {p.stock_tienda}{p.stock_tienda < 0 ? ' · Atención: saldo negativo' : ''}
      </button></div>)}
    {q && datos && !coincidencias.length && <p>Sin coincidencias.</p>}
    {coincidencias.length > 50 && <p>Se muestran 50 resultados. Precisa la búsqueda.</p>}
    {datos && !productos.size && <p>No hay productos con stock o exhibición en Tienda.</p>}
    {producto && <DialogoConteo producto={producto} ocupado={ocupado} onCerrar={() => { if (!ocupado) setProducto(null); }} onContar={contar} />}
  </section>;
}
