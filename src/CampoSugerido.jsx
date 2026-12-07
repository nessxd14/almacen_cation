import { useEffect, useState } from "react";
import "./sugerencias.css";

// Sugerencia en el mismo lugar del campo, nunca en una ventana.
// - Campo vacío: valor fantasma + tecla Tab.
// - Campo con texto: fila «Sugerido … Tab usar» debajo.
// Tab acepta solo mientras el texto sigue como estaba; escribir o Esc descartan.
//
// children: ({ placeholder, className, onKeyDown }) => el input.
export default function CampoSugerido({ value, sugerencia, estado, onAceptar, onDescartar, children, placeholder = "" }) {
  const valorSugerido = sugerencia?.valor || "";
  // Texto que había cuando llegó esta sugerencia.
  const [base, setBase] = useState({ sugerido: valorSugerido, texto: value });
  const [pulso, setPulso] = useState(false);
  const [conEsc, setConEsc] = useState(null); // valor descartado con Esc
  if (base.sugerido !== valorSugerido) setBase({ sugerido: valorSugerido, texto: value });

  const visible = Boolean(valorSugerido) && conEsc !== valorSugerido && value === base.texto && value !== valorSugerido;
  const fantasma = visible && !value;

  const aceptar = () => {
    setPulso(true);
    onAceptar(valorSugerido);
  };

  function alTeclear(e) {
    if (!visible) return;
    if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); aceptar(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setConEsc(valorSugerido); onDescartar?.(); }
  }

  // Escribir por encima descarta la sugerencia (no vuelve aunque se borre).
  const pisada = Boolean(valorSugerido) && value !== base.texto && value !== valorSugerido;
  useEffect(() => {
    if (pisada) onDescartar?.();
  }, [pisada, onDescartar]);

  return (
    <div className="cs-campo">
      <div className={`cs-control${pulso ? " cs-aceptado" : ""}`} onAnimationEnd={() => setPulso(false)}>
        {children({
          placeholder: fantasma ? valorSugerido : placeholder,
          className: fantasma ? "cs-fantasma" : "",
          onKeyDown: alTeclear,
        })}
        {fantasma && (
          <button type="button" className="cs-usar-fantasma" tabIndex={-1} onClick={aceptar}
            aria-label={`Usar la sugerencia: ${valorSugerido}`}><kbd>Tab</kbd></button>
        )}
      </div>
      {visible && !fantasma && (
        <button type="button" className="cs-fila" onClick={aceptar} title={sugerencia.motivo}>
          <span className="cs-pastilla">Sugerido</span>
          <span className="cs-valor">{valorSugerido}</span>
          <kbd>Tab</kbd><span className="cs-usar">usar</span>
        </button>
      )}
      {visible && sugerencia.origen === "ia" && sugerencia.motivo && <p className="cs-nota">{sugerencia.motivo}</p>}
      {estado === "cargando" && <div className="cs-cargando" role="status">Buscando…</div>}
      {estado === "error" && <p className="cs-nota" role="status">Sin sugerencias por ahora. Podés seguir cargando como siempre.</p>}
    </div>
  );
}
