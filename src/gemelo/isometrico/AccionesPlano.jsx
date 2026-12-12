import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Box, Fullscreen, Shrink } from "lucide-react";
import { Boton } from "../ui";

const Visor = lazy(() => import("./Visor"));

export default function AccionesPlano({ zona, ...props }) {
  const [abierto, abrir] = useState(false);
  const [completa, cambiar] = useState(Boolean(document.fullscreenElement));
  const [aviso, avisar] = useState("");
  const propia = useRef(false);
  const raiz = document.documentElement;

  useEffect(() => {
    function sincronizar() {
      cambiar(Boolean(document.fullscreenElement));
      if (document.fullscreenElement !== raiz) propia.current = false;
      avisar("");
    }
    function salirConEscape(event) {
      if (event.key !== "Escape" || !propia.current || document.fullscreenElement !== raiz) return;
      if (document.querySelector("dialog[open]:not(.gemelo-iso)")) return;
      event.preventDefault();
      document.exitFullscreen().catch(() => avisar("Usa el control de pantalla completa del navegador."));
    }
    document.addEventListener("keydown", salirConEscape, true);
    document.addEventListener("fullscreenchange", sincronizar);
    return () => {
      document.removeEventListener("keydown", salirConEscape, true);
      document.removeEventListener("fullscreenchange", sincronizar);
      if (propia.current && document.fullscreenElement === raiz) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [raiz]);

  async function alternar() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        // La raíz incluye los diálogos y los portales del detalle de producto.
        await raiz.requestFullscreen();
        propia.current = true;
      }
    } catch {
      avisar("El navegador no permitió cambiar la pantalla completa.");
    }
  }

  const titulo = completa ? "Salir de pantalla completa del navegador" : "Pantalla completa del navegador";
  const fullscreen = document.fullscreenEnabled && raiz.requestFullscreen ? <>
    <Boton aria-label={titulo} title={titulo} aria-pressed={completa} onClick={alternar}>
      {completa ? <Shrink size={18} /> : <Fullscreen size={18} />}
      {!abierto && <span className="max-sm:hidden">{completa ? "Salir de pantalla completa" : "Pantalla completa"}</span>}
    </Boton>
    {aviso && <span role="status" className="text-xs">{aviso}</span>}
  </> : null;

  return <>
    {zona && <Boton onClick={() => abrir(true)}><Box size={16} />Plano isométrico</Boton>}
    {fullscreen}
    {abierto && zona && <Suspense fallback={<span role="status">Abriendo plano…</span>}>
      <Visor key={zona} zona={zona} {...props} fullscreen={fullscreen} cerrar={() => abrir(false)} />
    </Suspense>}
  </>;
}
