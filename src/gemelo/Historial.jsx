import { useEffect, useState } from "react";
import { Rotulo } from "./ui";
import { fechaCorta, rpc } from "../lib/gemelo";

// Se pide al abrir el panel (no viene con la zona).
export default function Historial({ ubicacionId, limite, version, titulo = "Historial de la ranura" }) {
  const [estado, setEstado] = useState({ ubicacionId: null, filas: [], error: "" });

  useEffect(() => {
    let vigente = true;
    rpc("gemelo_historial_ranura", { p_ubicacion_id: ubicacionId, p_limit: limite })
      .then((filas) => { if (vigente) setEstado({ ubicacionId, filas: filas || [], error: "" }); })
      .catch((e) => { if (vigente) setEstado({ ubicacionId, filas: [], error: e.message }); });
    return () => { vigente = false; };
  }, [ubicacionId, limite, version]);

  const listo = estado.ubicacionId === ubicacionId;
  return (
    <div>
      {titulo && <Rotulo className="mb-2">{titulo}</Rotulo>}
      {!listo && <p role="status" className="text-xs text-slate-500">Cargando historial…</p>}
      {listo && estado.error && <p role="alert" className="text-xs text-red-700">{estado.error}</p>}
      {listo && !estado.error && estado.filas.length === 0 && <p className="text-xs text-slate-500">Todavía no hay movimientos.</p>}
      {listo && estado.filas.length > 0 && (
        <ul className="flex flex-col gap-2">
          {estado.filas.map((f, i) => (
            <li key={`${f.en}:${i}`} className="flex gap-2">
              <span className="mt-1.5 h-2 w-2 flex-none rounded-full bg-slate-400" aria-hidden="true" />
              <span className="min-w-0 leading-snug">
                <span className="block text-[13px] font-semibold text-slate-800">{f.texto}</span>
                <span className="block text-xs text-slate-500">{fechaCorta(f.en)} · {f.usuario}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
