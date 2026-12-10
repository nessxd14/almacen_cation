// Small pill shown only when the local catalog has not synced for more than 30 minutes.
// Screens keep working with the local data; the next trigger retries on its own.
import { useEffect } from "react";
import { CloudOff } from "lucide-react";
import { detenerDisparadoresCatalogo, iniciarCatalogoLocal, notificarCambioCatalogo, useEstadoCatalogo } from "./lib/catalogo";

export default function AvisoCatalogoDesactualizado() {
  useEffect(() => {
    iniciarCatalogoLocal();
    return detenerDisparadoresCatalogo;
  }, []);
  const { estado, desactualizado } = useEstadoCatalogo();
  if (!desactualizado) return null;
  return (
    <button type="button" role="status" onClick={() => void notificarCambioCatalogo()} disabled={estado?.sincronizando}
      title="Los productos y ubicaciones mostrados pueden no incluir los últimos cambios. Toca para reintentar."
      className="fixed bottom-3 left-3 z-[999] flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-medium text-amber-900 shadow print:hidden disabled:opacity-60">
      <CloudOff size={13} aria-hidden="true" />
      {estado?.sincronizando ? "Actualizando catálogo…" : "Catálogo desactualizado"}
    </button>
  );
}
