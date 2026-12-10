// Detects successful catalog writes at the Supabase client's fetch, so every save in this
// app (product, presentation, identifier, family, location, tag, book, homologation) syncs
// the local catalog without each screen having to remember it. No imports: supabaseClient
// uses it, and catalogo.js registers the listener.

const TABLAS = new Set(['producto', 'presentacion', 'identificador', 'ubicacion', 'familia', 'sucursal']);

// Functions that write those tables, from pg_proc (2026-12-10). Add new ones here.
const RPCS = new Set([
  'eliminar_compartimiento', 'eliminar_compartimientos_vacios',
  'gemelo_ranura_bloquear', 'gemelo_ranura_desbloquear',
  'homologacion_asignar', 'homologacion_guardar',
  'producto_eliminar', 'producto_tamano_caja', 'promover_huerfano',
]);

const ESCRITURA = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

let oyente = null;
export const alEscribirCatalogo = fn => { oyente = fn; };

export function esEscrituraCatalogo(url, metodo) {
  const m = String(metodo || 'GET').toUpperCase();
  if (!ESCRITURA.has(m)) return false;
  let ruta;
  try { ruta = new URL(url, 'http://local').pathname; } catch { return false; }
  const partes = ruta.split('/').filter(Boolean);
  const i = partes.indexOf('v1');
  if (i < 0 || partes[i - 1] !== 'rest') return false;
  if (partes[i + 1] === 'rpc') return m === 'POST' && RPCS.has(partes[i + 2]);
  return TABLAS.has(partes[i + 1]);
}

export function fetchConAvisoCatalogo(base = (...args) => globalThis.fetch(...args)) {
  return async (entrada, init) => {
    const respuesta = await base(entrada, init);
    try {
      const url = typeof entrada === 'string' ? entrada : entrada?.url ?? String(entrada);
      const metodo = init?.method ?? entrada?.method;
      if (respuesta.ok && oyente && esEscrituraCatalogo(url, metodo)) oyente();
    } catch { /* never break the request because of the catalog */ }
    return respuesta;
  };
}
