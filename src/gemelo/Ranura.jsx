import Caja from "./Caja";
import { resalte } from "../lib/gemelo";

export default function Ranura({ ranura, compacto, seleccion, moviendo, filtro, onRanura, onCaja }) {
  const seleccionada = seleccion?.ubicacionId === ranura.ubicacion_id && seleccion.productoId == null;
  const clases = [
    "gemelo-ranura",
    ranura.cajas.length === 0 && "is-vacia",
    seleccionada && "is-seleccionada",
    moviendo && "is-destino",
  ].filter(Boolean).join(" ");

  return (
    <div className={clases} style={{ minHeight: compacto ? 74 : 108 }}>
      {ranura.cajas.map((caja, i) => (
        <Caja key={caja.producto_id} caja={caja} codigo={ranura.codigo} compacto={compacto} retraso={i * 70}
          seleccionada={seleccion?.ubicacionId === ranura.ubicacion_id && seleccion.productoId === caja.producto_id}
          moviendo={moviendo?.origen === ranura.ubicacion_id && moviendo.productoId === caja.producto_id}
          resaltada={resalte(caja, filtro)}
          onClick={() => (moviendo ? onRanura(ranura) : onCaja(ranura, caja))} />
      ))}
      <button type="button" className="gemelo-hueco" aria-label={`Ranura ${ranura.codigo}`} onClick={() => onRanura(ranura)}>
        <span className="font-semibold">{ranura.ranura}</span>
        {moviendo && <span>Soltar aquí</span>}
      </button>
    </div>
  );
}
