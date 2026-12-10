// Aviso de versión nueva: compara /version.json (Vercel, no Supabase) con la versión
// con la que se construyó esta pestaña. Nunca lanza errores y nunca recarga sola.
import { useEffect, useRef, useState } from "react";

/* global __APP_VERSION__ */
export const VERSION_APP = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : null;
export const CADA_MS = 5 * 60 * 1000;
export const BRECHA_MINIMA_MS = 15 * 1000;

// Versión publicada, o null si no se pudo leer (sin red, 404, HTML del fallback…).
export async function leerVersionPublicada(pedir = globalThis.fetch) {
  try {
    const respuesta = await pedir("/version.json", { cache: "no-store" });
    if (!respuesta?.ok) return null;
    const datos = await respuesta.json();
    return typeof datos?.version === "string" && datos.version ? datos.version : null;
  } catch {
    return null;
  }
}

// Revisa al montar, cada 5 minutos con la pestaña visible y al volver a ella.
// Entre dos revisiones pasan al menos 15 s.
export function useVersionNueva({ actual = VERSION_APP, activo = !import.meta.env.DEV, pedir } = {}) {
  const [hayNueva, setHayNueva] = useState(false);
  const ultima = useRef(-Infinity);
  useEffect(() => {
    if (!activo || !actual) return undefined;
    let vigente = true;
    const revisar = async () => {
      const ahora = Date.now();
      if (ahora - ultima.current < BRECHA_MINIMA_MS) return;
      ultima.current = ahora;
      const publicada = await leerVersionPublicada(pedir);
      if (vigente && publicada && publicada !== actual) setHayNueva(true);
    };
    const siVisible = () => { if (document.visibilityState === "visible") revisar(); };
    revisar();
    const intervalo = setInterval(siVisible, CADA_MS);
    document.addEventListener("visibilitychange", siVisible);
    return () => {
      vigente = false;
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", siVisible);
    };
  }, [actual, activo, pedir]);
  return hayNueva;
}
