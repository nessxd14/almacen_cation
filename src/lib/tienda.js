// Gemelo de la Tienda: mapa de exhibición. El número de un producto es el stock TOTAL de la
// tienda (suma con signo de ubicaciones activas), igual en todos los lugares donde se exhibe.
import { supabase } from "../supabaseClient";
import { MENSAJE_CAMBIO } from "./gemelo";

export const PREFIJO_QR_TIENDA = "GEMELO:T:";
export const qrTienda = (ranuraId) => `${PREFIJO_QR_TIENDA}${ranuraId}`;
export const MENSAJE_CAMBIO_TIENDA = "El stock de la tienda cambió recién (una venta o un traslado). Actualizamos la vista.";
export const CLAVE_SUCURSAL = "gemelo.sucursal";

export const TIPOS_MUEBLE = [
  ["estante", "Estante"], ["gondola", "Góndola"], ["pared", "Pared"], ["vitrina", "Vitrina"],
  ["exhibidor", "Exhibidor"], ["mostrador", "Mostrador"], ["pallet", "Pallet"],
];
export const colorTipo = (p) => (p?.tipo === "libro" ? "#7c3aed" : "#2563eb");
export const nombreTipo = (p) => (p?.tipo === "libro" ? "Libro" : "Producto");
export const nombreTipoMueble = (tipo) => TIPOS_MUEBLE.find(([id]) => id === tipo)?.[1] ?? "Mueble";

export async function rpcTienda(nombre, args) {
  const { data, error } = await supabase.rpc(nombre, args);
  if (error) {
    const texto = String(error.message);
    if (texto.startsWith("TIENDA_CAMBIO")) throw Object.assign(new Error(MENSAJE_CAMBIO_TIENDA), { cambio: true });
    if (texto.startsWith("GEMELO_CAMBIO")) throw Object.assign(new Error(MENSAJE_CAMBIO), { cambio: true });
    throw new Error(error.code === "PGRST202" ? "Falta aplicar la migración del gemelo de la tienda." : texto);
  }
  return data;
}

// Sucursal elegida en el gemelo: «almacen» (Almacén Central) o «tienda».
export function leerSucursalGemelo() {
  try { return window.localStorage.getItem(CLAVE_SUCURSAL) === "tienda" ? "tienda" : "almacen"; } catch { return "almacen"; }
}
export function guardarSucursalGemelo(valor) {
  try { window.localStorage.setItem(CLAVE_SUCURSAL, valor); } catch { /* solo no se recuerda */ }
}

/* ── roles ──────────────────────────────────────────────────────────────── */
// vendedor y cajero (y el almacenero): leen, buscan y marcan huecos. Reponedor: además
// exhibe, mueve, cuenta, pide reposición y quita avisos. Admin: además estructura, plano y
// bloqueos. Gerente: lee como el admin, sin estructura.
export function permisosTienda(rol) {
  const operar = rol === "admin" || rol === "reponedor";
  return { leer: Boolean(rol), marcar: Boolean(rol), operar, estructura: rol === "admin" };
}

/* ── derivados de tienda_gemelo ─────────────────────────────────────────── */
export const nombreNivelTienda = (nivel) => (nivel === 0 ? "Abajo" : "Nivel");

export function notaCara(mueble, cara) {
  const propia = cara === 2 ? mueble.cara2_nota : mueble.cara1_nota;
  return `Cara ${cara} · ${propia || (cara === 2 ? "hacia la pared" : "hacia la entrada")}`;
}

export const ladoDe = (mueble, cara) => mueble?.lados?.find((l) => l.cara === cara) ?? mueble?.lados?.[0] ?? null;

export const ranurasMueble = (mueble) => (mueble?.lados || []).flatMap((l) =>
  l.niveles.flatMap((n) => n.ranuras.map((r) => ({ ...r, cara: l.cara, nivel: n.nivel, mueble }))));

export const todasLasRanuras = (datos) => (datos?.muebles || []).flatMap(ranurasMueble);

export function buscarRanuraTienda(datos, ranuraId) {
  return todasLasRanuras(datos).find((r) => r.id === ranuraId) || null;
}

export function descripcionRanura(ranura) {
  const m = ranura.mueble;
  const nombre = m.nombre || `Mueble ${m.letra}`;
  return [nombre, m.caras > 1 && `Cara ${ranura.cara}`, `Nivel ${ranura.nivel}`, `Ranura ${ranura.ranura}`]
    .filter(Boolean).join(" · ");
}

// producto_id → { producto, lugares: [{ ranura, hueco }] } con todos los lugares de la tienda.
export function indiceProductos(datos) {
  const indice = new Map();
  for (const ranura of todasLasRanuras(datos)) {
    for (const p of ranura.productos) {
      if (!indice.has(p.id)) indice.set(p.id, { producto: p, lugares: [] });
      indice.get(p.id).lugares.push({ ranura, hueco: p.hueco });
    }
  }
  return indice;
}

export function resumenMuebleTienda(mueble) {
  const ranuras = ranurasMueble(mueble);
  const productos = new Set(ranuras.flatMap((r) => r.productos.map((p) => p.id)));
  const niveles = Math.max(0, ...(mueble.lados || []).map((l) => l.niveles.length));
  return {
    productos: productos.size,
    huecos: ranuras.reduce((s, r) => s + r.productos.filter((p) => p.hueco).length, 0),
    niveles,
    ranuras: ranuras.length,
  };
}

// «sin» = no tiene mínimo cargado en la tienda.
export function estadoMinimo(producto) {
  const minimo = Number(producto?.minimo);
  if (!producto || producto.minimo == null || !(minimo > 0)) return "sin";
  return Number(producto.stock_tienda) < minimo ? "bajo" : "bien";
}

// Sugerido: lo que falta para llegar al doble del mínimo, al menos el mínimo, y nunca más
// de lo que hay en el almacén. Sin mínimo, 1.
export function sugerenciaReposicion({ stock_tienda: tienda, minimo, stock_almacen: almacen }) {
  const min = Math.max(0, Number(minimo) || 0);
  const base = min > 0 ? Math.max(2 * min - Number(tienda || 0), min) : 1;
  return Math.max(0, Math.min(Math.ceil(base), Math.floor(Number(almacen) || 0)));
}

// Cantidad base para alcanzar 2×umbral, ajustada a presentaciones completas y
// al stock real disponible. Traslados guardan cantidades base.
export function sugerenciaReposicionTarea({ umbral, contado, almacen, factor = 1 }) {
  const pack = Math.max(1, Number(factor) || 1);
  const objetivo = Math.max(0, 2 * Number(umbral || 0) - Number(contado || 0));
  const redondeada = Math.ceil(objetivo / pack) * pack;
  return Math.min(redondeada, Math.floor(Number(almacen || 0) / pack) * pack);
}

const normalizar = (texto) => String(texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Busca en lo exhibido y en lo que tiene stock sin lugar. Un resultado por producto.
export function buscarEnTienda(datos, indice, texto, limite = 12) {
  const buscado = normalizar(texto).trim();
  if (!buscado) return [];
  const coincide = (p) => normalizar(p.nombre).includes(buscado) || normalizar(p.sku).includes(buscado);
  const exhibidos = [...indice.values()].filter(({ producto }) => coincide(producto))
    .map(({ producto, lugares }) => ({ producto, lugar: lugares[0] }));
  const sinLugar = (datos?.sin_ubicacion || []).filter(coincide).map((producto) => ({ producto, lugar: null }));
  return [...exhibidos, ...sinLugar].slice(0, limite);
}

export const coincideTexto = (producto, texto) => {
  const buscado = normalizar(texto).trim();
  return Boolean(buscado) && (normalizar(producto.nombre).includes(buscado) || normalizar(producto.sku).includes(buscado));
};

/* ── plano ──────────────────────────────────────────────────────────────── */
export const PASO_PLANO = 2;
export const encajar = (valor) => Math.round(valor / PASO_PLANO) * PASO_PLANO;

// Mueve o estira un rectángulo en %, encajado de 2 en 2 y dentro del plano.
export function moverPlano(plano, { dx = 0, dy = 0, dw = 0, dh = 0 }) {
  const w = Math.min(100, Math.max(4, encajar(plano.w + dw)));
  const h = Math.min(100, Math.max(4, encajar(plano.h + dh)));
  const x = Math.min(100 - w, Math.max(0, encajar(plano.x + dx)));
  const y = Math.min(100 - h, Math.max(0, encajar(plano.y + dy)));
  return { x, y, w, h };
}

// Primer hueco libre del plano para un mueble nuevo (rejilla gruesa, de arriba abajo).
export function lugarLibre(muebles, w = 20, h = 10) {
  const ocupados = muebles.map((m) => m.plano).filter(Boolean);
  const choca = (x, y) => ocupados.some((o) => x < o.x + o.w && x + w > o.x && y < o.y + o.h && y + h > o.y);
  for (let y = 4; y + h <= 96; y += 4) for (let x = 4; x + w <= 96; x += 4) if (!choca(x, y)) return { x, y, w, h };
  return { x: 40, y: 40, w, h };
}
