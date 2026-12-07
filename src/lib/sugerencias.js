// Sugerencias del alta. Cada proveedor devuelve { [campo]: { valor, origen, motivo } };
// hoy solo hay reglas. El proveedor de IA (nombre, marca, título, editorial,
// categoría leídos de la portada) se suma acá con origen: "ia".
import { textoEtiqueta } from "./etiquetaInterna";

export const UNIDAD_SUGERIDA = "Unidad";
export const SIMILITUD_DUPLICADO = 0.5;

function masFrecuente(valores) {
  const conteo = new Map();
  for (const v of valores) if (v) conteo.set(v, (conteo.get(v) || 0) + 1);
  return [...conteo.entries()].sort((a, b) => b[1] - a[1])[0] || [null, 0];
}

// Al menos 3 de los 5 más parecidos comparten etiqueta.
export function sugerirEtiqueta(parecidos) {
  const top = (parecidos || []).slice(0, 5);
  const [etiqueta, n] = masFrecuente(top.map((p) => p.etiqueta_interna));
  if (n < 3) return null;
  const temporada = etiqueta === "temporada"
    ? masFrecuente(top.filter((p) => p.etiqueta_interna === etiqueta).map((p) => p.temporada))[0]
    : null;
  return {
    valor: etiqueta,
    temporada,
    origen: "regla",
    motivo: `Los ${n} productos más parecidos son ${textoEtiqueta(etiqueta, temporada)}.`,
  };
}

export function sugerenciasPorRegla({ esLibro, parecidos }) {
  if (esLibro) return {};
  const etiqueta = sugerirEtiqueta(parecidos);
  return {
    unidadBase: { valor: UNIDAD_SUGERIDA, origen: "regla", motivo: "La unidad más común" },
    ...(etiqueta ? { etiqueta } : {}),
  };
}

export function duplicadoProbable(parecidos) {
  const mejor = parecidos?.[0];
  return mejor && Number(mejor.similitud) >= SIMILITUD_DUPLICADO ? mejor : null;
}
