import { useEffect, useRef } from "react";

export default function Menu({ titulo, etiqueta, descripcion, children, clase = "" }) {
  const ref = useRef(null);
  useEffect(() => {
    const nodo = ref.current;
    function fuera(e) {
      if (nodo.open && !nodo.contains(e.target)) nodo.open = false;
    }
    function escape(e) {
      if (nodo.open && e.key === "Escape") {
        e.preventDefault();
        nodo.open = false;
        nodo.querySelector("summary").focus();
      }
    }
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("focusin", fuera);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("focusin", fuera);
      document.removeEventListener("keydown", escape, true);
    };
  }, []);
  return <details ref={ref} className={"gd-menu " + clase}>
    <summary aria-label={etiqueta} aria-description={descripcion} title={descripcion ?? etiqueta}>{titulo}</summary>
    <div className="gd-opciones" onClick={e => {
      if (e.target.closest("button") && !e.target.closest("[data-mantener]")) ref.current.open = false;
    }}>{children}</div>
  </details>;
}
