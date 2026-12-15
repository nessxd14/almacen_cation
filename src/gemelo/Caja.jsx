import { TAMANOS, cantidad, conUnidad, tamanoDe, textoAntiguedad } from "../lib/gemelo";

export default function Caja({ caja, codigo, compacto, seleccionada, moviendo, resaltada, edad, marca, retraso = 0, onClick }) {
  const { ancho, alto } = TAMANOS[tamanoDe(caja)];
  const escala = compacto ? 0.68 : 1;
  const texto = cantidad(caja.cantidad_base);
  const principal = caja.es_principal && caja.lugares > 1;
  const etiqueta = [
    `${caja.nombre}, ${conUnidad(caja.cantidad_base, caja.unidad_base)}, ubicación ${codigo}`,
    principal && "ubicación principal",
    edad && textoAntiguedad(caja.ultimo_conteo_en).toLowerCase(),
    marca && `${marca.length === 1 ? "línea" : "líneas"} ${marca.join(", ")} del pedido`,
  ].filter(Boolean).join(", ");
  const clases = [
    "gemelo-carton gemelo-caja",
    seleccionada && "is-seleccionada",
    moviendo && "is-moviendo",
    !seleccionada && !moviendo && resaltada === true && "is-hallada",
    resaltada === false && !seleccionada && !moviendo && "is-atenuada",
    edad && `is-edad is-edad-${edad}`,
    marca && "is-pedido",
  ].filter(Boolean).join(" ");
  const letra = Math.max(9, Math.round((alto > 30 ? 17 : 13) * escala) - Math.max(0, texto.length - 4) * 2);

  return (
    <button type="button" className={clases} title={etiqueta} aria-label={etiqueta} aria-pressed={seleccionada || undefined}
      style={{ width: `${ancho}%`, height: Math.round(alto * escala), animationDelay: `${retraso}ms` }} onClick={onClick}>
      <svg className="gd-carton" viewBox="0 0 30 34" aria-hidden="true">
        <path fill="#f5cf99" d="M1 8 15 1l14 7-14 7Z"/>
        <path fill="#c58b4d" d="M1 8v18l14 7V15Z"/>
        <path fill="#9d6437" d="M29 8v18l-14 7V15Z"/>
        <path fill="#ffe7bd" d="m9 4 14 7-4 2L5 6Zm10 9 4-2v7l-4 2Z"/>
        <path fill="#fff5e8" d="m3 19 8 4v5l-8-4Z"/>
        <path stroke="#ad7f56" d="m4 22 5 2"/>
      </svg>
      <span className={`gemelo-etiqueta ${caja.tipo === "libro" ? "is-libro" : ""}`}>
        <span className="gd-nombre-caja" aria-hidden="true">{caja.nombre}</span>
        <span className="gemelo-numero truncate" style={{ fontSize: letra }}>{texto}</span>
      </span>
      {caja.conteo_pendiente && <span className="gemelo-punto" aria-hidden="true" />}
      {principal && <span className="gemelo-estrella" aria-hidden="true">★</span>}
      {marca && <span className="gemelo-linea" aria-hidden="true">
        {marca.length > 2 ? `${marca[0]} +${marca.length - 1}` : marca.join(", ")}
      </span>}
    </button>
  );
}
