// Unidad de medida SIN sugerida a partir del nombre de la presentación.
// Espejo de public.unidad_sin_sugerida() (db/migrations/2026-12-05_homologacion_sin.sql), mismo orden.
const REGLAS = [
  [/^unidad/, "57"],
  [/^caja x set|^set/, "130"],
  [/^(caja|cajita|caja m[aá]ster|master)/, "6"],
  [/^(paquet|paqute|pack|jaba)/, "42"],
  [/^resma/, "51"],
  [/^tubo/, "86"],
  [/^bote/, "121"],
  [/^envase/, "80"],
  [/^hoja/, "20"],
  [/^rollo/, "70"],
];

/** Código de unidad SIN, o null si el nombre no se reconoce (nunca se asume 57). */
export function unidadSinSugerida(nombre) {
  const n = String(nombre ?? "").trim().toLowerCase();
  return REGLAS.find(([patron]) => patron.test(n))?.[1] ?? null;
}

export const avisoSinUnidad = (nombre) =>
  `No reconocimos la unidad de "${nombre}". El admin la completará en Homologación SIN.`;
