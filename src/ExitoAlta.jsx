import { useState } from "react";
import { CheckCircle2, X, ImageOff, ZoomIn, AlertTriangle } from "lucide-react";
import CatalogDialog from "./CatalogDialog";
import { VisorImagen } from "./ImagenProducto";
import { TIPO_LIBRO } from "./lib/libros";

const precioFmt = (v) => new Intl.NumberFormat("es-BO", { style: "currency", currency: "BOB" }).format(v);

/**
 * Ventana de éxito tras crear un producto o libro.
 * `resumen`: { nombre, detalle, precio, mostrarPrecio, miniaturaUrl, imagenUrl, stock, errorFoto }
 * `onNuevo(tipo)` reinicia el formulario con ese tipo; `onCerrar` cierra todo.
 */
export default function ExitoAlta({ tipo, resumen, onNuevo, onCerrar }) {
  const esLibro = tipo === TIPO_LIBRO;
  const [ampliada, setAmpliada] = useState(false);
  const [fallo, setFallo] = useState(false);
  const miniatura = resumen.miniaturaUrl || resumen.imagenUrl;
  const hayFoto = Boolean(miniatura) && !fallo;
  const primario = "w-full rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-700";
  const secundario = "w-full rounded-xl border border-slate-300 bg-white py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50";

  return (
    <CatalogDialog label={esLibro ? "Libro agregado con éxito" : "Producto agregado con éxito"}
      onClose={onCerrar} className="exito-alta">
      <div className="relative p-6 text-center">
        <button type="button" onClick={onCerrar} aria-label="Cerrar"
          className="absolute right-3 top-3 rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <X size={18} />
        </button>
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
          <CheckCircle2 size={30} aria-hidden="true" />
        </span>
        <h2 className="mt-3 text-lg font-semibold text-slate-900">
          {esLibro ? "Libro agregado con éxito" : "Producto agregado con éxito"}
        </h2>
        <p className="mt-1 text-sm text-slate-500">Ya aparece en el catálogo y en el Seller.</p>

        <div className="mt-4 flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left">
          {hayFoto ? (
            <button type="button" aria-label="Agrandar foto" onClick={() => setAmpliada(true)}
              className="relative h-16 w-16 shrink-0 cursor-zoom-in overflow-hidden rounded-lg">
              <img src={miniatura} alt={resumen.nombre} onError={() => setFallo(true)} className="h-full w-full object-cover" />
              <span className="absolute bottom-0.5 right-0.5 rounded bg-white/85 p-0.5 text-slate-600"><ZoomIn size={12} aria-hidden="true" /></span>
            </button>
          ) : (
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400" role="img" aria-label="Sin foto">
              <ImageOff size={22} aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm font-semibold text-slate-900">{resumen.nombre}</p>
            <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${esLibro ? "bg-violet-100 text-violet-800" : "bg-slate-100 text-slate-700"}`}>
              {esLibro ? "Libro" : "Producto"}
            </span>
            {resumen.detalle && <p className="mt-1 text-xs text-slate-500">{resumen.detalle}</p>}
            {resumen.mostrarPrecio && resumen.precio != null && (
              <p className="mt-1 text-sm font-semibold text-slate-900">{precioFmt(resumen.precio)}</p>
            )}
            {resumen.stock && (
              <p className="mt-1 text-xs text-slate-500">Stock inicial: {resumen.stock.cantidad} {resumen.stock.unidad} · {resumen.stock.ubicacion}</p>
            )}
          </div>
        </div>

        {resumen.errorFoto && (
          <p role="status" className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-left text-xs text-amber-800">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            {esLibro ? "El libro" : "El producto"} se creó, pero la foto no se subió: {resumen.errorFoto}. Podés subirla desde Editar.
          </p>
        )}

        <div className="mt-5 space-y-2">
          <button type="button" onClick={() => onNuevo("libro")} className={esLibro ? primario : secundario}>Agregar nuevo libro</button>
          <button type="button" onClick={() => onNuevo("producto")} className={esLibro ? secundario : primario}>Agregar nuevo producto</button>
          <button type="button" onClick={onCerrar} className="w-full py-2 text-sm font-medium text-slate-500 hover:text-slate-800">Cancelar</button>
        </div>
      </div>
      {ampliada && <VisorImagen url={resumen.imagenUrl || miniatura} nombre={resumen.nombre} onClose={() => setAmpliada(false)} />}
    </CatalogDialog>
  );
}
