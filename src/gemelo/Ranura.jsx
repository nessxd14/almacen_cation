import Caja from "./Caja";
import { nivelAntiguedad, resalte } from "../lib/gemelo";

export default function Ranura({ ranura, compacto, seleccion, moviendo, filtro, onRanura, onCaja }) {
  const seleccionada = seleccion?.ubicacionId === ranura.ubicacion_id && seleccion.productoId == null;
  const clases = [
    "gemelo-ranura",
    ranura.cajas.length === 0 && "is-vacia",
    seleccionada && "is-seleccionada",
    moviendo && !ranura.bloqueo_motivo && "is-destino",
    ranura.bloqueo_motivo && "is-bloqueada",
  ].filter(Boolean).join(" ");

  return (
    <div className={clases} style={{ minHeight: compacto ? 74 : 108 }}>
      {ranura.cajas.map((caja, i) => {
        const marca = filtro.pedido?.get(`${ranura.ubicacion_id}:${caja.producto_id}`);
        return (
          <Caja key={caja.producto_id} caja={caja} codigo={ranura.codigo} compacto={compacto} retraso={i * 70}
            seleccionada={seleccion?.ubicacionId === ranura.ubicacion_id && seleccion.productoId === caja.producto_id}
            moviendo={moviendo?.origen === ranura.ubicacion_id && moviendo.productoId === caja.producto_id}
            resaltada={filtro.pedido ? marca != null : resalte(caja, filtro)}
            marca={marca} edad={filtro.antiguedad ? nivelAntiguedad(caja.ultimo_conteo_en) : null}
            onClick={(e) => (moviendo ? onRanura(ranura, e) : onCaja(ranura, caja, e))} />
        );
      })}
      <button type="button" className="gemelo-hueco" aria-label={`Ranura ${ranura.codigo}`} onClick={(e) => onRanura(ranura, e)}>
        <span className="font-semibold">{ranura.ranura}</span>
        {ranura.bloqueo_motivo
          ? <span className="gemelo-bloqueo">Bloqueada · {ranura.bloqueo_motivo}</span>
          : moviendo && <span>Soltar aquí</span>}
      </button>
    </div>
  );
}
