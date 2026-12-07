// Etiqueta interna de abastecimiento (producto.etiqueta_interna + temporada).
// No confundir con las etiquetas impresas (EtiquetaProducto, EtiquetasDialog…).
import { esLibro } from "./libros";

export const ETIQUETAS_INTERNAS = [
  { id: "importado", label: "Importado", descripcion: "Llega en la importación anual" },
  { id: "temporada", label: "Temporada", descripcion: "Se compra para una época del año" },
  { id: "continuo", label: "Stock continuo", descripcion: "Siempre se repone" },
];

export const SIN_ETIQUETA = "sin";

// Clave de filtro. Un libro siempre es stock continuo (lo fija un trigger).
export function claveEtiqueta(p) {
  if (esLibro(p)) return "continuo";
  return ETIQUETAS_INTERNAS.some((e) => e.id === p?.etiqueta_interna) ? p.etiqueta_interna : SIN_ETIQUETA;
}

export function textoEtiqueta(etiqueta, temporada) {
  const label = ETIQUETAS_INTERNAS.find((e) => e.id === etiqueta)?.label;
  if (!label) return "Sin etiqueta";
  return etiqueta === "temporada" && temporada ? `${label} · ${temporada}` : label;
}

// Columnas a guardar para un producto (nunca para un libro).
export function columnasEtiqueta(etiqueta, temporada) {
  return {
    etiqueta_interna: etiqueta || null,
    temporada: etiqueta === "temporada" ? String(temporada || "").trim() || null : null,
  };
}

export const faltaTemporada = (etiqueta, temporada) => etiqueta === "temporada" && !String(temporada || "").trim();
