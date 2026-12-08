import { useSyncExternalStore } from "react";

const CELULAR = "(max-width: 767px)";
const TABLET = "(max-width: 1279px)";

let ultimo = "escritorio";

function leer() {
  if (!window.matchMedia) return "escritorio";
  // Al imprimir, el ancho pasa a ser el del papel: no cambiar de modo (cerraría las etiquetas).
  if (window.matchMedia("print").matches) return ultimo;
  if (window.matchMedia(CELULAR).matches) ultimo = "celular";
  else ultimo = window.matchMedia(TABLET).matches ? "tablet" : "escritorio";
  return ultimo;
}

function suscribir(avisar) {
  const consultas = window.matchMedia ? [CELULAR, TABLET].map((q) => window.matchMedia(q)) : [];
  consultas.forEach((c) => c.addEventListener?.("change", avisar));
  return () => consultas.forEach((c) => c.removeEventListener?.("change", avisar));
}

export const useModoGemelo = () => useSyncExternalStore(suscribir, leer);
