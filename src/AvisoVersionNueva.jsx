// Barra fina «Hay una versión nueva de Almacén». No bloquea ni recarga sola.
// «Actualizar» queda desactivado mientras haya trabajo sin terminar.
import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { useVersionNueva } from "./hooks/useVersionNueva";
import { useHayTrabajoEnCurso } from "./lib/trabajoEnCurso";

export const POSPONER_MS = 30 * 60 * 1000;
const PRIMERO_TERMINA = "Termina lo que estás haciendo primero";

export default function AvisoVersionNueva({ opciones, recargar = () => window.location.reload() }) {
  const hayNueva = useVersionNueva(opciones);
  const ocupado = useHayTrabajoEnCurso();
  const [pospuesto, setPospuesto] = useState(false);
  useEffect(() => {
    if (!pospuesto) return undefined;
    const espera = setTimeout(() => setPospuesto(false), POSPONER_MS);
    return () => clearTimeout(espera);
  }, [pospuesto]);

  if (!hayNueva || pospuesto) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[1000] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-slate-900 px-4 py-1.5 text-[13px] text-white shadow-md print:hidden">
      <span>Hay una versión nueva de Almacén.</span>
      <span title={ocupado ? PRIMERO_TERMINA : undefined}>
        <button type="button" onClick={recargar} disabled={ocupado} title={ocupado ? PRIMERO_TERMINA : undefined}
          className="flex min-h-8 items-center gap-1.5 rounded-lg bg-white px-3 py-1 text-xs font-semibold text-slate-900 disabled:cursor-not-allowed disabled:opacity-50">
          <RefreshCw size={13} aria-hidden="true" />Actualizar
        </button>
      </span>
      {ocupado && <span className="text-xs text-slate-300">{PRIMERO_TERMINA}</span>}
      <button type="button" onClick={() => setPospuesto(true)}
        className="flex min-h-8 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-200 hover:bg-white/10">
        <X size={13} aria-hidden="true" />Más tarde
      </button>
    </div>
  );
}
