// Pantalla «Homologación SIN» (solo admin): asistente paso a paso y prehomologación en lote.
// Después de guardar no se relee nada: la fila y los contadores se parchean en memoria con
// las mismas reglas del servidor. El listado y los contadores se leen al abrir, al cambiar
// filtro, búsqueda o página, con «Actualizar» y al volver a la pestaña tras 5 minutos.
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Download, Loader, RefreshCw, Search } from "lucide-react";
import AsistenteSin from "./AsistenteSin";
import AyudaSin from "./AyudaSin";
import CatalogDialog from "./CatalogDialog";
import ImagenProducto from "./ImagenProducto";
import {
  FILTROS, ORIGENES, asignarHomologacion, cargarCatalogos, cargarContadores, cargarListado,
  cargarListadoCompleto, coincideFiltro, contadoresTrasCambio, csvHomologacion, filaTrasGuardar,
  mensajeErrorSin, origenDe, textoCodigo,
} from "./lib/homologacionSin";
import { useTrabajoEnCurso } from "./lib/trabajoEnCurso";
import "./homologacion.css";

const POR_PAGINA = 50;
const ESPERA_BUSQUEDA_MS = 400;
const OCULTA_PARA_RELEER_MS = 5 * 60 * 1000;
const miles = (n) => Number(n ?? 0).toLocaleString("es-BO");

// Fila con lo último guardado en esta pantalla, si se guardó después de leerla.
// `parches`: id → { fila, en } (en = Date.now() al guardar).
function conParche(fila, leidaEn, parches) {
  const p = parches.get(fila.id);
  return p && p.en >= leidaEn ? { ...p.fila, guardada: true } : fila;
}

function Pill({ fila }) {
  const o = ORIGENES[origenDe(fila)];
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${o.clase}`}>{o.texto}</span>;
}

// Una página del listado (1 petición). `revision` fuerza la relectura. Las filas salen
// con los parches que sean más nuevos que la lectura.
function useListado(filtro, busqueda, pagina, revision, parches) {
  const [estado, setEstado] = useState({ filas: [], total: 0, cargando: true, error: null, leidaEn: 0 });
  useEffect(() => {
    let vigente = true;
    const leidaEn = Date.now();
    cargarListado({ filtro, busqueda, offset: pagina * POR_PAGINA, limite: POR_PAGINA })
      .then((r) => { if (vigente) setEstado({ filas: r?.filas ?? [], total: r?.total ?? 0, cargando: false, error: null, leidaEn }); })
      .catch((e) => { if (vigente) setEstado({ filas: [], total: 0, cargando: false, error: mensajeErrorSin(e), leidaEn }); });
    return () => { vigente = false; };
  }, [filtro, busqueda, pagina, revision]);
  return { ...estado, filas: estado.filas.map((f) => conParche(f, estado.leidaEn, parches)) };
}

function Paginas({ pagina, total, onPagina }) {
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const cls = "min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-40";
  return (
    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
      <button type="button" className={cls} disabled={pagina === 0} onClick={() => onPagina(pagina - 1)}>Anterior</button>
      <span>{miles(total)} {total === 1 ? "producto" : "productos"} · página {pagina + 1} de {paginas}</span>
      <button type="button" className={cls} disabled={pagina + 1 >= paginas} onClick={() => onPagina(pagina + 1)}>Siguiente página</button>
    </div>
  );
}

// Avisa `onBuscar(texto)` 400 ms después de la última tecla, y solo si el texto sin
// espacios de los extremos cambió: no se busca en cada tecla.
function Buscador({ onBuscar }) {
  const [valor, setValor] = useState("");
  const ultimo = useRef("");
  useEffect(() => {
    const termino = valor.trim();
    if (termino === ultimo.current) return undefined;
    const espera = setTimeout(() => { ultimo.current = termino; onBuscar(termino); }, ESPERA_BUSQUEDA_MS);
    return () => clearTimeout(espera);
  }, [valor, onBuscar]);
  return (
    <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3">
      <Search size={15} className="text-slate-400" aria-hidden="true" />
      <input aria-label="Buscar producto" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Buscar por nombre o SKU"
        className="min-h-10 min-w-0 flex-1 border-0 bg-transparent text-sm outline-none" />
    </label>
  );
}

// ─── Pestaña «Declarar paso a paso» ─────────────────────────────────────────

function PestanaAsistente({ catalogos, elegido, onElegir, revision, parches, onCambio, onReleer }) {
  const [busqueda, setBusqueda] = useState("");
  const [pagina, setPagina] = useState(0);
  const [vuelta, setVuelta] = useState(0);
  const { filas, total, cargando, error } = useListado("todos", busqueda, pagina, revision, parches);
  const buscar = useCallback((t) => { setBusqueda(t); setPagina(0); }, []);
  const activo = elegido?.fila.id ?? filas[0]?.id ?? null;
  // El producto activo sale de la lista en memoria (o de la fila elegida en Prehomologación):
  // el asistente no vuelve a leer producto ni presentacion.
  const filaActiva = filas.find((f) => f.id === activo) ?? (elegido && conParche(elegido.fila, elegido.en, parches)) ?? null;
  const siguiente = () => {
    const i = filas.findIndex((f) => f.id === activo);
    onElegir(filas[i + 1] ?? filas[0] ?? null);
  };
  const guardado = ({ declaracion }) => {
    if (!filaActiva) return;
    onElegir(filaActiva);
    // Sin `declaracion` se cambió el tipo pero falló la homologación: se relee.
    if (!declaracion) { onReleer(); return; }
    onCambio([{ antes: filaActiva, despues: filaTrasGuardar(filaActiva, declaracion, catalogos.defaults) }]);
  };

  return (
    <div className="flex flex-wrap items-start gap-5">
      <aside className="flex min-w-0 max-w-[360px] flex-[1_1_300px] flex-col gap-2.5 max-lg:max-w-none" aria-label="Productos">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Productos reales del catálogo</p>
        <Buscador onBuscar={buscar} />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {cargando && <p role="status" className="text-sm text-slate-500">Cargando…</p>}
        <div className="flex max-h-[560px] flex-col gap-2 overflow-y-auto p-0.5">
          {filas.map((f) => (
            <button key={f.id} type="button" aria-pressed={activo === f.id} onClick={() => onElegir(f)}
              className={`sin-tarjeta block w-full flex-none rounded-xl border-2 bg-white px-3.5 py-3 text-left ${activo === f.id ? "border-blue-600" : "border-slate-200"}`}>
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">#{f.id} · {f.presentaciones.length} {f.presentaciones.length === 1 ? "presentación" : "presentaciones"}</span>
                <span className="flex items-center gap-1.5">{f.guardada && <Guardada />}<Pill fila={f} /></span>
              </span>
              <span className="mt-1.5 block text-[13px] font-semibold leading-snug">{f.nombre}</span>
              <span className="mt-1 block font-mono text-xs text-slate-500">{textoCodigo(f, catalogos.defaults)}</span>
            </button>
          ))}
          {!cargando && filas.length === 0 && !error && <p className="text-sm text-slate-500">Ningún producto coincide.</p>}
        </div>
        <Paginas pagina={pagina} total={total} onPagina={setPagina} />
        <p className="rounded-xl bg-indigo-100 p-3 text-xs leading-normal text-indigo-800">
          Cada producto llega con la propuesta de la prehomologación. El admin solo confirma o corrige; los que no se tocan siguen la regla por defecto.
        </p>
      </aside>
      <div className="min-w-0 flex-[999_1_600px]">
        {filaActiva && (
          <AsistenteSin key={`${activo}-${vuelta}`} productoId={activo} fila={filaActiva} catalogos={catalogos}
            onGuardado={guardado}
            onCerrar={() => setVuelta((v) => v + 1)}
            onSiguiente={() => { siguiente(); setVuelta((v) => v + 1); }} />
        )}
      </div>
    </div>
  );
}

// ─── Diálogo de acciones en lote ────────────────────────────────────────────

function DialogoLote({ accion, elegidas, catalogos, onClose, onAplicar, aplicando, error }) {
  const ids = elegidas.map((f) => f.id);
  const tipos = new Set(elegidas.map((f) => (f.tipo === "libro" ? "libro" : "producto")));
  const mezcla = accion === "codigo" && tipos.size > 1;
  const esLibros = tipos.has("libro");
  const [codigo, setCodigo] = useState("");
  const [nota, setNota] = useState(accion === "pendiente" ? "Consulta a Impuestos" : "");
  const opciones = catalogos.productos.filter((p) => (p.actividad === catalogos.defaults.libro.actividad) === esLibros);
  const titulo = { codigo: "Asignar código", pendiente: "Marcar pendiente", default: "Volver a la regla por defecto" }[accion];
  const aplicar = () => {
    const [actividad, producto] = codigo.split("/");
    onAplicar(ids, {
      codigo: accion === "codigo" ? producto : null,
      actividad: accion === "codigo" ? actividad : null,
      pendiente: accion === "pendiente",
      nota: accion === "default" ? null : nota.trim() || null,
    });
  };
  return (
    <CatalogDialog label={titulo} onClose={onClose} className="sin-dialogo">
      <h3 className="text-lg font-bold">{titulo}</h3>
      {mezcla ? (
        <p className="mt-2 text-sm text-amber-800">Elegiste libros y productos: asigná cada grupo por separado.</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-slate-600">{ids.length === 1 ? "Se va a cambiar" : "Se van a cambiar"} <strong>{ids.length}</strong> {ids.length === 1 ? "producto" : "productos"}.</p>
          {accion === "codigo" && (
            <label className="mt-3 block text-xs font-semibold text-slate-700">Código SIN
              <select aria-label="Código SIN a asignar" value={codigo} onChange={(e) => setCodigo(e.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                <option value="">Elegí un código</option>
                {opciones.map((p) => (
                  <option key={`${p.actividad}/${p.codigo}`} value={`${p.actividad}/${p.codigo}`}>{p.actividad} · {p.codigo} · {p.descripcion.slice(0, 60)}</option>
                ))}
              </select>
            </label>
          )}
          {accion !== "default" && (
            <label className="mt-3 block text-xs font-semibold text-slate-700">Nota (opcional)
              <input aria-label="Nota" value={nota} onChange={(e) => setNota(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
            </label>
          )}
        </>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700">Cancelar</button>
        {!mezcla && (
          <button type="button" onClick={aplicar} disabled={aplicando || (accion === "codigo" && !codigo)}
            className="min-h-11 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {aplicando ? "Aplicando…" : "Confirmar"}
          </button>
        )}
      </div>
    </CatalogDialog>
  );
}

// ─── Pestaña «Prehomologación del catálogo» ─────────────────────────────────

function Guardada({ fuera }) {
  const titulo = fuera ? "Guardado · sale de este filtro al actualizar" : "Guardado";
  return <CheckCircle2 size={16} className="flex-none text-green-700" role="img" aria-label={titulo}><title>{titulo}</title></CheckCircle2>;
}

function Contadores({ c, error, onActualizar, actualizando }) {
  const actualizar = (
    <div className="flex justify-end">
      <button type="button" onClick={onActualizar} disabled={actualizando}
        className="flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 disabled:opacity-50">
        <RefreshCw size={13} className={actualizando ? "animate-spin" : ""} aria-hidden="true" />Actualizar
      </button>
    </div>
  );
  if (error) return <div className="space-y-2">{actualizar}<p role="alert" className="text-sm text-red-700">{error}</p></div>;
  const conUnidad = (c?.presentaciones ?? 0) - (c?.sin_unidad ?? 0);
  const tarjetas = [
    ["Productos activos", c?.total, c && `${miles(c.total - c.libros)} productos · ${miles(c.libros)} libros`, "text-slate-900"],
    ["Regla por defecto", c?.por_defecto, "sin excepción ni pendiente", "text-blue-600"],
    ["Excepción con código", c?.excepciones, "código propio", "text-amber-700"],
    ["Pendientes de Impuestos", c?.pendientes, "en blanco", "text-red-700"],
    ["Libros", c?.libros, "Tasa Cero · sector 8", "text-violet-700"],
    ["Presentaciones con unidad", c && conUnidad, c && `${miles(conUnidad)} de ${miles(c.presentaciones)}`, "text-green-700"],
  ];
  return (
    <div className="space-y-2">
      {actualizar}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tarjetas.map(([titulo, valor, detalle, color]) => (
          <div key={titulo} className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">{titulo}</p>
            <p className={`mt-1.5 text-[28px] font-bold leading-tight ${color}`}>{c ? miles(valor) : "—"}</p>
            <p className="mt-1 text-xs text-slate-500">{detalle}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function PestanaPrehomologacion({ catalogos, revision, parches, contadores, onCambio, onActualizar, actualizando, onRevisar }) {
  const [filtro, setFiltro] = useState("todos");
  const [busqueda, setBusqueda] = useState("");
  const [pagina, setPagina] = useState(0);
  const [seleccion, setSeleccion] = useState(() => new Map()); // id → { fila, en }
  const [accion, setAccion] = useState(null);
  const [aplicando, setAplicando] = useState(false);
  const [errorLote, setErrorLote] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [exportando, setExportando] = useState(false);
  const { filas, total, cargando, error } = useListado(filtro, busqueda, pagina, revision, parches);
  useTrabajoEnCurso(aplicando);

  const reiniciar = () => { setPagina(0); setSeleccion(new Map()); setAviso(null); };
  const buscar = useCallback((t) => { setBusqueda(t); setPagina(0); setSeleccion(new Map()); setAviso(null); }, []);
  const alternar = (filasElegidas, marcar) => setSeleccion((actual) => {
    const nueva = new Map(actual);
    for (const f of filasElegidas) {
      if (marcar) nueva.set(f.id, { fila: f, en: Date.now() });
      else nueva.delete(f.id);
    }
    return nueva;
  });
  const paginaEntera = filas.length > 0 && filas.every((f) => seleccion.has(f.id));
  // La selección puede abarcar varias páginas: se guarda la fila entera para parchearla.
  const elegidas = [...seleccion.values()].map(({ fila, en }) => conParche(fila, en, parches));

  async function aplicar(ids, cambios) {
    setAplicando(true);
    setErrorLote(null);
    try {
      const n = await asignarHomologacion(ids, cambios);
      setAccion(null);
      setSeleccion(new Map());
      setAviso(`${miles(n)} ${n === 1 ? "producto actualizado" : "productos actualizados"}.`);
      onCambio(elegidas.map((f) => ({ antes: f, despues: filaTrasGuardar(f, cambios, catalogos.defaults) })));
    } catch (e) {
      setErrorLote(mensajeErrorSin(e));
    } finally {
      setAplicando(false);
    }
  }

  async function exportar() {
    setExportando(true);
    setAviso(null);
    try {
      const todas = await cargarListadoCompleto({ filtro, busqueda });
      const url = URL.createObjectURL(new Blob([csvHomologacion(todas, catalogos)], { type: "text/csv;charset=utf-8" }));
      const enlace = document.createElement("a");
      enlace.href = url;
      enlace.download = `homologacion-sin-${filtro}-${new Date().toISOString().slice(0, 10)}.csv`;
      enlace.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setAviso(`No se pudo exportar: ${mensajeErrorSin(e)}`);
    } finally {
      setExportando(false);
    }
  }

  const botonLote = "min-h-10 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900";

  return (
    <div className="space-y-5">
      <Contadores c={contadores.datos} error={contadores.error} onActualizar={onActualizar} actualizando={actualizando} />
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white" aria-label="Catálogo">
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            {FILTROS.map((f) => (
              <button key={f.id} type="button" aria-pressed={filtro === f.id} onClick={() => { setFiltro(f.id); reiniciar(); }}
                className={`min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${filtro === f.id ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-700"}`}>
                {f.texto}
              </button>
            ))}
            <button type="button" onClick={exportar} disabled={exportando || total === 0}
              className="ml-auto flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50">
              {exportando ? <Loader size={14} className="animate-spin" /> : <Download size={14} />}Exportar CSV
            </button>
          </div>
          <div className="flex"><Buscador onBuscar={buscar} /></div>
          {seleccion.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2.5 text-white" role="toolbar" aria-label="Acciones en lote">
              <strong className="mr-auto text-sm">{miles(seleccion.size)} {seleccion.size === 1 ? "elegido" : "elegidos"}</strong>
              <button type="button" className={botonLote} onClick={() => { setErrorLote(null); setAccion("codigo"); }}>Asignar código</button>
              <button type="button" className={botonLote} onClick={() => { setErrorLote(null); setAccion("pendiente"); }}>Marcar pendiente</button>
              <button type="button" className={botonLote} onClick={() => { setErrorLote(null); setAccion("default"); }}>Volver a la regla por defecto</button>
            </div>
          )}
          {aviso && <p role="status" className="text-sm text-slate-700">{aviso}</p>}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </div>
        <div className="flex items-center gap-3 border-y border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-500">
          <input type="checkbox" aria-label="Elegir todos los de esta página" className="h-[18px] w-[18px]"
            checked={paginaEntera} onChange={(e) => alternar(filas, e.target.checked)} />
          Producto
        </div>
        {cargando && <p role="status" className="px-4 py-6 text-sm text-slate-500">Cargando…</p>}
        {!cargando && filas.length === 0 && !error && <p className="px-4 py-6 text-sm text-slate-500">Ningún producto en este filtro.</p>}
        <ul>
          {filas.map((f) => (
            <li key={f.id} className="flex items-center gap-3 border-b border-slate-100 px-4 py-2">
              <input type="checkbox" aria-label={`Elegir ${f.nombre}`} className="h-[18px] w-[18px] flex-none"
                checked={seleccion.has(f.id)} onChange={(e) => alternar([f], e.target.checked)} />
              <ImagenProducto url={f.imagen_miniatura_url || f.imagen_url} urlCompleta={f.imagen_url} nombre={f.nombre} className="sin-mini h-12 w-12 flex-none rounded-lg" ampliable />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold leading-snug">{f.nombre}</p>
                <p className="mt-0.5 font-mono text-xs text-slate-500">{textoCodigo(f, catalogos.defaults)}</p>
              </div>
              {f.guardada && <Guardada fuera={!coincideFiltro(f, filtro)} />}
              <Pill fila={f} />
              <button type="button" onClick={() => onRevisar(f)} className="min-h-10 flex-none rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">Revisar</button>
            </li>
          ))}
        </ul>
        <div className="p-4"><Paginas pagina={pagina} total={total} onPagina={setPagina} /></div>
      </section>
      {accion && (
        <DialogoLote accion={accion} elegidas={elegidas} catalogos={catalogos} aplicando={aplicando} error={errorLote}
          onClose={() => setAccion(null)} onAplicar={aplicar} />
      )}
    </div>
  );
}

// ─── Pantalla ───────────────────────────────────────────────────────────────

export default function HomologacionSinApp() {
  const [pestana, setPestana] = useState("asistente");
  const [catalogos, setCatalogos] = useState(null);
  const [error, setError] = useState(null);
  const [elegido, setElegido] = useState(null); // { fila, en }
  const [revision, setRevision] = useState(0);
  const [parches, setParches] = useState(() => new Map());
  const [contadores, setContadores] = useState({ datos: null, error: null, revision: -1 });
  const [visitadas, setVisitadas] = useState(() => new Set(["asistente"]));
  const releer = useCallback(() => setRevision((r) => r + 1), []);
  const elegir = useCallback((fila) => setElegido(fila ? { fila, en: Date.now() } : null), []);
  const irA = (id) => { setPestana(id); setVisitadas((v) => (v.has(id) ? v : new Set([...v, id]))); };

  useEffect(() => {
    cargarCatalogos()
      .then((c) => {
        if (!c?.defaults?.producto) throw new Error("La base no devolvió la regla por defecto SIN.");
        setCatalogos(c);
      })
      .catch((e) => setError(mensajeErrorSin(e)));
  }, []);

  // Contadores: al entrar por primera vez a Prehomologación y en cada relectura.
  const pideContadores = visitadas.has("prehomologacion");
  useEffect(() => {
    if (!pideContadores) return undefined;
    let vigente = true;
    cargarContadores()
      .then((d) => { if (vigente) setContadores({ datos: d, error: null, revision }); })
      .catch((e) => { if (vigente) setContadores((c) => ({ ...c, error: mensajeErrorSin(e), revision })); });
    return () => { vigente = false; };
  }, [pideContadores, revision]);

  // Red de seguridad: si la pestaña estuvo oculta 5 minutos o más, se relee al volver.
  useEffect(() => {
    let ocultaDesde = document.visibilityState === "hidden" ? Date.now() : null;
    const alCambiar = () => {
      if (document.visibilityState === "hidden") { ocultaDesde ??= Date.now(); return; }
      if (ocultaDesde != null && Date.now() - ocultaDesde >= OCULTA_PARA_RELEER_MS) releer();
      ocultaDesde = null;
    };
    document.addEventListener("visibilitychange", alCambiar);
    return () => document.removeEventListener("visibilitychange", alCambiar);
  }, [releer]);

  // Cambio guardado: parchea filas y contadores en memoria, sin pedir nada al servidor.
  const registrarCambio = useCallback((pares) => {
    const en = Date.now();
    setParches((actual) => {
      const nuevo = new Map(actual);
      for (const { despues } of pares) {
        const fila = { ...despues };
        delete fila.guardada;
        nuevo.set(fila.id, { fila, en });
      }
      return nuevo;
    });
    setContadores((c) => ({ ...c, datos: contadoresTrasCambio(c.datos, pares) }));
  }, []);

  return (
    <div className="mx-auto max-w-[1320px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-[13px] text-slate-600">Cómo sale cada producto en la factura en línea · solo admin</p>
        <div role="tablist" className="flex gap-1 rounded-xl bg-slate-200/70 p-1">
          {[["asistente", "Declarar paso a paso"], ["prehomologacion", "Prehomologación del catálogo"]].map(([id, texto]) => (
            <button key={id} type="button" role="tab" aria-selected={pestana === id} onClick={() => irA(id)}
              className={`min-h-10 rounded-lg px-3.5 py-2 text-[13px] font-semibold ${pestana === id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>
              {texto}
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">No se pudo cargar Homologación SIN: {error}</p>}
      {!catalogos && !error && <p role="status" className="text-sm text-slate-500">Cargando catálogos del SIN…</p>}
      {/* Las pestañas visitadas quedan montadas (ocultas): cambiar de pestaña no relee el listado. */}
      {catalogos && (
        <div hidden={pestana !== "asistente"}>
          <PestanaAsistente catalogos={catalogos} elegido={elegido} onElegir={elegir} revision={revision} parches={parches}
            onCambio={registrarCambio} onReleer={releer} />
        </div>
      )}
      {catalogos && visitadas.has("prehomologacion") && (
        <div hidden={pestana !== "prehomologacion"}>
          <PestanaPrehomologacion catalogos={catalogos} revision={revision} parches={parches} contadores={contadores}
            onCambio={registrarCambio} onActualizar={releer} actualizando={contadores.revision !== revision}
            onRevisar={(fila) => { elegir(fila); irA("asistente"); window.scrollTo({ top: 0 }); }} />
        </div>
      )}
      <AyudaSin />
    </div>
  );
}
