import ResumenRanura from "./ResumenRanura";
import { sample } from "./isometrico/contenido";
import { diasDesde } from "../lib/gemelo";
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

  const grupo = ranura.cajas.map(producto => {
    const marca = filtro.pedido?.get(`${ranura.ubicacion_id}:${producto.producto_id}`);
    return {
      producto, marca, match: filtro.pedido ? marca != null : resalte(producto, filtro),
      alert: Boolean(producto.conteo_pendiente), days: diasDesde(producto.ultimo_conteo_en) ?? Infinity,
    };
  });
  const { visible } = sample(grupo, filtro.antiguedad ? "age" : "normal");
  return (
    <div className={clases} data-ranura-gemelo={ranura.ubicacion_id} data-compartida={grupo.length > 1 ? '' : undefined} style={{ minHeight: compacto ? 74 : 108 }}>
      <ResumenRanura codigo={ranura.codigo} bloqueo={ranura.bloqueo_motivo} total={grupo.length} visibles={grupo.length}
        destino={moviendo && "Soltar aquí"} onAbrir={e => onRanura(ranura, e)}/>
      {grupo.length > 0 && <div className="gd-cajas-ranura" data-cantidad={Math.min(grupo.length, 4)}>
      {visible.map(({producto: caja, marca, match}, i) => {
        return (
          <Caja key={caja.producto_id} caja={caja} codigo={ranura.codigo} compacto={compacto} retraso={i * 70} mostrarCantidad={grupo.length === 1}
            seleccionada={seleccion?.ubicacionId === ranura.ubicacion_id && seleccion.productoId === caja.producto_id}
            moviendo={moviendo?.origen === ranura.ubicacion_id && moviendo.productoId === caja.producto_id}
            resaltada={match}
            marca={marca} edad={filtro.antiguedad ? nivelAntiguedad(caja.ultimo_conteo_en) : null}
            onClick={(e) => (moviendo ? onRanura(ranura, e) : onCaja(ranura, caja, e))} />
        );
      })}
      {grupo.length > visible.length && <button type="button" className="gd-cajas-extra" aria-label={`Ver ${grupo.length - visible.length} cajas más en ${ranura.codigo}`} onClick={e => onRanura(ranura, e)}>+{grupo.length - visible.length}</button>}
      </div>}
      {grupo.length > 1 && <span className="gd-cajas-total">{grupo.length} cajas</span>}
    </div>
  );
}
