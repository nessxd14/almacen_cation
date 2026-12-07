import { claveEtiqueta, textoEtiqueta, SIN_ETIQUETA } from "./lib/etiquetaInterna";
import { ICONOS_ETIQUETA } from "./lib/iconosEtiqueta";

// Chip neutro (sin color por etiqueta: el brillo de la tarjeta ya usa color
// para el stock). Sin etiqueta: solo el texto.
export default function EtiquetaInternaChip({ producto, retraso }) {
  const clave = claveEtiqueta(producto);
  const estilo = retraso == null ? undefined : { animationDelay: `${retraso}ms` };
  if (clave === SIN_ETIQUETA) return <span className="etiqueta-interna-vacia" style={estilo}>Sin etiqueta</span>;
  const Icono = ICONOS_ETIQUETA[clave];
  const texto = textoEtiqueta(clave, producto.temporada);
  return (
    <span className="etiqueta-interna-chip" style={estilo} title={texto}>
      <Icono size={11} aria-hidden="true" /><span>{texto}</span>
    </span>
  );
}
