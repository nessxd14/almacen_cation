import { useCallback, useContext, useMemo, useState } from "react";
import { History, X } from "lucide-react";
import CatalogDialog from "../CatalogDialog";
import { fechaCorta } from "../lib/gemelo";
import { ActividadContext } from "./actividadContext";
import { Boton } from "./ui";

const TITULO = "Actividad de la sesión";

export function BotonActividad({ compacto = false }) {
  const actividad = useContext(ActividadContext);
  return actividad && <Boton className={compacto ? "w-10 !px-0" : ""} onClick={actividad.abrir}
    title={TITULO} aria-label={TITULO}>
    <History size={16} aria-hidden="true" />{!compacto && TITULO}
  </Boton>;
}

export default function ActividadSesion({ sucursal, children }) {
  const [eventos, cambiarEventos] = useState([]);
  const [abierta, mostrar] = useState(false);
  const abrir = useCallback(() => mostrar(true), []);
  const cerrar = () => mostrar(false);
  const registrar = useCallback((texto) => {
    const en = new Date().toISOString();
    const lugar = sucursal === "tienda" ? "Tienda" : "Almacén";
    cambiarEventos(previo => [{ id: (previo[0]?.id ?? 0) + 1, texto, en, lugar }, ...previo]);
  }, [sucursal]);
  const actividad = useMemo(() => ({ abrir, registrar }), [abrir, registrar]);

  return <ActividadContext.Provider value={actividad}>
    {children}
    {abierta && <CatalogDialog label={TITULO} onClose={cerrar} className="gemelo-dialogo !w-[min(500px,calc(100vw-24px))]">
      <div className="flex flex-col gap-3 bg-white p-4 text-slate-800">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">{TITULO}</h2>
          <Boton className="w-10 !px-0" aria-label="Cerrar actividad" onClick={cerrar}><X size={16} aria-hidden="true" /></Boton>
        </div>
        {eventos.length ? <ol className="flex max-h-[60dvh] flex-col gap-2 overflow-auto">
          {eventos.map(evento => <li key={evento.id} className="rounded-lg border border-slate-200 px-3 py-2.5">
            <div className="text-sm font-semibold">{evento.texto}</div>
            <div className="text-xs text-slate-500">{evento.lugar} · <time dateTime={evento.en}>{fechaCorta(evento.en)}</time></div>
          </li>)}
        </ol> : <p className="text-sm text-slate-600">Aún no hay operaciones confirmadas durante esta visita al Gemelo.</p>}
      </div>
    </CatalogDialog>}
  </ActividadContext.Provider>;
}
