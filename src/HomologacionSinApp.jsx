// Pantalla «Homologación SIN» (solo admin): asistente paso a paso y prehomologación en lote.
import { useCallback, useEffect, useState } from "react";
import { Download, Loader, Search } from "lucide-react";
import AsistenteSin from "./AsistenteSin";
import AyudaSin from "./AyudaSin";
import CatalogDialog from "./CatalogDialog";
import ImagenProducto from "./ImagenProducto";
import {
  FILTROS, ORIGENES, asignarHomologacion, cargarCatalogos, cargarContadores, cargarListado,
  cargarListadoCompleto, csvHomologacion, mensajeErrorSin, origenDe, textoCodigo,
} from "./lib/homologacionSin";
import "./homologacion.css";

const POR_PAGINA = 50;
const miles = (n) => Number(n ?? 0).toLocaleString("es-BO");

function Pill({ fila }) {
  const o = ORIGENES[origenDe(fila)];
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${o.clase}`}>{o.texto}</span>;
}

// Página del listado con espera corta al escribir. `revision` fuerza la relectura.
function useListado(filtro, busqueda, pagina, revision) {
  const [estado, setEstado] = useState({ filas: [], total: 0, cargando: true, error: null });
  useEffect(() => {
    let vigente = true;
    const espera = setTimeout(() => {
      cargarListado({ filtro, busqueda, offset: pagina * POR_PAGINA, limite: POR_PAGINA })
        .then((r) => { if (vigente) setEstado({ filas: r?.filas ?? [], total: r?.total ?? 0, cargando: false, error: null }); })
        .catch((e) => { if (vigente) setEstado({ filas: [], total: 0, cargando: false, error: mensajeErrorSin(e) }); });
    }, busqueda ? 300 : 0);
    return () => { vigente = false; clearTimeout(espera); };
  }, [filtro, busqueda, pagina, revision]);
  return estado;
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

function Buscador({ valor, onCambio }) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3">
      <Search size={15} className="text-slate-400" aria-hidden="true" />
      <input aria-label="Buscar producto" value={valor} onChange={(e) => onCambio(e.target.value)} placeholder="Buscar por nombre o SKU"
        className="min-h-10 min-w-0 flex-1 border-0 bg-transparent text-sm outline-none" />
    </label>
  );
}

// ─── Pestaña «Declarar paso a paso» ─────────────────────────────────────────

function PestanaAsistente({ catalogos, elegido, onElegir, revision, onGuardado }) {
  const [busqueda, setBusqueda] = useState("");
  const [pagina, setPagina] = useState(0);
  const [vuelta, setVuelta] = useState(0);
  const { filas, total, cargando, error } = useListado("todos", busqueda, pagina, revision);
  const activo = elegido ?? filas[0]?.id ?? null;
  const siguiente = () => {
    const i = filas.findIndex((f) => f.id === activo);
    onElegir((filas[i + 1] ?? filas[0])?.id ?? null);
  };

  return (
    <div className="flex flex-wrap items-start gap-5">
      <aside className="flex min-w-0 max-w-[360px] flex-[1_1_300px] flex-col gap-2.5 max-lg:max-w-none" aria-label="Productos">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Productos reales del catálogo</p>
        <Buscador valor={busqueda} onCambio={(v) => { setBusqueda(v); setPagina(0); }} />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {cargando && <p role="status" className="text-sm text-slate-500">Cargando…</p>}
        <div className="flex max-h-[560px] flex-col gap-2 overflow-y-auto p-0.5">
          {filas.map((f) => (
            <button key={f.id} type="button" aria-pressed={activo === f.id} onClick={() => onElegir(f.id)}
              className={`sin-tarjeta block w-full flex-none rounded-xl border-2 bg-white px-3.5 py-3 text-left ${activo === f.id ? "border-blue-600" : "border-slate-200"}`}>
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">#{f.id} · {f.presentaciones.length} {f.presentaciones.length === 1 ? "presentación" : "presentaciones"}</span>
                <Pill fila={f} />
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
        {activo != null && (
          <AsistenteSin key={`${activo}-${vuelta}`} productoId={activo} catalogos={catalogos}
            onGuardado={() => { onElegir(activo); onGuardado(); }}
            onCerrar={() => setVuelta((v) => v + 1)}
            onSiguiente={() => { siguiente(); setVuelta((v) => v + 1); }} />
        )}
      </div>
    </div>
  );
}

// ─── Diálogo de acciones en lote ────────────────────────────────────────────

function DialogoLote({ accion, seleccion, catalogos, onClose, onAplicar, aplicando, error }) {
  const ids = [...seleccion.keys()];
  const tipos = new Set(seleccion.values());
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

function Contadores({ revision }) {
  const [c, setC] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let vigente = true;
    cargarContadores()
      .then((d) => { if (vigente) { setC(d); setError(null); } })
      .catch((e) => { if (vigente) setError(mensajeErrorSin(e)); });
    return () => { vigente = false; };
  }, [revision]);
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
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
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {tarjetas.map(([titulo, valor, detalle, color]) => (
        <div key={titulo} className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">{titulo}</p>
          <p className={`mt-1.5 text-[28px] font-bold leading-tight ${color}`}>{c ? miles(valor) : "—"}</p>
          <p className="mt-1 text-xs text-slate-500">{detalle}</p>
        </div>
      ))}
    </div>
  );
}

function PestanaPrehomologacion({ catalogos, revision, onCambio, onRevisar }) {
  const [filtro, setFiltro] = useState("todos");
  const [busqueda, setBusqueda] = useState("");
  const [pagina, setPagina] = useState(0);
  const [seleccion, setSeleccion] = useState(() => new Map()); // id → tipo
  const [accion, setAccion] = useState(null);
  const [aplicando, setAplicando] = useState(false);
  const [errorLote, setErrorLote] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [exportando, setExportando] = useState(false);
  const { filas, total, cargando, error } = useListado(filtro, busqueda, pagina, revision);

  const reiniciar = () => { setPagina(0); setSeleccion(new Map()); setAviso(null); };
  const alternar = (filasElegidas, marcar) => setSeleccion((actual) => {
    const nueva = new Map(actual);
    for (const f of filasElegidas) {
      if (marcar) nueva.set(f.id, f.tipo === "libro" ? "libro" : "producto");
      else nueva.delete(f.id);
    }
    return nueva;
  });
  const paginaEntera = filas.length > 0 && filas.every((f) => seleccion.has(f.id));

  async function aplicar(ids, cambios) {
    setAplicando(true);
    setErrorLote(null);
    try {
      const n = await asignarHomologacion(ids, cambios);
      setAccion(null);
      setSeleccion(new Map());
      setAviso(`${miles(n)} ${n === 1 ? "producto actualizado" : "productos actualizados"}.`);
      onCambio();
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
      <Contadores revision={revision} />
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
          <div className="flex"><Buscador valor={busqueda} onCambio={(v) => { setBusqueda(v); reiniciar(); }} /></div>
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
              <Pill fila={f} />
              <button type="button" onClick={() => onRevisar(f.id)} className="min-h-10 flex-none rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">Revisar</button>
            </li>
          ))}
        </ul>
        <div className="p-4"><Paginas pagina={pagina} total={total} onPagina={setPagina} /></div>
      </section>
      {accion && (
        <DialogoLote accion={accion} seleccion={seleccion} catalogos={catalogos} aplicando={aplicando} error={errorLote}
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
  const [elegido, setElegido] = useState(null);
  const [revision, setRevision] = useState(0);
  const releer = useCallback(() => setRevision((r) => r + 1), []);

  useEffect(() => {
    cargarCatalogos()
      .then((c) => {
        if (!c?.defaults?.producto) throw new Error("La base no devolvió la regla por defecto SIN.");
        setCatalogos(c);
      })
      .catch((e) => setError(mensajeErrorSin(e)));
  }, []);

  return (
    <div className="mx-auto max-w-[1320px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-[13px] text-slate-600">Cómo sale cada producto en la factura en línea · solo admin</p>
        <div role="tablist" className="flex gap-1 rounded-xl bg-slate-200/70 p-1">
          {[["asistente", "Declarar paso a paso"], ["prehomologacion", "Prehomologación del catálogo"]].map(([id, texto]) => (
            <button key={id} type="button" role="tab" aria-selected={pestana === id} onClick={() => setPestana(id)}
              className={`min-h-10 rounded-lg px-3.5 py-2 text-[13px] font-semibold ${pestana === id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>
              {texto}
            </button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">No se pudo cargar Homologación SIN: {error}</p>}
      {!catalogos && !error && <p role="status" className="text-sm text-slate-500">Cargando catálogos del SIN…</p>}
      {catalogos && pestana === "asistente" && (
        <PestanaAsistente catalogos={catalogos} elegido={elegido} onElegir={setElegido} revision={revision} onGuardado={releer} />
      )}
      {catalogos && pestana === "prehomologacion" && (
        <PestanaPrehomologacion catalogos={catalogos} revision={revision} onCambio={releer}
          onRevisar={(id) => { setElegido(id); setPestana("asistente"); window.scrollTo({ top: 0 }); }} />
      )}
      <AyudaSin />
    </div>
  );
}
