import { useEffect, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { Boton, Rotulo } from "./ui";
import { COLOR_ANTIGUEDAD, nivelAntiguedad, plural, rpc, textoAntiguedad } from "../lib/gemelo";

// zonaId null = todos los almacenes (modo celular).
export default function ParaContarHoy({ zonaId, limite = 6, version, onElegir, onIniciar }) {
  const [datos, setDatos] = useState(null);

  useEffect(() => {
    let vigente = true;
    rpc("gemelo_contar_hoy", { p_zona_id: zonaId, p_limit: limite })
      .then((d) => { if (vigente) setDatos({ zonaId, cajas: d?.cajas || [], atrasadas: d?.atrasadas || 0 }); })
      .catch(() => { if (vigente) setDatos(null); }); // Es una ayuda: sin ella el resto sigue igual.
    return () => { vigente = false; };
  }, [zonaId, limite, version]);

  if (!datos || datos.zonaId !== zonaId || datos.cajas.length === 0) return null;
  return (
    <section aria-label="Para contar hoy">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <Rotulo>Para contar hoy</Rotulo>
        <span className="text-xs font-semibold text-red-700">{plural(datos.atrasadas, "atrasada", "atrasadas")}</span>
      </div>
      <ul className="flex flex-col gap-1.5">
        {datos.cajas.map((c) => (
          <li key={`${c.ubicacion_id}:${c.producto_id}`}>
            <button type="button" onClick={() => onElegir(c)}
              className="flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-left">
              <span className="gemelo-numero flex-none rounded-lg bg-slate-100 px-2 py-1 text-xs">{c.codigo}</span>
              <span className="min-w-0 flex-1 text-[13px] font-medium">{c.nombre}</span>
              <span className={`flex-none text-xs font-semibold ${COLOR_ANTIGUEDAD[nivelAntiguedad(c.ultimo_conteo_en)]}`}>
                {textoAntiguedad(c.ultimo_conteo_en)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {onIniciar && <Boton className="mt-3 w-full" tono="primario" onClick={() => onIniciar(datos.cajas)}><ClipboardCheck size={16}/>Iniciar conteo ({datos.cajas.length})</Boton>}
    </section>
  );
}
