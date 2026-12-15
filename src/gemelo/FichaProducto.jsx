import { useEffect, useState } from "react";
import { Box, Camera, LoaderCircle, X } from "lucide-react";
import CatalogDialog from "../CatalogDialog";
import ImagenProducto from "../ImagenProducto";
import { Boton, Dato, Rotulo } from "./ui";
import { subirImagenProducto, tipoImagenValido } from "../lib/imagenProducto";
import { etiquetaUbicacion } from "../lib/ubicacionTexto";
import { cantidad, completo, conUnidad, nombreUnidad, plural, tamanoDe } from "../lib/gemelo";

const codigoLugar = (l) => (l.tipo === "ranura" ? completo(l.zona, l.codigo) : l.tipo === "por_ubicar" ? "POR UBICAR" : etiquetaUbicacion(l));

export default function FichaProducto({ productoId, ubicacionId, leerProducto, puedeOperar, onCerrar, onIr, onCambio }) {
  const [ficha, setFicha] = useState(null);
  const [error, setError] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vigente = true;
    leerProducto(productoId)
      .then((d) => { if (vigente) setFicha(d); })
      .catch((e) => { if (vigente) setError(e.message); });
    return () => { vigente = false; };
  }, [productoId, version, leerProducto]);

  async function cargarFoto(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    if (!tipoImagenValido(file)) { setError("Formato no soportado — usá JPEG, PNG o WebP"); return; }
    setSubiendo(true);
    try {
      await subirImagenProducto(productoId, file);
      setVersion((v) => v + 1);
      onCambio();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubiendo(false);
    }
  }

  const lugares = ficha?.lugares || [];
  const total = lugares.reduce((s, l) => s + Number(l.cantidad_base), 0);
  const aqui = lugares.find((l) => l.ubicacion_id === ubicacionId);
  const pendientes = lugares.filter((l) => l.conteo_pendiente).length;
  const unidad = ficha?.unidad_base;

  return (
    <CatalogDialog onClose={onCerrar} label="Ficha del producto" className="gemelo-dialogo !w-[min(780px,calc(100vw-24px))]">
      {!ficha ? (
        <div className="flex items-center justify-between gap-4 p-6 text-sm text-slate-600">
          <span role="status">{error || "Cargando ficha…"}</span>
          <Boton className="w-10 !px-0" aria-label="Cerrar ficha" onClick={onCerrar}><X size={16} /></Boton>
        </div>
      ) : (
        <div className="flex flex-wrap bg-white text-slate-800">
          <div className="flex min-h-64 flex-1 basis-72 flex-col items-center justify-center gap-3 bg-slate-100 p-6">
            {ficha.imagen_url || ficha.imagen_miniatura_url ? (
              <ImagenProducto ampliable url={ficha.imagen_miniatura_url || ficha.imagen_url} urlRespaldo={ficha.imagen_url}
                urlCompleta={ficha.imagen_url} nombre={ficha.nombre} className="max-h-80 w-full rounded-xl !object-contain" />
            ) : (
              <>
                <Box size={84} strokeWidth={1.1} className="text-slate-400" aria-hidden="true" />
                <div className="text-center">
                  <div className="text-sm font-semibold">Sin foto todavía</div>
                  <div className="mt-0.5 text-xs text-slate-500">El almacenero puede cargarla desde el celular</div>
                </div>
                {puedeOperar && (
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-semibold">
                    {subiendo ? <LoaderCircle size={15} className="animate-spin" /> : <Camera size={15} />}
                    {subiendo ? "Subiendo…" : "Cargar foto"}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={subiendo} onChange={cargarFoto} />
                  </label>
                )}
              </>
            )}
            {error && <div role="alert" className="text-center text-xs text-red-700">{error}</div>}
          </div>

          <div className="flex flex-[1.3] basis-80 flex-col gap-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="gemelo-numero text-xl leading-tight">{ficha.nombre}</h2>
                <div className="mt-1 text-[13px] text-slate-500">{ficha.sku_interno}</div>
              </div>
              <Boton className="w-10 flex-none !px-0" aria-label="Cerrar ficha" onClick={onCerrar}><X size={16} /></Boton>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-blue-900">Unidad base: {nombreUnidad(unidad, 1)}</span>
              <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-amber-900">Caja {tamanoDe(ficha)}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Dato titulo="En esta caja" valor={aqui ? cantidad(aqui.cantidad_base) : "—"} nota={nombreUnidad(unidad)} />
              <Dato titulo="Total en almacenes" valor={cantidad(total)} nota={nombreUnidad(unidad)} />
              <Dato titulo="Ubicaciones" valor={lugares.length} />
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-[13px]">
              <span>Sistema: <b>{conUnidad(total, unidad)}</b></span>
              <span className={`font-bold ${pendientes ? "text-orange-700" : "text-emerald-700"}`}>
                {pendientes ? plural(pendientes, "caja con conteo pendiente", "cajas con conteo pendiente") : "Todo cuadra"}
              </span>
            </div>
            <div>
              <Rotulo className="mb-2">Dónde está</Rotulo>
              <ul className="flex max-h-60 flex-col gap-1.5 overflow-auto">
                {lugares.length === 0 && <li className="text-[13px] text-slate-500">Sin ubicaciones ni stock.</li>}
                {lugares.map((l) => {
                  const nota = l.ubicacion_id === ubicacionId ? "Caja seleccionada"
                    : l.conteo_pendiente ? "Conteo pendiente"
                      : l.tipo === "ranura" ? "Cuadra" : l.tipo === "otra" ? "Ubicación anterior al gemelo" : "Sin ranura";
                  const contenido = (
                    <>
                      <span className="gemelo-numero text-[13px]">{codigoLugar(l)}</span>
                      <span className="flex-1 text-xs text-slate-500">
                        {l.es_principal && <b className="mr-1.5 text-amber-700">★ Principal</b>}{nota}
                      </span>
                      <span className="text-[13px] font-semibold">{conUnidad(l.cantidad_base, unidad)}</span>
                    </>
                  );
                  const clase = "flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-slate-200 px-2.5 py-1.5 text-left";
                  return (
                    <li key={l.ubicacion_id}>
                      {l.tipo === "ranura" ? (
                        <button type="button" className={`${clase} hover:border-blue-500`}
                          onClick={() => { onCerrar(); onIr({ zonaId: l.zona_id, muebleId: l.mueble_id, ubicacionId: l.ubicacion_id, productoId }); }}>
                          {contenido}
                        </button>
                      ) : <div className={clase}>{contenido}</div>}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      )}
    </CatalogDialog>
  );
}
