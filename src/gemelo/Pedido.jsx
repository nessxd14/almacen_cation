import { useEffect, useState } from "react";
import { Route, X } from "lucide-react";
import CatalogDialog from "../CatalogDialog";
import { Boton, Rotulo } from "./ui";
import { completo, conUnidad, fechaCorta, nombreDocumento, plural, resumenPedido, rpc } from "../lib/gemelo";

export function ModalPedidos({ onElegir, onCerrar }) {
  const [texto, setTexto] = useState("");
  const [lista, setLista] = useState({ texto: null, filas: [], error: "" });

  useEffect(() => {
    let vigente = true;
    const t = setTimeout(() => {
      rpc("gemelo_pedidos_abiertos", { p_texto: texto.trim() || null })
        .then((filas) => { if (vigente) setLista({ texto, filas: filas || [], error: "" }); })
        .catch((e) => { if (vigente) setLista({ texto, filas: [], error: e.message }); });
    }, texto ? 300 : 0);
    return () => { vigente = false; clearTimeout(t); };
  }, [texto]);

  return (
    <CatalogDialog onClose={onCerrar} label="Ubicar un pedido en el almacén" className="gemelo-dialogo !w-[min(540px,calc(100vw-24px))]">
      <div className="flex flex-col gap-3 bg-white p-4 text-slate-800">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">Ubicar un pedido en el almacén</h2>
          <Boton className="w-10 !px-0" aria-label="Cerrar" onClick={onCerrar}><X size={16} /></Boton>
        </div>
        <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar pedido por número"
          placeholder="Buscar por número o cliente…" className="h-11 rounded-lg border border-slate-300 px-3 text-sm" />
        {lista.error && <p role="alert" className="text-xs text-red-700">{lista.error}</p>}
        <ul className="flex max-h-[55vh] min-h-40 flex-col gap-1.5 overflow-auto">
          {lista.texto !== texto && <li role="status" className="text-[13px] text-slate-500">Buscando…</li>}
          {lista.texto === texto && !lista.error && lista.filas.length === 0 && (
            <li className="text-[13px] text-slate-500">No hay pedidos ni ventas directas pendientes.</li>
          )}
          {lista.filas.map((d) => (
            <li key={`${d.tipo}:${d.id}`}>
              <button type="button" onClick={() => onElegir(d)}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-left hover:border-violet-500">
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold">{nombreDocumento(d)}</span>
                  <span className="block truncate text-xs text-slate-500">{d.cliente || "Sin cliente"} · {fechaCorta(d.creado_en)}</span>
                </span>
                <span className="flex-none text-xs font-semibold text-violet-700">{plural(d.lineas, "línea", "líneas")}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </CatalogDialog>
  );
}

export function BannerPedido({ pedido, onCerrar, onRecorrido }) {
  return (
    <div role="status" className="gemelo-aparecer flex flex-wrap items-center gap-3 rounded-xl bg-violet-700 px-3.5 py-2.5 text-white">
      <span className="min-w-0 flex-1 basis-64 text-sm">
        Ubicando <b>{nombreDocumento(pedido)}</b>{pedido.cliente ? ` · ${pedido.cliente}` : ""} — {resumenPedido(pedido.lineas)}.
        Las cajas numeradas son las del pedido.
      </span>
      <Boton onClick={onRecorrido}><Route size={16}/>Recorrido sugerido</Boton>
      <Boton onClick={onCerrar}>Cerrar pedido</Boton>
    </div>
  );
}

export function RecorridoPedido({ pedido, almacenes, onIr, onCerrar }) {
  const orden = new Map(almacenes.map((a, i) => [a.id, i]));
  const ubicadas = pedido.lineas.filter(l => l.ubicacion_id != null).sort((a, b) =>
    (orden.get(a.zona_id) ?? Infinity) - (orden.get(b.zona_id) ?? Infinity)
    || String(a.zona).localeCompare(String(b.zona), "es")
    || String(a.codigo).localeCompare(String(b.codigo), "es", { numeric: true })
    || a.n - b.n);
  const sinUbicar = pedido.lineas.filter(l => l.ubicacion_id == null);
  return <CatalogDialog onClose={onCerrar} label="Recorrido sugerido" className="gemelo-dialogo !w-[min(560px,calc(100vw-24px))]">
    <div className="flex flex-col gap-3 bg-white p-4 text-slate-800">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-bold"><Route size={18}/>Recorrido sugerido</h2>
        <Boton onClick={onCerrar} aria-label="Cerrar recorrido"><X size={16}/></Boton>
      </div>
      <p className="text-sm text-slate-600">{nombreDocumento(pedido)} · orden por almacén y mueble</p>
      <ol className="grid max-h-[60dvh] gap-2 overflow-auto">
        {ubicadas.map((l, i) => {
          const nuevaZona = i === 0 || l.zona_id !== ubicadas[i-1].zona_id;
          return <li key={l.n}>
            {nuevaZona && <Rotulo className="my-1">{l.zona}</Rotulo>}
            <button type="button" className="flex min-h-11 w-full items-center gap-3 rounded-lg border border-slate-200 px-3 text-left hover:bg-violet-50"
              onClick={() => { onCerrar(); onIr(l); }}>
              <b className="text-violet-700">{l.n}</b><span className="flex-1">{l.nombre}</span>
              <small>{conUnidad(l.cantidad_pendiente_base, l.unidad_base)} · {l.codigo}</small>
            </button>
          </li>;
        })}
        {sinUbicar.map(l => <li key={l.n} className="rounded-lg bg-amber-50 px-3 py-2 text-sm">
          Línea {l.n} · {l.nombre} · Sin ubicación
        </li>)}
        {!pedido.lineas.length && <li>No quedan líneas pendientes.</li>}
      </ol>
    </div>
  </CatalogDialog>;
}

export function LineasPedido({ pedido, onIr }) {
  return (
    <div className="gemelo-aparecer mb-4 flex flex-col gap-2 border-b border-slate-200 pb-4">
      <Rotulo>{nombreDocumento(pedido)} · dónde sacar cada línea</Rotulo>
      {pedido.lineas.length === 0 && <p className="text-[13px] text-slate-500">No quedan líneas pendientes.</p>}
      {pedido.lineas.map((l) => {
        const contenido = (
          <>
            <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-violet-600 text-xs font-bold text-white">{l.n}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium leading-snug">{l.nombre}</span>
              <span className="block text-xs text-slate-500">{conUnidad(l.cantidad_pendiente_base, l.unidad_base)}</span>
            </span>
            <span className="flex flex-none flex-col items-end gap-0.5">
              {l.ubicacion_id == null
                ? <span className="rounded-lg bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">Sin ubicación</span>
                : <span className="gemelo-numero rounded-lg bg-violet-50 px-2 py-0.5 text-xs text-violet-800">{completo(l.zona, l.codigo)}</span>}
              {l.otras_ubicaciones > 0 && <span className="text-[11px] text-slate-500">+{l.otras_ubicaciones} más</span>}
            </span>
          </>
        );
        const clase = "flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-left";
        return l.ubicacion_id == null
          ? <div key={l.n} className={clase}>{contenido}</div>
          : <button key={l.n} type="button" className={`${clase} hover:border-violet-500`} onClick={() => onIr(l)}>{contenido}</button>;
      })}
    </div>
  );
}
