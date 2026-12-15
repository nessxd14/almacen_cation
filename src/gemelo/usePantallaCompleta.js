import { useCallback, useContext, useEffect, useLayoutEffect } from "react";
import { AppNavContext } from "../lib/appNavContext";

const CLAVE = "gemelo.pantallaCompleta";

// La preferencia es por navegador; sin localStorage queda el valor por defecto (activada).
function leerPreferencia() {
  try { return window.localStorage.getItem(CLAVE) !== "0"; } catch { return true; }
}

function guardarPreferencia(activa) {
  try { window.localStorage.setItem(CLAVE, activa ? "1" : "0"); } catch { /* solo no se recuerda */ }
}

// Pantalla completa de la propia app (oculta menú y barra superior), no la del navegador.
// `bloqueado` es para lo que tapa la pantalla sin ser un <dialog>, como el escáner.
export function usePantallaCompleta(bloqueado) {
  const nav = useContext(AppNavContext);
  const fijar = nav?.setPantallaCompleta;
  const activa = Boolean(nav?.pantallaCompleta);

  // Al salir de la pestaña el menú vuelve siempre.
  useLayoutEffect(() => {
    if (!fijar) return undefined;
    fijar(leerPreferencia());
    return () => fijar(false);
  }, [fijar]);

  const elegir = useCallback((valor) => {
    guardarPreferencia(valor);
    fijar?.(valor);
  }, [fijar]);

  useEffect(() => {
    if (!activa || bloqueado) return undefined;
    const salirConEscape = (e) => {
      if (e.key !== "Escape" || document.fullscreenElement || document.querySelector("dialog[open]")) return;
      if (e.target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      elegir(false);
    };
    // En captura: se mira antes de que el propio Escape cierre un diálogo.
    document.addEventListener("keydown", salirConEscape, true);
    return () => document.removeEventListener("keydown", salirConEscape, true);
  }, [activa, bloqueado, elegir]);

  // «← Almacén»: sale de la pestaña sin cambiar la preferencia.
  const volver = useCallback(() => {
    fijar?.(false);
    nav?.setTab(nav.tabAnterior || "inventario");
  }, [fijar, nav]);

  const textoMenu = document.fullscreenEnabled && document.documentElement.requestFullscreen
    ? (activa ? "Mostrar menú" : "Ocultar menú")
    : (activa ? "Salir de pantalla completa" : "Pantalla completa");
  return { disponible: Boolean(fijar), activa, alternar: () => elegir(!activa), volver, textoMenu };
}
