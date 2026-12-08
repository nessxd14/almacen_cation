import { supabase } from "../supabaseClient";

export const ROLES_GEMELO = ["admin", "gerente", "almacenero"];
export const TAMANOS = { chica: { ancho: 62, alto: 26 }, mediana: { ancho: 80, alto: 34 }, grande: { ancho: 96, alto: 44 } };
export const tamanoDe = (caja) => (TAMANOS[caja?.tamano_caja] ? caja.tamano_caja : "mediana");

export async function rpc(nombre, args) {
  const { data, error } = await supabase.rpc(nombre, args);
  if (error) {
    // PGRST202: la función no existe todavía en la base.
    throw new Error(error.code === "PGRST202" ? "Falta aplicar la migración del gemelo digital." : error.message);
  }
  return data;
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
