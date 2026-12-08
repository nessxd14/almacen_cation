import { Box } from "lucide-react";
import { ROLES_GEMELO } from "../lib/gemelo";

// Enlace simple (recarga la app): la pestaña y el documento viajan en la URL.
export default function VerEnGemelo({ usuario, tipo, id, className = "" }) {
  if (!ROLES_GEMELO.includes(usuario?.rol) || !id) return null;
  return (
    <a className={`inline-flex items-center gap-1.5 ${className}`} href={`/?tab=gemelo&ver=${tipo}-${id}`}>
      <Box size={17} aria-hidden="true" />Ver en el gemelo
    </a>
  );
}
