import { useSyncExternalStore } from 'react';
import { supabase } from '../supabaseClient';
import { alEscribirCatalogo } from './catalogoEscrituras';
import { crearAlmacenIdb, crearAlmacenMemoria, crearCatalogoLocal, instalarDisparadores, nombreBaseCatalogo } from './catalogoLocal/index.js';

// Almacén glue for the local catalog (src/lib/catalogoLocal is app-agnostic).
// Kill switch: VITE_CATALOGO_LOCAL=0 keeps every screen on its old network query.
export const CATALOGO_LOCAL_ACTIVO = import.meta.env.VITE_CATALOGO_LOCAL !== '0';

const rpc = async (nombre, args) => {
  const { data, error } = await supabase.rpc(nombre, args);
  if (error) throw error;
  return data;
};

let catalogo = null;
// Every successful catalog write made through the Supabase client syncs right away.
alEscribirCatalogo(() => { void notificarCambioCatalogo(); });
let quitarDisparadores = null;
const VISTA_INACTIVA = Object.freeze({ listo: false, version: null });

function crear() {
  const nombre = nombreBaseCatalogo(import.meta.env.VITE_SUPABASE_URL);
  const almacen = crearAlmacenIdb(nombre) ?? crearAlmacenMemoria();
  const canal = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('catalogo');
  return crearCatalogoLocal({ rpc, almacen, canal });
}

/** Starts the catalog once per page (after login). Safe to call repeatedly. */
export function iniciarCatalogoLocal() {
  if (!CATALOGO_LOCAL_ACTIVO) return null;
  if (!catalogo) {
    catalogo = crear();
    catalogo.suscribir(avisarOyentes);
    avisarOyentes();
  }
  quitarDisparadores ??= instalarDisparadores(catalogo);
  void catalogo.init();
  return catalogo;
}

export function detenerDisparadoresCatalogo() {
  quitarDisparadores?.();
  quitarDisparadores = null;
}

/**
 * Local catalog view for a read, or null when the caller must use the network
 * (kill switch on, catalog not started, or no data could be loaded).
 */
export async function esperarCatalogo() {
  if (!catalogo) return null;
  const listo = await catalogo.init().catch(() => false);
  return listo ? catalogo.getVista() : null;
}

/** Call after any save that changes producto, presentacion, identificador, ubicacion, familia or sucursal. */
export function notificarCambioCatalogo() {
  return catalogo ? catalogo.notifyCatalogChanged() : Promise.resolve('inactivo');
}

// Module-level listeners: hooks may subscribe before the catalog is started (e.g. SucursalProvider).
const oyentes = new Set();
function avisarOyentes() { for (const fn of oyentes) fn(); }
const suscribir = fn => { oyentes.add(fn); return () => oyentes.delete(fn); };
const vistaActual = () => (catalogo ? catalogo.getVista() : VISTA_INACTIVA);
const estadoActual = () => (catalogo ? catalogo.getEstado() : null);

/** Re-renders when the local catalog changes; `version` is handy as an effect dependency. */
export function useCatalogo() {
  return useSyncExternalStore(suscribir, vistaActual, vistaActual);
}

export function useEstadoCatalogo() {
  const estado = useSyncExternalStore(suscribir, estadoActual, estadoActual);
  return { estado, desactualizado: Boolean(catalogo?.desactualizado()) };
}

// ─── Adapters: same rows, columns, filters and order as the queries they replace ──────

// Postgres sorts text with the ICU en-US collation of this database (datcollate en_US.UTF-8,
// provider icu). Ties fall back to a code-unit comparison and then id, like a deterministic collation.
const collator = new Intl.Collator('en-US');
export const compararTexto = (a, b) => {
  if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1; // NULLS LAST
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
};
const porId = (a, b) => a.id - b.id;
const ordenados = (mapa, filtro = () => true) => [...mapa.values()].filter(filtro).sort(porId);

/** ILIKE '%texto%' for a texto already cleaned by sanearFiltro (no wildcards left). */
export const contiene = (valor, texto) => valor != null && String(valor).toLowerCase().includes(texto.toLowerCase());

export const filaProducto = p => p && ({
  id: p.id, nombre: p.nombre, sku_interno: p.sku ?? null, marca: p.marca ?? null, unidad_base: p.unidad_base ?? null,
  precio_base: p.precio_base ?? null, activo: p.activo ?? null, familia_id: p.familia_id ?? null,
  imagen_url: p.imagen_url ?? null, imagen_miniatura_url: p.imagen_miniatura_url ?? null, tipo: p.tipo ?? null,
  libro_categoria_id: p.libro_categoria_id ?? null, etiqueta_interna: p.etiqueta_interna ?? null,
  temporada: p.temporada ?? null, tamano_caja: p.tamano_caja ?? null,
});

export const filaPresentacion = r => ({
  id: r.id, producto_id: r.producto_id, nombre: r.nombre, factor_unidad_base: r.factor ?? null,
  es_base: r.es_base ?? null, activo: r.activo ?? null,
  contiene_presentacion_id: r.contiene_id ?? null, contiene_cantidad: r.contiene_cantidad ?? null,
});

export const filaUbicacion = u => ({
  id: u.id, codigo_zona: u.codigo_zona ?? null, estante: u.estante ?? null, nivel: u.nivel ?? null,
  compartimiento: u.compartimiento ?? null, sucursal_id: u.sucursal_id ?? null,
  excluye_disponible: u.excluye_disponible ?? null, es_recepcion: u.es_recepcion ?? null, activo: u.activo ?? null,
  mueble_id: u.mueble_id ?? null, mueble_nivel: u.mueble_nivel ?? null, mueble_ranura: u.mueble_ranura ?? null,
});

const elegir = (fila, campos) => Object.fromEntries(campos.map(c => [c, fila[c] ?? null]));

/** sucursal: id, nombre, tipo, control_stock_default — tipo <> 'virtual', order by id. */
export const sucursalesFisicas = v => ordenados(v.sucursales, s => s.tipo != null && s.tipo !== 'virtual')
  .map(s => elegir(s, ['id', 'nombre', 'tipo', 'control_stock_default']));

/** presentacion of one product: id, producto_id, nombre, factor_unidad_base, es_base, order by id. */
export const presentacionesDeProducto = (v, productoId, { soloActivas = true } = {}) =>
  ordenados(v.presentaciones, r => r.producto_id === Number(productoId) && (!soloActivas || r.activo === true))
    .map(r => elegir(filaPresentacion(r), ['id', 'producto_id', 'nombre', 'factor_unidad_base', 'es_base']));

/** ubicacion activo = true, optionally in some sucursales, with the given columns, order by id. */
export const ubicacionesActivas = (v, { sucursalIds = null, filtro = () => true,
  campos = ['id', 'codigo_zona', 'estante', 'nivel', 'compartimiento', 'sucursal_id'] } = {}) => {
  const ids = sucursalIds ? new Set(sucursalIds.map(Number)) : null;
  return ordenados(v.ubicaciones, u => u.activo === true && (!ids || ids.has(u.sucursal_id)) && filtro(u))
    .map(u => elegir(filaUbicacion(u), campos));
};

/** Catalog used by ConteoControlado (ubicaciones of the branch, active presentations + product, active codes). */
export function catalogoConteo(v, sucursalId) {
  const ubicaciones = ubicacionesActivas(v, {
    sucursalIds: [sucursalId],
    filtro: u => u.excluye_disponible === false,
    campos: ['id', 'codigo_zona', 'estante', 'nivel', 'compartimiento', 'sucursal_id', 'excluye_disponible'],
  });
  const presentaciones = ordenados(v.presentaciones, r => r.activo === true).map(r => {
    const p = v.productos.get(r.producto_id);
    return {
      ...elegir(filaPresentacion(r), ['id', 'producto_id', 'nombre', 'factor_unidad_base', 'es_base', 'activo']),
      producto: p ? elegir(filaProducto(p), ['id', 'nombre', 'sku_interno', 'marca', 'unidad_base']) : null,
    };
  });
  const identificadores = ordenados(v.identificadores, i => i.activo === true)
    .map(i => ({ presentacion_id: i.presentacion_id, valor: i.valor }));
  return { ubicaciones, presentaciones, identificadores };
}

/** producto activo whose nombre or sku contains texto, order by nombre, limit. */
export function buscarProductosLocal(v, texto, { campos = ['id', 'nombre', 'sku_interno', 'unidad_base'], limite = 20, conMarca = false } = {}) {
  return [...v.productos.values()]
    .filter(p => p.activo === true && (contiene(p.nombre, texto) || contiene(p.sku, texto) || (conMarca && contiene(p.marca, texto))))
    .sort((a, b) => compararTexto(a.nombre, b.nombre) || a.id - b.id)
    .slice(0, limite)
    .map(p => elegir(filaProducto(p), campos));
}

/** ISBN = first 'barra' identifier (by id) of the product's base presentation; the last base presentation wins. */
export function isbnPorProducto(v, productoIds) {
  const ids = new Set(productoIds);
  const porPresentacion = new Map();
  for (const i of ordenados(v.identificadores, i => i.tipo === 'barra')) {
    if (!porPresentacion.has(i.presentacion_id)) porPresentacion.set(i.presentacion_id, i.valor);
  }
  const mapa = new Map();
  for (const r of ordenados(v.presentaciones, r => r.es_base === true && ids.has(r.producto_id))) {
    const barra = porPresentacion.get(r.id);
    if (barra) mapa.set(r.producto_id, barra);
  }
  return mapa;
}

export const nombreFamilia = (v, familiaId) => (familiaId == null ? null : v.familias.get(familiaId)?.nombre ?? null);

/** producto: id, familia_id, familia:familia_id(nombre) for the given ids. */
export const familiasDeProductos = (v, ids) => ids.map(id => v.productos.get(Number(id))).filter(Boolean).map(p => ({
  id: p.id,
  familia_id: p.familia_id ?? null,
  familia: p.familia_id != null && v.familias.has(p.familia_id) ? { nombre: v.familias.get(p.familia_id).nombre } : null,
}));

/** One product by id with the given columns (inactive included, like `.eq("id", id).single()`). */
export const productoPorId = (v, id, campos) => {
  const p = v.productos.get(Number(id));
  return p ? elegir(filaProducto(p), campos) : null;
};
