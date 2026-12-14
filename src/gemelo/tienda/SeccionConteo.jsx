import { lazy, Suspense } from "react";
import { useUsuarioActual } from "../../lib/useAuth";
import { BotonActividad } from "../ActividadSesion";
import { Boton } from "../ui";

const ConteoMuebles = lazy(() => import("../../ConteoMuebles"));

export default function SeccionConteo({ selector, onVolver, entrada, fullscreen }) {
  const usuario = useUsuarioActual();
  const supervision = ["admin", "gerente", "almacenero"].includes(usuario?.rol);
  return <div className="gemelo flex flex-col gap-4">
    <header className="gemelo-panel flex flex-wrap items-center gap-3 p-3">
      {selector}<Boton onClick={onVolver}>Volver a Tienda</Boton><h1>{entrada?.lugar ? "Conteo de exhibición" : "Conteo"}</h1>
      <div className="ml-auto flex items-center gap-1"><BotonActividad compacto />{fullscreen}</div>
    </header>
    <div className="gemelo-panel p-4">
      <Suspense fallback={<p role="status">Cargando conteo...</p>}>
        <ConteoMuebles buscable sugerencias editable={["admin", "reponedor"].includes(usuario?.rol)}
          supervision={supervision} productoId={entrada?.productoId} entrada={entrada} />
      </Suspense>
    </div>
  </div>;
}
