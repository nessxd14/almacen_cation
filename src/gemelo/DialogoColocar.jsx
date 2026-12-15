import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import CatalogDialog from "../CatalogDialog";
import ImagenProducto from "../ImagenProducto";
import { Boton, Rotulo } from "./ui";
import { buscarProductos } from "../lib/operaciones";
import { compararUbicaciones, etiquetaUbicacion } from "../lib/ubicacionTexto";
import { cantidad, conUnidad, nombreUnidad, plural, rpc } from "../lib/gemelo";

const LIMITE = 100;

function Fila({ producto, accion, onAccion, onElegir }) {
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
  const clase = "flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-left";
  return (
    <li className="flex items-stretch gap-1.5">
      {onElegir
        ? <button type="button" className={`${clase} hover:border-blue-500`} onClick={() => onElegir(producto)}>{contenido}</button>
        : <div className={clase}>{contenido}</div>}
      {onAccion && <Boton tono="primario" className="flex-none" onClick={() => onAccion(producto)}>{accion}</Boton>}
    </li>
  );
}

// Lugares desde los que se puede traer un producto. origenId null = Por ubicar.
const origenesDe = (lugares) => (lugares || [])
  .filter((l) => l.tipo !== "ranura" && Number(l.cantidad_base) > 0)
  .sort((a, b) => Number(b.tipo === "por_ubicar") - Number(a.tipo === "por_ubicar") || compararUbicaciones(a, b))
  .map((l) => ({
    origenId: l.tipo === "por_ubicar" ? null : l.ubicacion_id,
    etiqueta: l.tipo === "por_ubicar" ? "Por ubicar" : etiquetaUbicacion(l),
    saldo: Number(l.cantidad_base),
  }));

const saldoEn = (producto, origenId) => producto?.origenes?.find((o) => o.origenId === origenId)?.saldo ?? 0;

// destino = { ubicacionId, etiqueta }. Sin destino es el modo "explorar":
// «Colocar» cierra la ventana y se toca la ranura en el plano.
export default function DialogoColocar({ destino, avance, porUbicar, puedeOperar, ocupado, onCerrar, onElegirRanura, onColocar }) {
  const [texto, setTexto] = useState("");
  const [desde, setDesde] = useState(null); // origen que se está explorando
  const [antiguas, setAntiguas] = useState([]);
  const [lista, setLista] = useState({ clave: null, enOrigen: [], otros: [], error: "" });
  const [elegido, setElegido] = useState(null);
  const [origenId, setOrigenId] = useState(null);
  const [valor, setValor] = useState("");
  const [soloAsignar, setSoloAsignar] = useState(false);
  const [errorColocacion, setErrorColocacion] = useState("");
  const ultimaEleccion = useRef(0);
  const clave = `${desde ?? ""}|${texto}`;

  useEffect(() => {
    let vigente = true;
    rpc("gemelo_origenes")
      .then((filas) => { if (vigente) setAntiguas((filas || []).filter((o) => !o.es_por_ubicar).sort(compararUbicaciones)); })
      .catch(() => {}); // Sin la lista, queda disponible Por ubicar.
    return () => { vigente = false; };
  }, []);

  useEffect(() => {
    let vigente = true;
    const t = setTimeout(async () => {
      try {
        const [enOrigen, todos] = await Promise.all([
          rpc("gemelo_por_ubicar", { p_texto: texto.trim() || null, p_limit: LIMITE, p_origen: desde }),
          destino && texto.trim() ? buscarProductos(texto) : [],
        ]);
        const ya = new Set((enOrigen || []).map((p) => p.producto_id));
        const otros = todos.filter((p) => !ya.has(p.id)).map((p) => ({ ...p, producto_id: p.id, cantidad_base: null }));
        if (vigente) setLista({ clave: `${desde ?? ""}|${texto}`, enOrigen: enOrigen || [], otros, error: "" });
      } catch (e) {
        if (vigente) setLista({ clave: `${desde ?? ""}|${texto}`, enOrigen: [], otros: [], error: e.message });
      }
    }, texto ? 300 : 0);
    return () => { vigente = false; clearTimeout(t); };
  }, [texto, desde, destino]);

  function tomarDe(producto, id) {
    const saldo = saldoEn(producto, id);
    setOrigenId(id);
    setValor(String(saldo));
    setSoloAsignar(!(saldo > 0));
  }

  async function elegir(producto) {
    const eleccion = ++ultimaEleccion.current;
    let origenes;
    try {
      const ficha = await rpc("gemelo_producto", { p_producto_id: producto.producto_id });
      if (eleccion !== ultimaEleccion.current) return;
      origenes = origenesDe(ficha?.lugares);
      const saldoPorUbicar = Number(ficha?.por_ubicar_base);
      if (saldoPorUbicar > 0 && !origenes.some(o => o.origenId === null)) {
        origenes.unshift({ origenId: null, etiqueta: "Por ubicar", saldo: saldoPorUbicar });
      }
    } catch (e) {
      if (eleccion === ultimaEleccion.current) setLista((l) => ({ ...l, error: e.message }));
      return;
    }
    // El origen que se estaba mirando; si ahí no hay, el primero con stock.
    const id = origenes.some((o) => o.origenId === desde) ? desde : origenes[0]?.origenId ?? null;
    const completo = { ...producto, origenes, origenId: id };
    setErrorColocacion("");
    setElegido(completo);
    tomarDe(completo, id);
  }

  const disponible = saldoEn(elegido, origenId);
  const nombreOrigen = elegido?.origenes?.find((o) => o.origenId === origenId)?.etiqueta ?? "Por ubicar";
  const hayAntiguos = Boolean(elegido?.origenes?.some((o) => o.origenId !== null));
  const traer = Number(valor);
  const valido = soloAsignar || (traer > 0 && traer <= disponible);
  const cargando = lista.clave !== clave;
  const titulo = destino ? `Elegir caja para ${destino.etiqueta}` : desde === null ? "Por ubicar" : "Ubicaciones anteriores";
  const nombreDesde = desde === null ? "Por ubicar" : etiquetaUbicacion(antiguas.find((o) => o.ubicacion_id === desde));
  const elegirRanura = (producto) => {
    if (ocupado) return;
    onElegirRanura({ ...producto, origenId: desde, origenNombre: nombreDesde });
  };

  async function confirmarColocacion(evento) {
    evento.preventDefault();
    if (!valido || ocupado) return;
    setErrorColocacion("");
    const { error } = await onColocar(elegido, soloAsignar ? 0 : traer, origenId);
    if (error) setErrorColocacion(error);
  }

  return (
    <CatalogDialog onClose={onCerrar} label={titulo} className="gemelo-dialogo !w-[min(540px,calc(100vw-24px))]">
      <div className="flex flex-col gap-3 bg-white p-4 text-slate-800">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">{titulo}</h2>
          <Boton className="w-10 !px-0" aria-label="Cerrar" onClick={onCerrar}><X size={16} /></Boton>
        </div>

        {!elegido ? (
          <>
            {!destino && avance && (
              <div className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-900">
                Reordenamiento · {avance.porcentaje}% ubicado · {plural(porUbicar, "caja", "cajas")} esperando ranura
              </div>
            )}
            {antiguas.length > 0 && (
              <label className="flex flex-col gap-1 text-[13px] font-semibold">
                Traer desde
                <select value={desde ?? ""} onChange={(e) => setDesde(e.target.value ? Number(e.target.value) : null)}
                  className="h-11 rounded-lg border border-slate-300 px-2 text-sm font-normal">
                  <option value="">Por ubicar</option>
                  {antiguas.map((o) => (
                    <option key={o.ubicacion_id} value={o.ubicacion_id}>{etiquetaUbicacion(o)} ({plural(o.productos, "producto", "productos")})</option>
                  ))}
                </select>
              </label>
            )}
            <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar producto"
              placeholder={`Buscar en ${desde === null ? "Por ubicar" : "esa ubicación"}${destino ? " o en todo el catálogo" : ""}…`}
              className="h-11 rounded-lg border border-slate-300 px-3 text-sm" />
            {puedeOperar && (
              <p className="text-xs text-slate-500">
                {destino ? "Elige una caja para confirmar la cantidad." : "Toca «Colocar» y después la ranura destino en el mueble."}
              </p>
            )}
            {lista.error && <p role="alert" className="text-xs text-red-700">{lista.error}</p>}
            <div className="flex max-h-[55vh] min-h-40 flex-col gap-3 overflow-auto">
              {cargando && <p role="status" className="text-[13px] text-slate-500">Buscando…</p>}
              {!cargando && !lista.error && lista.enOrigen.length === 0 && lista.otros.length === 0 && (
                <p className="text-[13px] text-slate-500">
                  {!texto.trim() && desde === null ? "Todo está ubicado. No quedan cajas en Por ubicar." : "Sin resultados."}
                </p>
              )}
              {lista.enOrigen.length > 0 && (
                <ul className="flex flex-col gap-1.5">
                  {lista.enOrigen.map((p) => (
                    <Fila key={p.producto_id} producto={p} onElegir={puedeOperar && !cargando && destino ? elegir : null}
                      accion="Colocar" onAccion={puedeOperar && !cargando && !destino ? elegirRanura : null} />
                  ))}
                </ul>
              )}
              {!cargando && lista.enOrigen.length === LIMITE && <p className="text-xs text-slate-500">Se muestran los primeros {LIMITE}. Escribe para encontrar el resto.</p>}
              {lista.otros.length > 0 && (
                <div>
                  <Rotulo className="mb-1.5">Otros productos</Rotulo>
                  <ul className="flex flex-col gap-1.5">{lista.otros.map((p) => <Fila key={p.producto_id} producto={p} onElegir={puedeOperar ? elegir : null} />)}</ul>
                </div>
              )}
            </div>
          </>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={confirmarColocacion}>
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="text-sm font-semibold">{elegido.nombre}</div>
              <div className="mt-1 text-[13px] text-slate-600">En {nombreOrigen}: {cantidad(disponible)} {nombreUnidad(elegido.unidad_base, disponible)}</div>
            </div>
            {hayAntiguos && (
              <label className="flex flex-col gap-1 text-[13px] font-semibold">
                Traer desde
                <select value={origenId ?? ""} onChange={(e) => tomarDe(elegido, e.target.value ? Number(e.target.value) : null)}
                  className="h-11 rounded-lg border border-slate-300 px-2 text-sm font-normal">
                  {elegido.origenes.map((o) => (
                    <option key={o.origenId ?? ""} value={o.origenId ?? ""}>{o.etiqueta} ({conUnidad(o.saldo, elegido.unidad_base)})</option>
                  ))}
                </select>
              </label>
            )}
            <label className="flex flex-col gap-1 text-[13px] font-semibold">
              Cantidad a traer
              <input type="number" inputMode="decimal" min="0" step="any" value={soloAsignar ? "0" : valor} disabled={soloAsignar}
                onChange={(e) => setValor(e.target.value)} className="h-11 rounded-lg border border-slate-300 px-3 text-base disabled:opacity-50" />
            </label>
            {!soloAsignar && traer > disponible && <p role="alert" className="text-xs text-red-700">No hay tanto en {nombreOrigen}.</p>}
            {errorColocacion && <p role="alert" className="text-sm text-red-700">{errorColocacion}</p>}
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
