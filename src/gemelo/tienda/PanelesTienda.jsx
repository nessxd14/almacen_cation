import FotoProductoTienda from "./FotoProductoTienda";
import { AlertTriangle, ArrowLeft, ArrowRightLeft, ClipboardCheck, PackagePlus, QrCode, Truck, X } from "lucide-react";
import { Boton, Rotulo } from "../ui";
import { COLOR_ANTIGUEDAD, MOTIVOS_BLOQUEO, abreviaturaUnidad, cantidad, fechaCorta, nivelAntiguedad, nombreUnidad, textoAntiguedad } from "../../lib/gemelo";
import { colorTipo, descripcionRanura, estadoMinimo, nombreTipo } from "../../lib/tienda";

const unidades = (p, n) => `${cantidad(n)} ${nombreUnidad(p.unidad_base, n)}`;

function Encabezado({ titulo, nota, onCerrar }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="text-base font-bold leading-tight text-slate-800">{titulo}</div>
        {nota && <div className="mt-1 text-xs text-slate-500">{nota}</div>}
      </div>
      <Boton className="w-10 flex-none !px-0" aria-label="Cerrar panel" onClick={onCerrar}><X size={16} aria-hidden="true" /></Boton>
    </div>
  );
}

export function NotaHueco({ hueco }) {
  return (
    <div role="note" className="flex gap-2 rounded-xl border border-dashed border-orange-500 bg-orange-50 px-3 py-2 text-xs text-orange-900">
      <AlertTriangle size={15} className="flex-none" aria-hidden="true" />
      <span>Se está acabando aquí · lo marcó {hueco.por || "alguien"}{hueco.en ? ` el ${fechaCorta(hueco.en)}` : ""}.</span>
    </div>
  );
}

export function NotaEnCamino({ producto }) {
  const c = producto.en_camino;
  return (
    <div role="note" className="flex gap-2 rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-900">
      <Truck size={15} className="flex-none" aria-hidden="true" />
      <span>En camino desde el almacén: <b>{unidades(producto, c.cantidad)}</b> · traslado {c.numero}.</span>
    </div>
  );
}

// Tiles de stock y mínimo, iguales en el panel y en la ventana flotante.
export function TotalesTienda({ producto }) {
  const estado = estadoMinimo(producto);
  return (
    <div className="grid grid-cols-2 gap-2">
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
        <div className="text-[11px] text-slate-500">Stock en tienda</div>
        <div className={`gemelo-numero text-2xl ${estado === "bajo" ? "text-red-700" : "text-slate-800"}`}>{cantidad(producto.stock_tienda)}</div>
        <div className="text-[11px] text-slate-500">{nombreUnidad(producto.unidad_base, producto.stock_tienda)} · total de la tienda</div>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
        <div className="text-[11px] text-slate-500">Mínimo en tienda</div>
        <div className="gemelo-numero text-2xl text-slate-800">{estado === "sin" ? "—" : cantidad(producto.minimo)}</div>
        <div className={`text-[11px] font-semibold ${estado === "bajo" ? "text-red-700" : estado === "bien" ? "text-emerald-700" : "text-slate-500"}`}>
          {estado === "bajo" ? "Bajo el mínimo" : estado === "bien" ? "Bien" : "Sin mínimo cargado"}
        </div>
      </div>
    </div>
  );
}

export function PanelProducto({ producto, ranura, lugares, permisos, ocupado, desdeLista, onVolverRanura, onCerrar, onIr, onMarcar, onRepuesto, onReponer, onContar, onContarTotal, onMover, onQuitar, onEtiqueta }) {
  const lugar = lugares.find((l) => l.ranura.id === ranura.id);
  const hueco = lugar?.hueco;
  const edad = nivelAntiguedad(producto.ultimo_conteo_en);
  return (
    <div className="gemelo-aparecer flex flex-col gap-3">
      <Encabezado titulo={producto.nombre} onCerrar={onCerrar}
        nota={<><span className="font-semibold" style={{ color: colorTipo(producto) }}>{nombreTipo(producto)}</span>{producto.sku ? ` · ${producto.sku}` : ""} · {ranura.codigo}</>} />
      <Boton autoFocus={desdeLista} onClick={onVolverRanura}><ArrowLeft size={15} aria-hidden="true" />Volver a la ranura {ranura.codigo}</Boton>
      <TotalesTienda producto={producto} />
      <div>
        <Rotulo className="mb-1.5">Se exhibe en</Rotulo>
        <div className="flex flex-wrap gap-1.5">
          {lugares.map((l) => (
            <button key={l.ranura.id} type="button" onClick={() => onIr(l.ranura, producto.id)} aria-current={l.ranura.id === ranura.id || undefined}
              className={`gemelo-numero inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs ${l.ranura.id === ranura.id ? "bg-slate-800 text-white" : "bg-[#e3ebf6] text-slate-800 hover:bg-blue-100"}`}>
              {l.ranura.codigo}{l.hueco && <span className="h-2 w-2 rounded-full bg-orange-500" aria-label="con hueco" />}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-500">En almacén: <b className="text-slate-800">{unidades(producto, producto.stock_almacen)}</b></span>
        <span className={`font-semibold ${COLOR_ANTIGUEDAD[edad]}`}>{textoAntiguedad(producto.ultimo_conteo_en)}</span>
      </div>
      {hueco && <NotaHueco hueco={hueco} />}
      {producto.en_camino && <NotaEnCamino producto={producto} />}
      <Boton onClick={onEtiqueta}><QrCode size={15} aria-hidden="true" />Imprimir etiqueta QR de {ranura.codigo}</Boton>

      {hueco
        ? permisos.operar && <Boton tono="naranja" disabled={ocupado} onClick={onRepuesto}>Ya lo repuse · quitar aviso</Boton>
        : <Boton disabled={ocupado} onClick={onMarcar}><AlertTriangle size={15} aria-hidden="true" />Se está acabando aquí</Boton>}
      {permisos.operar && (
        <>
          <Boton tono="primario" disabled={ocupado} onClick={onReponer}><Truck size={15} aria-hidden="true" />Pedir reposición al almacén</Boton>
          <Boton disabled={ocupado} onClick={onContar}><ClipboardCheck size={15} aria-hidden="true" />Contar esta exhibición</Boton>
          <div className="grid grid-cols-2 gap-2">
            <Boton disabled={ocupado} onClick={onMover}><ArrowRightLeft size={15} aria-hidden="true" />Mover</Boton>
            <Boton tono="peligro" disabled={ocupado} onClick={onQuitar}>Quitar</Boton>
          </div>
          <Boton disabled={ocupado} onClick={onContarTotal}>Contar total de Tienda</Boton>
          <p className="text-[11px] text-slate-500">Mover y quitar no cambian el stock.</p>
        </>
      )}
    </div>
  );
}

export function PanelRanuraTienda({ ranura, permisos, ocupado, enfocarProducto, onCerrar, onProducto, onExhibir, onEtiqueta, onBloquear, onDesbloquear }) {
  const bloqueo = ranura.bloqueo_motivo;
  return (
    <div className="gemelo-aparecer flex flex-col gap-3">
      <Encabezado titulo={<span className="gemelo-numero text-2xl">{ranura.codigo}</span>} nota={descripcionRanura(ranura)} onCerrar={onCerrar} />
      {bloqueo && (
        <div role="note" className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800">
          Bloqueada · {bloqueo}{ranura.bloqueo_por ? ` (${ranura.bloqueo_por})` : ""}. No se exhibe nada nuevo aquí.
        </div>
      )}
      <Rotulo>Productos aquí · {ranura.productos.length}</Rotulo>
      {ranura.productos.length > 0 && <p className="text-xs text-slate-500">Saldo total en tienda por producto</p>}
      {ranura.productos.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 p-3.5 text-center text-[13px] text-slate-500">Nada exhibido aquí todavía.</div>
      )}
      <div className="flex flex-col gap-1.5">
        {ranura.productos.map((p) => (
          <div key={p.id} className="flex items-center gap-2">
              <FotoProductoTienda producto={p} />
              <button type="button" autoFocus={enfocarProducto === p.id} onClick={() => onProducto(p)}
            className={`flex min-h-14 min-w-0 flex-1 items-center gap-2.5 rounded-xl border bg-white px-2.5 py-2 text-left hover:border-blue-400 ${p.hueco ? "border-dashed border-orange-500" : "border-slate-200"}`}>
            <span className="h-9 w-[5px] flex-none rounded" style={{ background: colorTipo(p) }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-bold text-slate-800">{p.nombre}</span>
              <span className="text-[11px] text-slate-500">{p.sku && p.sku + " · "}{p.hueco ? "Se está acabando aquí" : nombreTipo(p)}</span>
            </span>
            <span className={`gemelo-numero rounded-lg px-2 py-0.5 text-sm ${estadoMinimo(p) === "bajo" ? "bg-red-100 text-red-800" : "bg-[#e8effa] text-blue-900"}`}>{cantidad(p.stock_tienda)} {abreviaturaUnidad(p.unidad_base)}</span>
          </button>
            </div>
        ))}
      </div>
      {permisos.operar && !bloqueo && <Boton tono="primario" disabled={ocupado} onClick={onExhibir}><PackagePlus size={15} aria-hidden="true" />Exhibir producto aquí</Boton>}
      <Boton onClick={onEtiqueta}><QrCode size={15} aria-hidden="true" />Imprimir etiqueta QR de {ranura.codigo}</Boton>
      {permisos.estructura && (
        bloqueo
          ? <Boton disabled={ocupado} onClick={onDesbloquear}>Desbloquear ranura</Boton>
          : (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              Bloquear:
              {MOTIVOS_BLOQUEO.map((m) => <Boton key={m} disabled={ocupado} onClick={() => onBloquear(m)}>{m}</Boton>)}
            </div>
          )
      )}
    </div>
  );
}

export function PanelGeneral({ datos, permisos, colocando, ocupado, onIr, onColocar }) {
  const reponer = datos.para_reponer;
  const sin = datos.sin_ubicacion;
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Para reponer">
        <div className="mb-2 flex items-center justify-between">
          <Rotulo>Para reponer</Rotulo>
          <span className="text-xs font-semibold text-slate-500">{reponer.length}</span>
        </div>
        {reponer.length === 0 && <p className="text-[13px] text-slate-500">Nada pendiente: no hay huecos marcados ni productos bajo el mínimo.</p>}
        <ul className="flex flex-col gap-1.5">
          {reponer.map((p) => (
            <li key={`${p.motivo}:${p.ranura_id}:${p.id}`}>
              <button type="button" onClick={() => onIr({ id: p.ranura_id, mueble_id: p.mueble_id }, p.id)}
                className={`flex w-full items-center gap-2.5 rounded-xl border bg-white px-2.5 py-2 text-left hover:border-blue-400 ${p.motivo === "hueco" ? "border-dashed border-orange-500" : "border-slate-200"}`}>
                <span className="gemelo-numero flex-none rounded-lg bg-slate-100 px-2 py-1 text-xs">{p.codigo}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-slate-800">{p.nombre}</span>
                  <span className={`text-[11px] font-semibold ${p.motivo === "hueco" ? "text-orange-700" : "text-red-700"}`}>
                    {p.motivo === "hueco" ? `Se acaba · marcó ${p.por || "alguien"}` : `Bajo el mínimo (${cantidad(p.minimo)})`}
                  </span>
                </span>
                <span className="gemelo-numero text-sm text-slate-800">{cantidad(p.stock_tienda)} u</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Sin ubicación en tienda">
        <div className="mb-1 flex items-center justify-between">
          <Rotulo>Sin ubicación en tienda</Rotulo>
          <span className="text-xs font-semibold text-slate-500">{sin.length}</span>
        </div>
        <p className="mb-2 text-[11px] text-slate-500">Tienen stock en la tienda pero no están en ningún mueble.</p>
        {sin.length === 0 && <p className="text-[13px] text-slate-500">Todo lo que hay en la tienda tiene su lugar.</p>}
        <ul className="flex max-h-80 flex-col gap-1.5 overflow-auto">
          {sin.map((p) => (
            <li key={p.id} className={`flex items-center gap-2.5 rounded-xl border bg-white px-2.5 py-1.5 ${colocando?.id === p.id ? "border-blue-500" : "border-slate-200"}`}>
              <span className="h-8 w-[5px] flex-none rounded" style={{ background: colorTipo(p) }} />
              <span className="min-w-0 flex-1 truncate text-[13px] text-slate-800">{p.nombre}</span>
              <span className="gemelo-numero text-xs text-slate-600">{cantidad(p.stock_tienda)} u{p.stock_tienda < 0 && <span className="block text-red-700">Saldo negativo</span>}</span>
              {permisos.operar && <Boton disabled={ocupado} onClick={() => onColocar(p)}>Exhibir</Boton>}
            </li>
          ))}
        </ul>
      </section>

      <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
        El número de cada producto es el stock total de la tienda: es el mismo en todos los lugares donde se exhibe.
        Exhibir, mover o quitar no cambia el stock; solo el conteo en tienda y los traslados lo cambian.
      </p>
    </div>
  );
}
