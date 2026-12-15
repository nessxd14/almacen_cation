import { TAMANOS, abreviaturaUnidad, cantidad, conUnidad, tamanoDe, textoAntiguedad } from "../lib/gemelo";

export default function Caja({ caja, codigo, compacto, seleccionada, moviendo, resaltada, edad, marca, retraso = 0, mostrarCantidad = true, onClick }) {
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
      <svg className="gd-carton" viewBox="0 0 42 36" aria-hidden="true">
        <path d="M2 7 12 1H40L30 7Z" fill="#fce0ad"/>
        <path d="M30 7 40 1V28L30 35Z" fill="#b17540"/>
        <path d="M2 7H30V35H2Z" fill="#e4af72"/>
        <path d="M13 7 23 1H29L19 7V16L16 15 13 16Z" fill="#fff1c8"/>
        <rect x="6" y="21" width="13" height="9" rx="1" fill="white"/>
        <path d="M8 24H17M8 27H13" stroke="#74839a" strokeWidth="1.4"/>
        <path d="M23 30v-4m4 4v-4" stroke="#9b602c" strokeWidth="1.5"/>
      </svg>
      {mostrarCantidad && <span className={`gemelo-etiqueta ${caja.tipo === "libro" ? "is-libro" : ""}`}>
        <span className="gemelo-numero" style={{ fontSize: letra }}>{texto} {abreviaturaUnidad(caja.unidad_base)}</span>
      </span>}
      {caja.conteo_pendiente && <span className="gemelo-punto" aria-hidden="true" />}
      {principal && <span className="gemelo-estrella" aria-hidden="true">★</span>}
      {marca && <span className="gemelo-linea" aria-hidden="true">
        {marca.length > 2 ? `${marca[0]} +${marca.length - 1}` : marca.join(", ")}
      </span>}
    </button>
  );
}
