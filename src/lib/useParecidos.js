import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../supabaseClient";

export const DEMORA_PARECIDOS = 400;
const claveDe = (nombre, tipo) => `${tipo}:${nombre.trim().toLowerCase()}`;

// productos_parecidos al salir del campo nombre (≥ 4 letras). El resultado
// solo vale para el nombre y tipo con que se pidió. Un fallo no bloquea nada.
export function useParecidos(nombre, tipo) {
  const [estado, setEstado] = useState({ clave: null, fase: "nada", filas: [] });
  const reloj = useRef(null);
  const turno = useRef(0);

  useEffect(() => () => { clearTimeout(reloj.current); turno.current += 1; }, []);

  const buscar = useCallback((texto, tipoBuscado) => {
    clearTimeout(reloj.current);
    const limpio = texto.trim();
    if (limpio.length < 4) return;
    const clave = claveDe(limpio, tipoBuscado);
    reloj.current = setTimeout(async () => {
      const miTurno = ++turno.current;
      setEstado({ clave, fase: "cargando", filas: [] });
      let filas = [];
      let fase = "lista";
      try {
        const { data, error } = await supabase.rpc("productos_parecidos", { p_nombre: limpio, p_tipo: tipoBuscado });
        if (error) throw error;
        filas = data || [];
      } catch {
        fase = "error";
      }
      if (turno.current === miTurno) setEstado({ clave, fase, filas });
    }, DEMORA_PARECIDOS);
  }, []);

  const vigente = estado.clave === claveDe(nombre, tipo);
  return { fase: vigente ? estado.fase : "nada", filas: vigente ? estado.filas : [], buscar };
}
