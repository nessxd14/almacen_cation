import FotoProductoTienda from "./FotoProductoTienda";
import { AlertTriangle, ArrowRightLeft, PackagePlus, QrCode, X } from "lucide-react";
import { Ventana } from "../VentanaFlotante";
import { Boton } from "../ui";
import { cantidad, nombreUnidad, plural } from "../../lib/gemelo";
import { colorTipo, descripcionRanura, estadoMinimo, nombreTipo } from "../../lib/tienda";
import { NotaEnCamino, NotaHueco, TotalesTienda } from "./PanelesTienda";

const Cerrar = ({ onCerrar }) => (
  <Boton className="w-10 flex-none !px-0" aria-label="Cerrar ventana" onClick={onCerrar}><X size={16} aria-hidden="true" /></Boton>
);

export function VentanaProductoTienda({ producto, ranura, lugares, permisos, rect, disparador, ocupado, onCerrar, onDetalle, onMarcar, onMover }) {
  const hueco = producto.hueco;
  const color = colorTipo(producto);
  const otros = lugares.filter((l) => l.ranura.id !== ranura.id);
  return (
    <Ventana rect={rect} disparador={disparador} etiqueta={`${producto.nombre} en ${ranura.codigo}`} onCerrar={onCerrar}>
      <div className={`gemelo-ficha-grande ${hueco ? "is-hueco" : ""}`} style={{ borderTopColor: color }}>
        <div className="flex items-start justify-between gap-2">
          <div className="text-base font-bold leading-tight text-slate-800">{producto.nombre}</div>
          <span className="gemelo-numero flex-none rounded-lg bg-[rgba(15,27,45,.78)] px-2 py-0.5 text-[13px] text-white">{ranura.codigo}</span>
        </div>
        <div className="mt-1 text-xs text-slate-500">
          <span className="font-semibold" style={{ color }}>{nombreTipo(producto)}</span>{producto.sku ? ` · ${producto.sku}` : ""}
          {hueco && <span className="ml-2 rounded-full bg-orange-600 px-2 py-0.5 text-[11px] font-bold text-white">Se acaba</span>}
        </div>
      </div>
      <TotalesTienda producto={producto} />
      <div className="text-xs text-slate-500">
        En almacén: <b className="text-slate-800">{cantidad(producto.stock_almacen)} {nombreUnidad(producto.unidad_base, producto.stock_almacen)}</b>
        {otros.length > 0 && <> · también en {otros.map((l) => l.ranura.codigo).join(", ")}</>}
      </div>
      {hueco && <NotaHueco hueco={hueco} />}
      {producto.en_camino && <NotaEnCamino producto={producto} />}
      <div className="flex gap-2">
        <Boton tono="primario" className="flex-[3] whitespace-nowrap" onClick={onDetalle}>Ver detalle</Boton>
        {!hueco && <Boton className="flex-[3] whitespace-nowrap" disabled={ocupado} onClick={onMarcar}><AlertTriangle size={14} aria-hidden="true" />Se acaba</Boton>}
        {permisos.operar && <Boton className="flex-[2]" disabled={ocupado} onClick={onMover}><ArrowRightLeft size={14} aria-hidden="true" />Mover</Boton>}
        <Cerrar onCerrar={onCerrar} />
      </div>
    </Ventana>
  );
}

export function VentanaRanuraTienda({ ranura, permisos, rect, disparador, onCerrar, onProducto, onExhibir, onEtiqueta }) {
  const bloqueo = ranura.bloqueo_motivo;
  const huecos = ranura.productos.filter((p) => p.hueco).length;
  return (
    <Ventana rect={rect} disparador={disparador} etiqueta={`Resumen de la ranura ${ranura.codigo}`} onCerrar={onCerrar}>
      <div className="flex items-start justify-between gap-2.5">
        <div>
          <div className="gemelo-numero text-[34px] leading-none text-slate-800">{ranura.codigo}</div>
          <div className="mt-1 text-xs text-slate-500">{descripcionRanura(ranura)}</div>
        </div>
        <Cerrar onCerrar={onCerrar} />
      </div>
      <div className="rounded-[10px] bg-[#f5f8fc] px-2.5 py-1.5 text-xs font-semibold text-slate-700">
        {ranura.productos.length ? plural(ranura.productos.length, "producto exhibido", "productos exhibidos") : "Nada exhibido aquí todavía."}
        {huecos > 0 && <span className="text-orange-700"> · {plural(huecos, "se acaba", "se acaban")}</span>}
      </div>
      {bloqueo && <div role="note" className="rounded-[10px] bg-red-50 px-2.5 py-1.5 text-xs text-red-800">Bloqueada · {bloqueo}. No se exhibe nada nuevo aquí.</div>}
      {ranura.productos.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {ranura.productos.map((p) => (
            <div key={p.id} className="flex items-center gap-2">
              <FotoProductoTienda producto={p} />
              <button type="button" onClick={(e) => onProducto(p, e)}
              className={`flex min-h-14 min-w-0 flex-1 items-center gap-2.5 rounded-xl border bg-white px-2.5 py-2 text-left hover:border-blue-400 ${p.hueco ? "border-dashed border-orange-500" : "border-slate-200"}`}>
              <span className="h-9 w-[5px] flex-none rounded" style={{ background: colorTipo(p) }} />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold text-slate-800">{p.nombre}</span>
                <span className={`text-[11px] font-semibold ${p.hueco ? "text-orange-700" : estadoMinimo(p) === "bajo" ? "text-red-700" : "text-slate-500"}`}>
                  {p.hueco ? "Se está acabando aquí" : estadoMinimo(p) === "bajo" ? "Bajo el mínimo" : nombreTipo(p)}
                </span>
              </span>
              <span className="flex flex-col items-end">
                <span className="gemelo-numero text-[22px] leading-none text-slate-800">{cantidad(p.stock_tienda)}</span>
                <span className="text-[11px] text-slate-500">en tienda</span>
              </span>
            </button>
            </div>
          ))}
        </div>
      )}
      {ranura.productos.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 p-3.5 text-center text-[13px] text-slate-500">Ranura vacía</div>
      )}
      {permisos.operar && !bloqueo && <Boton tono="primario" onClick={onExhibir}><PackagePlus size={15} aria-hidden="true" />Exhibir producto aquí</Boton>}
      <Boton onClick={onEtiqueta}><QrCode size={15} aria-hidden="true" />Imprimir etiqueta QR de {ranura.codigo}</Boton>
    </Ventana>
  );
}
