import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { supabase } from './supabaseClient';
import './operaciones-movil.css';
import ConteoMuebles from './ConteoMuebles';

const rpc = async (name, args = {}) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
};
const chipEstado = { OK: 'om-estado-ok', Bajo: 'om-estado-bajo', Agotado: 'om-estado-agotado' };

export default function MiMuebleTienda({ onVolver, onAbrirTarea = () => {} }) {
  const [muebles, setMuebles] = useState([]);
  const [conteos, setConteos] = useState([]);
  const [revisarProductos,setRevisarProductos]=useState(null);
  const [capturas, setCapturas] = useState({});
  const [turno, setTurno] = useState('');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [data, tareas] = await Promise.all([
        rpc('tienda_mi_mueble'),
        rpc('tienda_conteo_ciclico_listar'),
      ]);
      setMuebles(data?.muebles || []);
      setConteos(tareas || []);
      setTurno(data?.turno || '');
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar();
  }, [cargar]);

  async function reportar(producto) {
    try {
      const id = await rpc('tienda_reportar_no_hay', { p_producto: producto.producto_id });
      setAviso(`Faltante registrado como tarea #${id}.`);
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }
  async function tomarConteo(id) {
    try {
      await rpc('tienda_conteo_ciclico_tomar', { p_id: id });
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }
  async function enviarConteo(c) {
    try {
      await rpc('tienda_conteo_ciclico_enviar', {
        p_id: c.id,
        p_productos: c.productos.map(p => ({
          asignacion_id: p.asignacion_id,
          cantidad: Number(capturas[`${c.id}:${p.asignacion_id}`]),
        })),
      });
      setAviso('Conteo guardado. Revisa el total contado para confirmar diferencias.');
      setRevisarProductos([...new Set(c.productos.map(p=>p.producto_id).filter(Boolean))]);
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <main className="om-en-tienda om-mi-mueble" aria-label="Mi mueble">
      <header className="om-en-tienda-header">
        {onVolver && (
          <button type="button" className="om-back" aria-label="Volver a operaciones" onClick={onVolver}>
            <ArrowLeft size={21} aria-hidden="true" />
          </button>
        )}
        <div>
          <h1>Mi mueble</h1>
          <small>
            {turno ? `Turno ${turno === 'MANANA' ? 'mañana' : 'tarde'}` : 'Fuera del horario de turno'}
          </small>
        </div>
        <button className="om-secondary" type="button" onClick={() => void cargar()}>
          Actualizar
        </button>
      </header>
      {error && <p role="alert" className="om-aviso om-error">{error}</p>}
      {aviso && <p role="status" className="om-aviso">{aviso}</p>}
      {cargando ? (
        <p role="status">Cargando tus muebles…</p>
      ) : muebles.length ? (
        muebles.map(m => (
          <section key={m.mueble_id} aria-label={m.nombre}>
            <h2>{m.nombre}</h2>
            {m.productos.length ? m.productos.map(p => (
              <article className="om-pedido" key={`${m.mueble_id}:${p.asignacion_id}`}>
                <div className="om-section-title">
                  <b>{p.nombre}</b>
                  <span className={`om-badge ${chipEstado[p.estado] || 'om-estado-sin-dato'}`}>
                    {p.estado}
                  </span>
                </div>
                <p>{p.sku || 'Sin código'} · Total Tienda · sistema: {p.stock_piso} · Umbral: {p.umbral}</p>
                {p.tarea_id && <p>Reposición · {p.tarea_estado}</p>}
                <div className="om-en-tienda-actions">
                  <button className="om-secondary" type="button" onClick={() => void reportar(p)}>
                    No hay
                  </button>
                  {p.tarea_id && (
                    <button className="om-primary" type="button" onClick={onAbrirTarea}>
                      Abrir tarea
                    </button>
                  )}
                </div>
              </article>
            )) : <p className="om-aviso">Este mueble no tiene productos exhibidos.</p>}
          </section>
        ))
      ) : <p className="om-aviso">No hay muebles asignados para el turno actual.</p>}
      <ConteoMuebles key={JSON.stringify(conteos)} editable revisarProductos={revisarProductos} />
      {conteos.length > 0 && (
        <section aria-label="Conteos cíclicos">
          <h2>Conteos programados</h2>
          {conteos.map(c => (
            <article className="om-pedido" key={c.id}>
              <div className="om-section-title">
                <b>{c.nombre}</b><span className="om-badge">{c.estado}</span>
              </div>
              {c.estado === 'PENDIENTE' && (
                <button type="button" className="om-primary om-wide" onClick={() => void tomarConteo(c.id)}>
                  Tomar conteo
                </button>
              )}
              {c.estado === 'TOMADO' && c.productos?.map(p => (
                <label className="om-en-tienda-label" key={p.asignacion_id}>
                  {p.codigo} · {p.nombre} · cantidad contada
                  <input
                    inputMode="numeric"
                    type="number"
                    min="0"
                    step="1"
                    value={capturas[`${c.id}:${p.asignacion_id}`] ?? ''}
                    onChange={e => setCapturas(x => ({
                      ...x,
                      [`${c.id}:${p.asignacion_id}`]: e.target.value,
                    }))}
                  />
                </label>
              ))}
              {c.estado === 'TOMADO' && (
                <button
                  type="button"
                  className="om-primary om-wide"
                  disabled={c.productos?.some(p =>
                    capturas[`${c.id}:${p.asignacion_id}`] === undefined ||
                    capturas[`${c.id}:${p.asignacion_id}`] === ''
                  )}
                  onClick={() => void enviarConteo(c)}
                >
                  Enviar conteo
                </button>
              )}
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
