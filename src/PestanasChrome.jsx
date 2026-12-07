import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./pestanas.css";

const sinMovimiento = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

// Pestañas estilo Chrome. La forma blanca se desliza bajo la activa: se mide
// con refs (nada de anchos fijos) y se vuelve a medir si cambia el tamaño.
// pestanas: [{ id, label, labelCompleto, icon, badge, error, sinGuardar }]
export default function PestanasChrome({ pestanas, activa, onCambiar, idBase = "pc", etiqueta = "Secciones" }) {
  const listaRef = useRef(null);
  const botones = useRef(new Map());
  const [forma, setForma] = useState(null);
  const [reducido] = useState(sinMovimiento);
  const [medida, setMedida] = useState(0);

  useEffect(() => {
    const remedir = () => setMedida((n) => n + 1);
    globalThis.addEventListener("resize", remedir);
    const observador = globalThis.ResizeObserver ? new ResizeObserver(remedir) : null;
    if (observador) botones.current.forEach((b) => observador.observe(b));
    return () => {
      globalThis.removeEventListener("resize", remedir);
      observador?.disconnect();
    };
  }, [pestanas.length]);

  useLayoutEffect(() => {
    const boton = botones.current.get(activa);
    if (!boton) return;
    const x = boton.offsetLeft;
    const ancho = boton.offsetWidth;
    setForma((f) => (f && f.x === x && f.ancho === ancho ? f : { x, ancho }));
  }, [activa, medida, pestanas]);

  // En el teléfono la tira se desplaza: la activa siempre queda a la vista.
  useEffect(() => {
    const lista = listaRef.current;
    const boton = botones.current.get(activa);
    if (!lista || !boton || lista.scrollWidth <= lista.clientWidth) return;
    const izquierda = boton.offsetLeft - 12;
    const derecha = boton.offsetLeft + boton.offsetWidth + 12 - lista.clientWidth;
    const destino = lista.scrollLeft > izquierda ? izquierda : lista.scrollLeft < derecha ? derecha : null;
    if (destino != null) lista.scrollTo?.({ left: destino, behavior: reducido ? "auto" : "smooth" });
  }, [activa, medida, reducido]);

  const indice = pestanas.findIndex((p) => p.id === activa);

  function alTeclear(e) {
    const n = pestanas.length;
    const destino = { ArrowRight: (indice + 1) % n, ArrowLeft: (indice - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (destino === undefined) return;
    e.preventDefault();
    const { id } = pestanas[destino];
    onCambiar(id);
    botones.current.get(id)?.focus();
  }

  return (
    <div className={`pc-banda${reducido ? " pc-sin-movimiento" : ""}`}>
      <div ref={listaRef} className="pc-lista" role="tablist" aria-label={etiqueta} onKeyDown={alTeclear}>
        {forma && <span aria-hidden="true" className="pc-forma" style={{ width: forma.ancho, transform: `translateX(${forma.x}px)` }} />}
        {pestanas.map((p, i) => {
          const seleccionada = p.id === activa;
          const Icono = p.icon;
          return (
            <button key={p.id} type="button" role="tab" className="pc-pestana"
              ref={(el) => { if (el) botones.current.set(p.id, el); else botones.current.delete(p.id); }}
              id={`${idBase}-pestana-${p.id}`} aria-controls={`${idBase}-panel-${p.id}`}
              aria-selected={seleccionada} tabIndex={seleccionada ? 0 : -1}
              title={p.labelCompleto || p.label} onClick={() => onCambiar(p.id)}>
              <span aria-hidden="true" className="pc-separador" data-oculto={i === 0 || seleccionada || i === indice + 1} />
              {Icono && <Icono size={15} aria-hidden="true" />}
              <span className="pc-texto">{p.label}</span>
              {p.badge > 0 && <span key={p.badge} className="pc-badge">{p.badge}</span>}
              {p.error && <span className="pc-punto pc-punto-error" role="img" aria-label="Hay un error" />}
              {!p.error && p.sinGuardar && <span className="pc-punto pc-punto-pendiente" role="img" aria-label="Cambios sin guardar" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Los paneles quedan montados y ocultos: no se pierde lo escrito al cambiar.
export function PanelPestana({ id, activa, direccion, idBase = "pc", className = "", children }) {
  const visible = id === activa;
  const entrada = visible && direccion ? ` pc-desde-${direccion}` : "";
  return (
    <div role="tabpanel" id={`${idBase}-panel-${id}`} aria-labelledby={`${idBase}-pestana-${id}`}
      hidden={!visible} className={`pc-panel${entrada} ${className}`}>
      {children}
    </div>
  );
}
