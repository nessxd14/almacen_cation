import { supabase } from "../supabaseClient";

export const ROLES_GEMELO = ["admin", "gerente", "almacenero"];
export const TAMANOS = { chica: { ancho: 62, alto: 26 }, mediana: { ancho: 80, alto: 34 }, grande: { ancho: 96, alto: 44 } };
export const tamanoDe = (caja) => (TAMANOS[caja?.tamano_caja] ? caja.tamano_caja : "mediana");

// Antigüedad del conteo: días calendario. Hasta 7 verde, 8 a 30 ámbar, más o nunca rojo.
export const DIAS_CONTEO_RECIENTE = 7;
export const DIAS_CONTEO_ATRASADO = 30;
export const MENSAJE_CAMBIO = "Esta caja cambió recién (otra persona la movió o contó). Actualizamos la vista.";
export const MOTIVOS_BLOQUEO = ["Rota", "Reservada", "En limpieza"];
export const PREFIJO_QR_RANURA = "GEMELO:U:";
export const qrRanura = (ubicacionId) => `${PREFIJO_QR_RANURA}${ubicacionId}`;

export function diasDesde(iso, ahora = new Date()) {
  if (!iso) return null;
  const dia = (f) => Date.UTC(f.getFullYear(), f.getMonth(), f.getDate());
  return Math.max(0, Math.round((dia(ahora) - dia(new Date(iso))) / 86400000));
}

export function nivelAntiguedad(iso, ahora) {
  const dias = diasDesde(iso, ahora);
  if (dias === null || dias > DIAS_CONTEO_ATRASADO) return "vieja";
  return dias > DIAS_CONTEO_RECIENTE ? "media" : "reciente";
}

export function textoAntiguedad(iso, ahora) {
  const dias = diasDesde(iso, ahora);
  if (dias === null) return "Nunca contada";
  if (dias === 0) return "Contada hoy";
  return `Contada hace ${dias} ${dias === 1 ? "día" : "días"}`;
}

export const COLOR_ANTIGUEDAD = { reciente: "text-emerald-700", media: "text-amber-700", vieja: "text-red-700" };

// La peor antigüedad entre las cajas de una ranura (null si está vacía).
export function peorAntiguedad(cajas, ahora) {
  const niveles = cajas.map((c) => nivelAntiguedad(c.ultimo_conteo_en, ahora));
  return ["vieja", "media", "reciente"].find((n) => niveles.includes(n)) || null;
}

export const atrasadasDe = (zona, ahora) => (zona?.muebles || [])
  .flatMap(ranurasDe).flatMap((r) => r.cajas).filter((c) => nivelAntiguedad(c.ultimo_conteo_en, ahora) === "vieja").length;

/* ── pedido en el gemelo ────────────────────────────────────────────────── */
export const nombreDocumento = (d) => `${d.tipo === "vtd" ? "Venta" : "Pedido"} ${d.numero}`;

export function resumenPedido(lineas) {
  const distintos = (campo) => new Set(lineas.map((l) => l[campo]).filter((v) => v != null)).size;
  return `${plural(distintos("producto_id"), "producto", "productos")} · ${plural(distintos("ubicacion_id"), "ranura", "ranuras")} en ${plural(distintos("zona_id"), "almacén", "almacenes")}`;
}

// "ubicacion:producto" → líneas originales que se marcan sobre la caja.
export function marcasPedido(lineas) {
  const marcas = new Map();
  for (const l of lineas) {
    if (l.ubicacion_id == null) continue;
    const clave = `${l.ubicacion_id}:${l.producto_id}`;
    if (!marcas.has(clave)) marcas.set(clave, []);
    marcas.get(clave).push(l.n);
  }
  return marcas;
}

export async function rpc(nombre, args) {
  const { data, error } = await supabase.rpc(nombre, args);
  if (error) {
    // PGRST202: la función no existe todavía en la base.
    if (String(error.message).startsWith("GEMELO_CAMBIO")) {
      throw Object.assign(new Error(MENSAJE_CAMBIO), { cambio: true });
    }
    throw new Error(error.code === "PGRST202" ? "Falta aplicar la migración del gemelo digital." : error.message);
  }
  return data;
}

// Etiqueta de ranura (GEMELO:U:id), etiqueta de producto (enlace a su ficha) o código de barras.
export async function leerCodigo(codigo) {
  const valor = String(codigo || "").trim();
  if (valor.startsWith(PREFIJO_QR_RANURA)) {
    const id = Number(valor.slice(PREFIJO_QR_RANURA.length));
    return Number.isInteger(id) && id > 0 ? { tipo: "ranura", id } : { tipo: "desconocido", valor };
  }
  const enlace = /\/productos\/(\d+)\/ficha/.exec(valor);
  if (enlace) return { tipo: "producto", id: Number(enlace[1]), valor, enlace: true };
  const filas = valor ? await rpc("resolver_identificador", { p_codigo: valor }) : [];
  const id = (Array.isArray(filas) ? filas : filas ? [filas] : [])[0]?.producto_id;
  return id ? { tipo: "producto", id, valor } : { tipo: "desconocido", valor };
}

/* ── textos ─────────────────────────────────────────────────────────────── */
export const cantidad = (n) => Number(Number(n || 0).toFixed(3)).toLocaleString("es-BO");
export const conSigno = (n) => `${Number(n) > 0 ? "+" : "−"}${cantidad(Math.abs(n))}`;

const ABREVIATURAS = { unidad: "u", paquete: "paq", caja: "cja", hoja: "hj", rollo: "rll", pliego: "plg" };

// "unidad" → "unidades", "caja x 24" → "cajas x 24".
export function nombreUnidad(unidad, n = 2) {
  const [primera, ...resto] = String(unidad || "unidad").trim().toLowerCase().split(/\s+/);
  const plural = Math.abs(Number(n)) === 1 ? primera
    : primera === "set" ? "sets"
      : primera.endsWith("s") ? primera
        : /[aeiouáéó]$/.test(primera) ? `${primera}s` : `${primera}es`;
  return [plural, ...resto].join(" ");
}

export function abreviaturaUnidad(unidad) {
  const primera = String(unidad || "unidad").trim().toLowerCase().split(/\s+/)[0];
  return ABREVIATURAS[primera] || primera.slice(0, 5);
}

export const conUnidad = (n, unidad) => `${cantidad(n)} ${nombreUnidad(unidad, n)}`;
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
export const completo = (zona, codigo) => `${zona} · ${codigo}`;
export const nombreNivel = (nivel) => (nivel === 0 ? "Piso" : "Nivel");

export function fechaCorta(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("es-BO", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/* ── derivados de la zona ───────────────────────────────────────────────── */
export const ranurasDe = (mueble) => (mueble?.niveles || []).flatMap((n) =>
  n.ranuras.map((r) => ({ ...r, nivel: n.nivel, codigo: `${mueble.letra}-${n.nivel}-${r.ranura}` })));

export function resumenMueble(mueble) {
  const ranuras = ranurasDe(mueble);
  const ocupadas = ranuras.filter((r) => r.cajas.length > 0).length;
  const cajas = ranuras.flatMap((r) => r.cajas);
  const columnas = Math.max(0, ...(mueble?.niveles || []).map((n) => n.ranuras.length));
  return {
    ranuras: ranuras.length,
    ocupadas,
    cajas: cajas.length,
    desfases: cajas.filter((c) => c.conteo_pendiente).length,
    ocupacion: ranuras.length ? Math.round((ocupadas / ranuras.length) * 100) : 0,
    filas: mueble?.niveles?.length || 0,
    columnas,
  };
}

export function buscarRanura(zona, ubicacionId) {
  for (const mueble of zona?.muebles || []) {
    const ranura = ranurasDe(mueble).find((r) => r.ubicacion_id === ubicacionId);
    if (ranura) return { mueble, ranura };
  }
  return null;
}

export function enfocarRanura(id) {
  if (id == null) return;
  const ranura = document.querySelector(`[data-ranura-gemelo="${CSS.escape(String(id))}"]`);
  const destino = ranura?.querySelector("button.is-seleccionada") ?? ranura?.querySelector(".gemelo-hueco");
  destino?.focus();
}

const normalizar = (texto) => String(texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// null = sin filtro; true = resaltar; false = atenuar.
export function resalte(caja, { texto, ids, soloDesfases }) {
  const buscado = normalizar(texto).trim();
  if (buscado) {
    return ids.has(caja.producto_id) || normalizar(caja.nombre).includes(buscado) || normalizar(caja.sku_interno).includes(buscado);
  }
  if (soloDesfases) return Boolean(caja.conteo_pendiente);
  return null;
}

/* ── ventana flotante ───────────────────────────────────────────────────── */
export const ANCHO_VENTANA = 340;
const SEPARACION = 14;
const MARGEN = 12;

// A la derecha del elemento; si no cabe, a la izquierda; si tampoco, centrada sobre él.
// En vertical, centrada en el elemento y dentro de la pantalla. El origen del zoom es el centro del elemento.
export function posicionVentana(rect, { ancho = ANCHO_VENTANA, alto, vw, vh }) {
  let left = rect.left + rect.width + SEPARACION;
  if (left + ancho > vw - MARGEN) left = rect.left - ancho - SEPARACION;
  if (left < MARGEN) left = Math.max(MARGEN, Math.min(vw - ancho - MARGEN, rect.left + rect.width / 2 - ancho / 2));
  const altoUtil = Math.min(alto, vh - MARGEN * 2);
  const top = Math.max(MARGEN, Math.min(vh - altoUtil - MARGEN, rect.top + rect.height / 2 - altoUtil / 2));
  return {
    left: Math.round(left),
    top: Math.round(top),
    origen: `${Math.round(rect.left + rect.width / 2 - left)}px ${Math.round(rect.top + rect.height / 2 - top)}px`,
  };
}
