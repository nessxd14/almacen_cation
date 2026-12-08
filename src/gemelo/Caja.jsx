import { TAMANOS, cantidad, conUnidad, tamanoDe } from "../lib/gemelo";

export default function Caja({ caja, codigo, compacto, seleccionada, moviendo, resaltada, retraso = 0, onClick }) {
  const { ancho, alto } = TAMANOS[tamanoDe(caja)];
  const escala = compacto ? 0.68 : 1;
  const texto = cantidad(caja.cantidad_base);
  const etiqueta = `${caja.nombre}, ${conUnidad(caja.cantidad_base, caja.unidad_base)}, ubicación ${codigo}`;
  const clases = [
    "gemelo-carton gemelo-caja",
    seleccionada && "is-seleccionada",
    moviendo && "is-moviendo",
    !seleccionada && !moviendo && resaltada === true && "is-hallada",
    resaltada === false && !seleccionada && !moviendo && "is-atenuada",
  ].filter(Boolean).join(" ");
  const letra = Math.max(9, Math.round((alto > 30 ? 17 : 13) * escala) - Math.max(0, texto.length - 4) * 2);

  return (
    <button type="button" className={clases} title={etiqueta} aria-label={etiqueta} aria-pressed={seleccionada || undefined}
      style={{ width: `${ancho}%`, height: Math.round(alto * escala), animationDelay: `${retraso}ms` }} onClick={onClick}>
      <span className={`gemelo-etiqueta ${caja.tipo === "libro" ? "is-libro" : ""}`}>
        <span className="gemelo-numero truncate" style={{ fontSize: letra }}>{texto}</span>
      </span>
      {caja.conteo_pendiente && <span className="gemelo-punto" aria-hidden="true" />}
    </button>
  );
}
