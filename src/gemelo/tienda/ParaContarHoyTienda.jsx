import { useEffect, useState } from "react";
import { ArrowRight, Box, ChevronRight, ClipboardCheck } from "lucide-react";
import ImagenProducto from "../../ImagenProducto";
import { textoAntiguedad } from "../../lib/gemelo";
import { rpcTienda } from "../../lib/tienda";
import { Boton } from "../ui";

const MOTIVO = {
  sin_conteo: "Sin conteo",
  movimientos: "Movimientos posteriores",
};

export default function ParaContarHoyTienda({ version, ocupado, onAbrir }) {
  const [resultado, setResultado] = useState(null);
  useEffect(() => {
    let vigente = true;
    rpcTienda("tienda_conteo_hoy", { p_limite: 3 })
      .then(datos => {
        if (vigente) setResultado({ version, datos: Array.isArray(datos?.lugares) ? datos : null });
      })
      .catch(() => { if (vigente) setResultado({ version, datos: null }); });
    return () => { vigente = false; };
  }, [version]);

  const cargando = resultado?.version !== version;
  const datos = cargando ? null : resultado.datos;
  return <section aria-label="Para contar hoy" className="gd-conteos-hoy">
    <div className="gd-conteos-hoy-cabecera">
      <h2>Para contar hoy</h2>
      <button type="button" disabled={ocupado} onClick={() => onAbrir({})}>Ver todo <ArrowRight size={15}/></button>
    </div>
    {cargando ? <p role="status">Cargando sugerencias…</p>
      : !datos ? <p>Las sugerencias están disponibles dentro de Conteo.</p>
      : !datos.pendientes ? <p>No tienes conteos pendientes en tus lugares.</p>
      : <>
        <ul>
          {datos.lugares.map(l => <li key={l.asignacion_id}>
            <button type="button" disabled={ocupado} onClick={() => onAbrir({ asignacionId: l.asignacion_id })}>
              <span aria-hidden="true" className="gd-conteo-miniatura">
                {l.imagen_miniatura_url ? <ImagenProducto url={l.imagen_miniatura_url} nombre=""
                  className="h-full w-full rounded-lg !object-contain"/> : <Box size={21}/>}
              </span>
              <span className="min-w-0 flex-1">
                <strong>{l.nombre}</strong>
                <small>{l.codigo} · {MOTIVO[l.motivo] ?? textoAntiguedad(l.contado_en)}</small>
              </span>
              <ChevronRight size={15} aria-hidden="true"/>
            </button>
          </li>)}
        </ul>
        <Boton tono="primario" className="mt-3 w-full" disabled={ocupado} onClick={() => onAbrir({ sugeridos: true })}>
          <ClipboardCheck size={16}/>Iniciar conteo ({datos.pendientes})
        </Boton>
      </>}
  </section>;
}
