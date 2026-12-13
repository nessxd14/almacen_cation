import { AlertTriangle } from "lucide-react";
import { Boton } from "./ui";
import { fechaCorta, plural, resumenMueble } from "../lib/gemelo";

export default function BorradoPendiente({ zona, esAdmin, esGerente, ocupado, onBorrado }) {
  if (zona?.estado !== "borrado_pendiente") return null;
  const cajas = zona.muebles.reduce((s, m) => s + resumenMueble(m).cajas, 0);
  return (
    <div className="gemelo-aparecer mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-orange-200 bg-orange-50 p-3">
      <AlertTriangle size={20} className="text-orange-700" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-64">
        <div className="text-sm font-bold text-orange-800">Borrado pendiente de aprobación del gerente</div>
        <div className="mt-0.5 text-[13px] text-orange-900">
          El admin solicitó borrar {zona.codigo} ({fechaCorta(zona.solicitado_en)}). Al aprobarse se eliminan sus{" "}
          {plural(zona.muebles.length, "mueble", "muebles")} y sus {plural(cajas, "caja pasa", "cajas pasan")} a Por ubicar: el stock no se pierde.
        </div>
      </div>
      {esGerente && (
        <div className="flex gap-2">
          <Boton tono="rojo" disabled={ocupado} onClick={() => onBorrado("aprobar")}>Aprobar borrado</Boton>
          <Boton disabled={ocupado} onClick={() => onBorrado("rechazar")}>Rechazar</Boton>
        </div>
      )}
      {esAdmin && <Boton disabled={ocupado} onClick={() => onBorrado("cancelar")}>Cancelar solicitud</Boton>}
    </div>
  );
}
