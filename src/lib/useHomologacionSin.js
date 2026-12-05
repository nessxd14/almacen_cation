import { useCallback, useEffect, useState } from "react";
import { cargarCatalogos, cargarProductoSin } from "./homologacionSin";

// Homologación de un producto para las vistas de lectura (editor y detalle).
// `datos` queda null mientras carga o si falla: esas vistas siguen funcionando igual.
export function useHomologacionSin(productoId, revision = 0) {
  const [estado, setEstado] = useState({ id: null, datos: null, error: null });
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    let vigente = true;
    Promise.all([cargarCatalogos(), cargarProductoSin(productoId)])
      .then(([catalogos, p]) => {
        if (!vigente) return;
        if (!catalogos?.defaults || !p.producto) throw new Error("Homologación SIN no disponible");
        setEstado({ id: productoId, datos: { catalogos, ...p }, error: null });
      })
      .catch((error) => { if (vigente) setEstado({ id: productoId, datos: null, error }); });
    return () => { vigente = false; };
  }, [productoId, revision, vuelta]);
  const recargar = useCallback(() => setVuelta((v) => v + 1), []);
  const actual = estado.id === productoId;
  return { datos: actual ? estado.datos : null, error: actual ? estado.error : null, recargar };
}
