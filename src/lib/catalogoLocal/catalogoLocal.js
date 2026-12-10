import { SCHEMA, TABLAS, tablaDeBorrado } from './tablas.js';

// Local, versioned copy of the product catalog.
//
// Server contract (RPCs, all `authenticated` only):
//   catalogo_version()       -> bigint
//   catalogo_snapshot()      -> { schema, version, <tabla>: [rows] }
//   catalogo_delta(p_desde)  -> { schema, version, reset, <tabla>: [changed rows], borrados: [{ t, id }] }
// Null fields are omitted by the server; inactive rows are included.
//
// sync() is single-flight. Server version equal -> nothing; lower than ours -> snapshot;
// higher -> delta (or snapshot when the delta says reset). Rows and version are written in
// one transaction, and memory is only swapped after the write succeeds.
// On failure the current data keeps serving and the next trigger retries.

export const GATE_FOCO_MS = 15_000;
export const INTERVALO_MS = 5 * 60_000;
export const DESACTUALIZADO_MS = 30 * 60_000;

const indexar = filas => new Map(filas.map(f => [f.id, f]));

function vistaDesde(mapas, meta, extra) {
  return Object.freeze({
    listo: true,
    version: meta.version,
    ...Object.fromEntries(TABLAS.map(t => [t, mapas[t]])),
    ...extra,
  });
}

const VACIO = Object.freeze({ listo: false, version: null });

/**
 * @param {object} opciones
 * @param {(nombre: string, args?: object) => Promise<any>} opciones.rpc  rejects on error
 * @param {object|null} opciones.almacen  storage backend from almacen.js (null = memory only)
 * @param {() => number} [opciones.ahora]
 * @param {{ postMessage: Function, onmessage: any, close: Function }|null} [opciones.canal] BroadcastChannel
 */
export function crearCatalogoLocal({ rpc, almacen, ahora = () => Date.now(), canal = null }) {
  let mapas = null;            // { tabla: Map<id, row> }
  let meta = null;             // { schema, version, updatedAt }
  let vista = VACIO;
  let estado = { sincronizando: false, error: null, ultimoExito: null };
  let enCurso = null;
  let repetir = false;
  let ultimoIntento = Number.NEGATIVE_INFINITY;
  let inicio = null;
  const oyentes = new Set();

  const avisar = () => { for (const fn of oyentes) fn(); };
  const publicar = () => {
    vista = mapas ? vistaDesde(mapas, meta, {}) : VACIO;
    avisar();
  };
  const fijarEstado = cambios => { estado = { ...estado, ...cambios }; avisar(); };

  const instalar = (datos, nuevaMeta) => {
    mapas = Object.fromEntries(TABLAS.map(t => [t, indexar(datos[t] ?? [])]));
    meta = nuevaMeta;
    publicar();
  };

  async function cargarDesdeAlmacen() {
    const guardado = almacen ? await almacen.leer().catch(() => null) : null;
    if (!guardado?.meta || guardado.meta.schema !== SCHEMA) return false;
    instalar(guardado.datos, guardado.meta);
    estado = { ...estado, ultimoExito: guardado.meta.updatedAt ?? null };
    return true;
  }

  const metaNueva = version => ({ schema: SCHEMA, version: Number(version), updatedAt: ahora() });

  async function tomarSnapshot() {
    const snap = await rpc('catalogo_snapshot');
    if (!snap || snap.schema !== SCHEMA) throw new Error(`Esquema de catálogo no soportado: ${snap?.schema}`);
    const datos = Object.fromEntries(TABLAS.map(t => [t, snap[t] ?? []]));
    const m = metaNueva(snap.version);
    if (almacen) await almacen.reemplazar(datos, m);
    instalar(datos, m);
    return 'snapshot';
  }

  async function aplicarDelta(delta) {
    const borrados = [];
    for (const b of delta.borrados ?? []) {
      const tabla = tablaDeBorrado(b.t);
      if (tabla) borrados.push({ tabla, id: b.id });
    }
    const cambios = Object.fromEntries(TABLAS.map(t => [t, delta[t] ?? []]));
    const m = metaNueva(delta.version);
    if (almacen) await almacen.aplicar({ cambios, borrados }, m);
    // Copy-on-write only for the tables that changed, so unchanged Maps keep their identity.
    const siguientes = { ...mapas };
    const tocadas = new Set([...borrados.map(b => b.tabla), ...TABLAS.filter(t => cambios[t].length)]);
    for (const t of tocadas) siguientes[t] = new Map(mapas[t]);
    for (const { tabla, id } of borrados) siguientes[tabla].delete(id);
    for (const t of TABLAS) for (const fila of cambios[t]) siguientes[t].set(fila.id, fila);
    mapas = siguientes;
    meta = m;
    publicar();
    return tocadas.size ? 'delta' : 'sin-cambios';
  }

  async function guardarVerificacion() {
    meta = metaNueva(meta.version);
    if (almacen) await almacen.aplicar({ cambios: {}, borrados: [] }, meta).catch(() => {});
  }

  async function sincronizarUnaVez() {
    const servidor = Number(await rpc('catalogo_version'));
    if (!Number.isFinite(servidor)) throw new Error('Versión de catálogo inválida');
    const local = meta?.version ?? null;
    let resultado;
    if (local == null || servidor < local) resultado = await tomarSnapshot();
    else if (servidor === local) { await guardarVerificacion(); resultado = 'igual'; }
    else {
      const delta = await rpc('catalogo_delta', { p_desde: local });
      if (!delta || delta.reset || delta.schema !== SCHEMA) resultado = await tomarSnapshot();
      else resultado = await aplicarDelta(delta);
    }
    if (resultado !== 'igual' && canal) {
      try { canal.postMessage({ tipo: 'actualizado', version: meta.version }); } catch { /* closed channel */ }
    }
    return resultado;
  }

  function sync() {
    if (enCurso) {
      repetir = true;
      return enCurso;
    }
    ultimoIntento = ahora();
    fijarEstado({ sincronizando: true });
    enCurso = (async () => {
      let resultado;
      do {
        repetir = false;
        try {
          resultado = await sincronizarUnaVez();
          estado = { ...estado, error: null, ultimoExito: ahora() };
        } catch (error) {
          estado = { ...estado, error };
          resultado = 'error';
        }
      } while (repetir);
      return resultado;
    })().finally(() => {
      enCurso = null;
      fijarEstado({ sincronizando: false });
    });
    return enCurso;
  }

  /** Local-first: resolves once local data is in memory (or after the first sync if there is none). */
  function init() {
    inicio ??= (async () => {
      const habia = await cargarDesdeAlmacen();
      const primera = sync();
      if (!habia) await primera;
      return vista.listo;
    })();
    return inicio;
  }

  /** Sync only if the last attempt is older than `gateMs`. */
  function syncSiCorresponde(gateMs = GATE_FOCO_MS) {
    if (enCurso || ahora() - ultimoIntento < gateMs) return enCurso ?? Promise.resolve('omitido');
    return sync();
  }

  if (canal) {
    canal.onmessage = ev => {
      // Another tab already wrote the new data to the shared IndexedDB: read it, no network.
      if (ev?.data?.tipo === 'actualizado' && Number(ev.data.version) !== meta?.version && !enCurso) {
        void cargarDesdeAlmacen().then(ok => { if (ok) avisar(); });
      }
    };
  }

  return {
    init,
    sync,
    syncSiCorresponde,
    /** Call after saving catalog data in this app; Phase 3 (Realtime) will call it too. */
    notifyCatalogChanged: () => sync(),
    getVista: () => vista,
    getEstado: () => estado,
    desactualizado: () => estado.ultimoExito == null ? vista.listo : ahora() - estado.ultimoExito > DESACTUALIZADO_MS,
    suscribir(fn) { oyentes.add(fn); return () => oyentes.delete(fn); },
    async cerrar() {
      try { canal?.close(); } catch { /* ignore */ }
      await almacen?.cerrar();
    },
  };
}

/**
 * Triggers: start, focus/visibility (gated), every 5 min while visible. No other polling.
 * Returns a function that removes the listeners.
 */
export function instalarDisparadores(catalogo, { ventana = globalThis.window, documento = globalThis.document } = {}) {
  if (!ventana || !documento) return () => {};
  const visible = () => documento.visibilityState !== 'hidden';
  const alVolver = () => { if (visible()) void catalogo.syncSiCorresponde(GATE_FOCO_MS); };
  ventana.addEventListener('focus', alVolver);
  documento.addEventListener('visibilitychange', alVolver);
  ventana.addEventListener('online', alVolver);
  const timer = ventana.setInterval(() => { if (visible()) void catalogo.syncSiCorresponde(INTERVALO_MS - 1000); }, INTERVALO_MS);
  return () => {
    ventana.removeEventListener('focus', alVolver);
    documento.removeEventListener('visibilitychange', alVolver);
    ventana.removeEventListener('online', alVolver);
    ventana.clearInterval(timer);
  };
}
