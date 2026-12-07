import { useCallback, useEffect, useRef, useState } from "react";

// Pestaña activa, dirección de entrada del panel, pestañas ya visitadas (para
// cargar contenido recién al abrirlas) y salto a un campo con error.
export function usePestanas(ids, inicial = ids[0]) {
  const [estado, setEstado] = useState({ activa: inicial, direccion: null, visitadas: new Set([inicial]) });
  const [error, setError] = useState(null); // { pestana, campo }
  const foco = useRef(null);
  const idsRef = useRef(ids);
  useEffect(() => { idsRef.current = ids; });

  const cambiar = useCallback((id) => {
    setEstado((e) => {
      if (e.activa === id) return e;
      const orden = idsRef.current;
      return {
        activa: id,
        direccion: orden.indexOf(id) > orden.indexOf(e.activa) ? "derecha" : "izquierda",
        visitadas: new Set(e.visitadas).add(id),
      };
    });
  }, []);

  const marcarError = useCallback((pestana, campo) => {
    setError({ pestana, campo });
    foco.current = campo;
    cambiar(pestana);
  }, [cambiar]);

  const limpiarError = useCallback(() => setError(null), []);

  const reiniciar = useCallback(() => {
    setError(null);
    setEstado({ activa: inicial, direccion: null, visitadas: new Set([inicial]) });
  }, [inicial]);

  // El campo recién se puede enfocar cuando su panel ya no está oculto.
  useEffect(() => {
    if (!foco.current) return;
    document.getElementById(foco.current)?.focus();
    foco.current = null;
  });

  // Si cambia el juego de pestañas (producto ↔ libro) y la activa desaparece.
  const activa = ids.includes(estado.activa) ? estado.activa : ids[0];

  return { activa, direccion: estado.direccion, visitadas: estado.visitadas, cambiar, error, marcarError, limpiarError, reiniciar };
}
