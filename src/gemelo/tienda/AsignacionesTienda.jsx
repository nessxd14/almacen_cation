import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import '../../operaciones-movil.css';

const rpc = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
};

export default function AsignacionesTienda({ onCerrar }) {
  const [fecha, setFecha] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [turno, setTurno] = useState('MANANA');
  const [data, setData] = useState({ muebles: [], sectores: [], reponedores: [], asignaciones: [] });
  const [indicadores, setIndicadores] = useState([]);
  const [nombre, setNombre] = useState('');
  const [sectorId, setSectorId] = useState('');
  const [seleccion, setSeleccion] = useState([]);
  const [persona, setPersona] = useState('');
  const [destino, setDestino] = useState('');
  const [guardarPlantilla, setGuardarPlantilla] = useState(false);
  const [error, setError] = useState('');
  const cargar = useCallback(async () => {
    try {
      const [catalogo, metricas] = await Promise.all([
        rpc('tienda_asignacion_catalogo', { p_fecha: fecha, p_turno: turno }),
        rpc('tienda_reponedor_indicadores', { p_desde: fecha, p_hasta: fecha }),
      ]);
      setData(catalogo);
      setIndicadores(metricas || []);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [fecha, turno]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar();
  }, [cargar]);

  async function guardarSector(e) {
    e.preventDefault();
    try {
      await rpc('tienda_sector_guardar', {
        p_id: sectorId ? Number(sectorId) : null,
        p_nombre: nombre,
        p_muebles: seleccion.map(Number),
      });
      setNombre('');
      setSectorId('');
      setSeleccion([]);
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }
  async function guardarAsignacion(e) {
    e.preventDefault();
    try {
      const p_sector = destino.startsWith('s:') ? Number(destino.slice(2)) : null;
      const p_mueble = destino.startsWith('m:') ? Number(destino.slice(2)) : null;
      if (guardarPlantilla) {
        await rpc('tienda_asignacion_plantilla_guardar', {
          p_dia: new Date(`${fecha}T12:00:00`).getDay(),
          p_turno: turno,
          p_reponedor: persona,
          p_sector,
          p_mueble,
        });
      }
      await rpc('tienda_asignacion_guardar', {
        p_reponedor: persona,
        p_fecha: fecha,
        p_turno: turno,
        p_sector,
        p_mueble,
      });
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }
  async function copiarPlantilla() {
    try {
      await rpc('tienda_asignacion_plantilla_aplicar', { p_fecha: fecha, p_turno: turno });
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }
  async function quitarAsignacion(id) {
    try {
      await rpc('tienda_asignacion_quitar', { p_id: id });
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div
      className="om-asignaciones fixed inset-0 z-[90] overflow-y-auto bg-slate-50 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Asignaciones de Tienda"
    >
      <div className="mx-auto max-w-5xl space-y-4">
        <header className="om-en-tienda-header rounded-xl bg-white p-4">
          <button type="button" className="om-back" aria-label="Volver a operaciones" onClick={onCerrar}>
            <ArrowLeft size={21} aria-hidden="true" />
          </button>
          <div>
            <h1 className="text-xl font-bold">Sectores y asignaciones</h1>
            <p className="text-sm text-slate-600">Cobertura para el turno seleccionado.</p>
          </div>
        </header>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
        <section className="grid gap-3 rounded-xl bg-white p-4 sm:grid-cols-2">
          <label className="grid gap-1">
            Fecha
            <input className="rounded border p-2" type="date" value={fecha}
              onChange={e => setFecha(e.target.value)} />
          </label>
          <label className="grid gap-1">
            Turno
            <select className="rounded border p-2" value={turno} onChange={e => setTurno(e.target.value)}>
              <option value="MANANA">Mañana</option><option value="TARDE">Tarde</option>
            </select>
          </label>
        </section>
        <form onSubmit={guardarSector} className="grid gap-3 rounded-xl bg-white p-4">
          <h2 className="font-semibold">Crear o editar sector</h2>
          <select
            aria-label="Sector existente"
            className="rounded border p-2"
            value={sectorId}
            onChange={e => {
              const id = e.target.value;
              const s = data.sectores.find(x => String(x.id) === id);
              setSectorId(id);
              setNombre(s?.nombre || '');
              setSeleccion((s?.muebles || []).map(String));
            }}
          >
            <option value="">Nuevo sector</option>
            {data.sectores.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
          <input aria-label="Nombre del sector" className="rounded border p-2" placeholder="Ej. Escolar"
            value={nombre} onChange={e => setNombre(e.target.value)} required />
          <div className="grid gap-2 sm:grid-cols-2">
            {data.muebles.map(m => (
              <label key={m.id} className="om-asignacion-check rounded border p-2">
                <input type="checkbox" checked={seleccion.includes(String(m.id))}
                  onChange={e => setSeleccion(xs => e.target.checked
                    ? [...xs, String(m.id)] : xs.filter(x => x !== String(m.id)))} />
                {m.nombre}
              </label>
            ))}
          </div>
          <button className="rounded-lg bg-blue-700 px-4 text-white">Guardar sector</button>
        </form>
        <form onSubmit={guardarAsignacion}
          className="grid gap-3 rounded-xl bg-white p-4 sm:grid-cols-3">
          <h2 className="font-semibold sm:col-span-3">Asignar reponedor</h2>
          <select aria-label="Reponedor" className="rounded border p-2" required value={persona}
            onChange={e => setPersona(e.target.value)}>
            <option value="">Elige reponedor</option>
            {data.reponedores.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
          <select aria-label="Sector o mueble" className="rounded border p-2" required value={destino}
            onChange={e => setDestino(e.target.value)}>
            <option value="">Elige sector o mueble</option>
            {data.sectores.map(s => (
              <option key={`s:${s.id}`} value={`s:${s.id}`}>Sector · {s.nombre}</option>
            ))}
            {data.muebles.map(m => (
              <option key={`m:${m.id}`} value={`m:${m.id}`}>Mueble · {m.nombre}</option>
            ))}
          </select>
          <button className="rounded-lg bg-blue-700 px-4 text-white">Asignar al turno</button>
          <label className="om-asignacion-check sm:col-span-3">
            <input type="checkbox" checked={guardarPlantilla}
              onChange={e => setGuardarPlantilla(e.target.checked)} />
            Guardar también para este día de la semana
          </label>
          <button type="button" className="rounded-lg border px-4 sm:col-span-3"
            onClick={() => void copiarPlantilla()}>
            Copiar plantilla semanal a esta fecha
          </button>
        </form>
        <section className="rounded-xl bg-white p-4">
          <h2 className="font-semibold">Asignaciones de esta fecha</h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {data.asignaciones.map(a => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3">
                <span>{a.nombre} · {a.sector_id ? `Sector #${a.sector_id}` : `Mueble #${a.mueble_id}`}</span>
                <button type="button" className="rounded border px-3"
                  onClick={() => void quitarAsignacion(a.id)}>
                  Quitar de esta fecha
                </button>
              </li>
            ))}
            {!data.asignaciones.length && (
              <li className="text-sm text-slate-600">No hay asignaciones para este turno.</li>
            )}
          </ul>
        </section>
        <section className="rounded-xl bg-white p-4">
          <h2 className="font-semibold">Cobertura de muebles</h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {data.muebles.map(m => (
              <li key={m.id}
                className={`rounded border p-3 ${m.asignados ? 'border-green-300' : 'border-amber-400 bg-amber-50'}`}>
                {m.nombre} · {m.asignados ? 'Asignado' : 'Sin cobertura'}
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-xl bg-white p-4">
          <h2 className="font-semibold">Indicadores de reponedores · {fecha}</h2>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {indicadores.map((i, index) => (
              <article className="rounded border p-3" key={`${i.reponedor_id}:${i.mueble_id}:${index}`}>
                <b>{i.nombre || i.reponedor_id}</b>
                <p>{i.sector || 'Sin sector'} · {i.mueble_id ? `Mueble #${i.mueble_id}` : 'Sin mueble'}</p>
                <p>Tomadas {i.tomadas || 0} · completadas {i.completadas || 0} · al pool {i.escaladas || 0}</p>
                <p>Conteos {i.conteos_realizados || 0} · vencidos {i.conteos_vencidos || 0}</p>
                <p>Diferencias {i.diferencias || 0} · reposiciones {i.reposiciones || 0}</p>
                <p>
                  Mediana toma {i.mediana_tomar == null ? '—' : `${Math.round(i.mediana_tomar / 60)} min`}
                  {' · completar '}
                  {i.mediana_completar == null ? '—' : `${Math.round(i.mediana_completar / 60)} min`}
                </p>
              </article>
            ))}
            {!indicadores.length && <p className="text-sm text-slate-600">Sin actividad en este día.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
