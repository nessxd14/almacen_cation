// Registro de trabajo sin terminar (formularios con cambios, colas sin enviar,
// operaciones en curso). El aviso de versión nueva lo consulta para no dejar
// recargar la página mientras haya algo que se perdería.
import { useEffect, useId, useSyncExternalStore } from "react";

const activos = new Set();
const oyentes = new Set();

function avisar() {
  for (const oyente of oyentes) oyente();
}

export function marcarTrabajo(clave, activo) {
  const antes = activos.has(clave);
  if (activo) activos.add(clave);
  else activos.delete(clave);
  if (antes !== Boolean(activo)) avisar();
}

export const hayTrabajoEnCurso = () => activos.size > 0;

function suscribir(oyente) {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

export function useHayTrabajoEnCurso() {
  return useSyncExternalStore(suscribir, hayTrabajoEnCurso, () => false);
}

// Marca trabajo en curso mientras `activo` sea true y el componente esté montado.
export function useTrabajoEnCurso(activo) {
  const clave = useId();
  useEffect(() => {
    marcarTrabajo(clave, activo);
    return () => marcarTrabajo(clave, false);
  }, [clave, activo]);
}
