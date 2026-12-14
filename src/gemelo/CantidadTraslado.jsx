import { useState } from "react";
import { conUnidad } from "../lib/gemelo";
import { Boton } from "./ui";

export default function CantidadTraslado({ nombre, saldo, unidad, origen, destino, ocupado, onMover, onCancelar, accion = "Mover", textoCancelar = "Cancelar" }) {
  const [texto, setTexto] = useState(String(saldo));
  const [soloAsignar, setSoloAsignar] = useState(false);
  const cantidad = Number(texto);
  const valida = texto !== "" && Number.isFinite(cantidad)
    && (cantidad === saldo || (cantidad > 0 && cantidad < saldo));

  return <div className="flex flex-col gap-3" aria-label="Confirmar destino">
    <p className="text-sm">¿{accion} {nombre} ({conUnidad(saldo, unidad)}){origen && ` desde ${origen}`} a {destino}?</p>
    {saldo > 0 && <label className="grid gap-1 text-sm">Unidades a colocar
      <input value={texto} min="0" max={saldo} step="any" type="number" inputMode="decimal"
        disabled={ocupado || soloAsignar} onChange={e => setTexto(e.target.value)}
        className="h-11 rounded-lg border border-slate-300 px-3"/>
    </label>}
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={soloAsignar} disabled={ocupado}
        onChange={e => setSoloAsignar(e.target.checked)}/>Solo asignar · 0 unidades
    </label>
    <p className="text-xs text-slate-600">La cantidad restante se conserva en origen.</p>
    <div className="flex flex-wrap gap-2">
      <Boton tono="primario" disabled={ocupado || (!valida && !soloAsignar)}
        onClick={() => onMover(soloAsignar ? 0 : cantidad, soloAsignar)}>
        {soloAsignar ? "Asignar destino" : accion}
      </Boton>
      <Boton disabled={ocupado} onClick={onCancelar}>{textoCancelar}</Boton>
    </div>
  </div>;
}
