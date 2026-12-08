import { useEffect, useState } from "react";
import { X } from "lucide-react";
import CatalogDialog from "../CatalogDialog";
import ImagenProducto from "../ImagenProducto";
import { Boton, Rotulo } from "./ui";
import { buscarProductos } from "../lib/operaciones";
import { cantidad, conUnidad, nombreUnidad, rpc } from "../lib/gemelo";

function Fila({ producto, onElegir }) {
  const contenido = (
    <>
      <ImagenProducto url={producto.imagen_miniatura_url} nombre={producto.nombre} className="h-10 w-10 flex-none rounded-lg" />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium">{producto.nombre}</span>
        <span className="block text-xs text-slate-500">{producto.sku_interno}</span>
      </span>
      {producto.cantidad_base !== null && <span className="text-[13px] font-semibold">{conUnidad(producto.cantidad_base, producto.unidad_base)}</span>}
    </>
  );
  const clase = "flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-left";
  return (
    <li>
      {onElegir
        ? <button type="button" className={`${clase} hover:border-blue-500`} onClick={() => onElegir(producto)}>{contenido}</button>
        : <div className={clase}>{contenido}</div>}
    </li>
  );
}

// destino = { ubicacionId, etiqueta }. Sin destino es el modo "explorar Por ubicar":
// al elegir un producto se pasa a señalar la ranura en el plano.
export default function DialogoColocar({ destino, inicial, puedeOperar, ocupado, onCerrar, onElegirRanura, onColocar }) {
  const [texto, setTexto] = useState("");
  const [lista, setLista] = useState({ texto: null, porUbicar: [], otros: [], error: "" });
  const [elegido, setElegido] = useState(inicial || null);
  const [valor, setValor] = useState(inicial ? String(Math.max(0, Number(inicial.cantidad_base))) : "");
  const [soloAsignar, setSoloAsignar] = useState(inicial ? !(Number(inicial.cantidad_base) > 0) : false);

  useEffect(() => {
    let vigente = true;
    const t = setTimeout(async () => {
      try {
        const porUbicar = await rpc("gemelo_por_ubicar", { p_texto: texto.trim() || null, p_limit: 30 });
        const todos = destino && texto.trim() ? await buscarProductos(texto) : [];
        const ya = new Set((porUbicar || []).map((p) => p.producto_id));
        const otros = todos.filter((p) => !ya.has(p.id)).map((p) => ({ ...p, producto_id: p.id, cantidad_base: null }));
        if (vigente) setLista({ texto, porUbicar: porUbicar || [], otros, error: "" });
      } catch (e) {
        if (vigente) setLista({ texto, porUbicar: [], otros: [], error: e.message });
      }
    }, texto ? 300 : 0);
    return () => { vigente = false; clearTimeout(t); };
  }, [texto, destino]);

  async function elegir(producto) {
    let saldo = producto.cantidad_base;
    if (saldo === null) {
      try {
        saldo = (await rpc("gemelo_producto", { p_producto_id: producto.producto_id }))?.por_ubicar_base ?? 0;
      } catch (e) {
        setLista((l) => ({ ...l, error: e.message }));
        return;
      }
    }
    const completo = { ...producto, cantidad_base: Number(saldo) };
    if (!destino) { onElegirRanura(completo); return; }
    setElegido(completo);
    setValor(String(Math.max(0, completo.cantidad_base)));
    setSoloAsignar(!(completo.cantidad_base > 0));
  }

  const disponible = Number(elegido?.cantidad_base || 0);
  const traer = Number(valor);
  const valido = soloAsignar || (traer > 0 && traer <= disponible);
  const cargando = lista.texto !== texto;
  const titulo = destino ? `Colocar en ${destino.etiqueta}` : "Por ubicar";

  return (
    <CatalogDialog onClose={onCerrar} label={titulo} className="gemelo-dialogo !w-[min(540px,calc(100vw-24px))]">
      <div className="flex flex-col gap-3 bg-white p-4 text-slate-800">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">{titulo}</h2>
          <Boton className="w-10 !px-0" aria-label="Cerrar" onClick={onCerrar}><X size={16} /></Boton>
        </div>

        {!elegido ? (
          <>
            <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar producto"
              placeholder={destino ? "Buscar en Por ubicar o en todo el catálogo…" : "Buscar en Por ubicar…"}
              className="h-11 rounded-lg border border-slate-300 px-3 text-sm" />
            {!destino && puedeOperar && <p className="text-xs text-slate-500">Elige un producto y después toca la ranura donde va.</p>}
            {lista.error && <p role="alert" className="text-xs text-red-700">{lista.error}</p>}
            <div className="flex max-h-[55vh] min-h-40 flex-col gap-3 overflow-auto">
              {cargando && <p role="status" className="text-[13px] text-slate-500">Buscando…</p>}
              {!cargando && lista.porUbicar.length === 0 && lista.otros.length === 0 && <p className="text-[13px] text-slate-500">Sin resultados.</p>}
              {lista.porUbicar.length > 0 && (
                <ul className="flex flex-col gap-1.5">{lista.porUbicar.map((p) => <Fila key={p.producto_id} producto={p} onElegir={puedeOperar ? elegir : null} />)}</ul>
              )}
              {lista.otros.length > 0 && (
                <div>
                  <Rotulo className="mb-1.5">Otros productos</Rotulo>
                  <ul className="flex flex-col gap-1.5">{lista.otros.map((p) => <Fila key={p.producto_id} producto={p} onElegir={puedeOperar ? elegir : null} />)}</ul>
                </div>
              )}
            </div>
          </>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (valido) onColocar(elegido, soloAsignar ? 0 : traer); }}>
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="text-sm font-semibold">{elegido.nombre}</div>
              <div className="mt-1 text-[13px] text-slate-600">En Por ubicar: {cantidad(disponible)} {nombreUnidad(elegido.unidad_base, disponible)}</div>
            </div>
            <label className="flex flex-col gap-1 text-[13px] font-semibold">
              Cantidad a traer
              <input type="number" inputMode="decimal" min="0" step="any" value={soloAsignar ? "0" : valor} disabled={soloAsignar}
                onChange={(e) => setValor(e.target.value)} className="h-11 rounded-lg border border-slate-300 px-3 text-base disabled:opacity-50" />
            </label>
            {!soloAsignar && traer > disponible && <p role="alert" className="text-xs text-red-700">No hay tanto en Por ubicar.</p>}
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={soloAsignar} disabled={!(disponible > 0)} onChange={(e) => setSoloAsignar(e.target.checked)} />
              Solo asignar ubicación (sin mover stock)
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              <Boton onClick={() => setElegido(null)}>Elegir otro</Boton>
              <Boton type="submit" tono="primario" disabled={ocupado || !valido}>Colocar en {destino.etiqueta}</Boton>
            </div>
          </form>
        )}
      </div>
    </CatalogDialog>
  );
}
