// Asistente «Declarar paso a paso»: tipo → actividad → código → unidades → revisar.
// Se usa en la pantalla Homologación SIN y como modal desde Editar producto.
import { useEffect, useState } from "react";
import { Check, Loader, Lock } from "lucide-react";
import { supabase } from "./supabaseClient";
import CatalogDialog from "./CatalogDialog";
import ImagenProducto from "./ImagenProducto";
import { useUsuarioActual } from "./lib/useAuth";
import { useTrabajoEnCurso } from "./lib/trabajoEnCurso";
import { payloadCambioTipo } from "./lib/libros";
import {
  ORIGENES, cargarProductoSin, datosDesdeFila, descripcionCodigo, detalleXml, guardarHomologacion, lineaFactura,
  mensajeErrorSin, origenDe, unidadCorta,
} from "./lib/homologacionSin";
import "./homologacion.css";

const PASOS = ["Tipo de bien", "Actividad", "Producto SIN", "Unidades", "Revisar"];
const PISTAS = ["Elegí el tipo para seguir", "Elegí una actividad", "Elegí un código SIN", "Cada presentación necesita su unidad", "Todo listo para guardar"];

const normalizar = (t) => String(t ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const tipoDe = (p) => (p.tipo === "libro" ? "libro" : "producto");

// Declaración tal como está guardada. modo: default | codigo | pendiente | null (falta elegir).
function declaracionDe(producto, catalogos) {
  const tipo = tipoDe(producto);
  return {
    actividad: producto.actividad_sin ?? catalogos.defaults[tipo].actividad,
    codigo: producto.codigo_producto_sin,
    modo: producto.homologacion_pendiente ? "pendiente" : producto.codigo_producto_sin ? "codigo" : "default",
    nota: producto.homologacion_nota ?? "",
  };
}

const opcionCls = (activa) =>
  `sin-tarjeta flex w-full min-h-12 items-center gap-3 rounded-xl border-2 px-3.5 py-3 text-left ${activa ? "border-blue-600 bg-blue-50" : "border-slate-200 bg-white hover:border-slate-300"}`;
const Sugerida = ({ children }) => <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">{children}</span>;

function declaracionInicial(d, catalogos) {
  return {
    tipo: tipoDe(d.producto), libroOk: false, categoriaId: "",
    ...declaracionDe(d.producto, catalogos),
    unidades: Object.fromEntries(d.presentaciones.map((p) => [p.id, p.unidad_medida_sin ?? ""])),
  };
}

// `fila`: fila de homologacion_listado(). Si llega, el asistente arranca con ella y no
// vuelve a leer producto ni presentacion. Quien lo usa cambia la key al cambiar de producto.
export default function AsistenteSin({ productoId, fila, catalogos, onGuardado, onCerrar, onSiguiente }) {
  const puedeCambiarTipo = useUsuarioActual()?.rol === "admin"; // mismo permiso que en Editar producto
  const [inicio] = useState(() => {
    if (!fila) return null;
    const d = datosDesdeFila(fila);
    return { datos: d, decl: declaracionInicial(d, catalogos) };
  });
  const [datos, setDatos] = useState(inicio?.datos ?? null);
  const [errorCarga, setErrorCarga] = useState(null);
  const [categorias, setCategorias] = useState([]);
  const [paso, setPaso] = useState(1);
  const [decl, setDecl] = useState(inicio?.decl ?? null);
  const [guardada, setGuardada] = useState(inicio?.decl ?? null);
  const [busqueda, setBusqueda] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const [hecho, setHecho] = useState(false);
  const desdeFila = inicio != null;

  useEffect(() => {
    if (desdeFila) return undefined;
    let vigente = true;
    cargarProductoSin(productoId)
      .then((d) => {
        if (!vigente) return;
        const inicial = declaracionInicial(d, catalogos);
        setDatos(d);
        setDecl(inicial);
        setGuardada(inicial);
      })
      .catch((e) => { if (vigente) setErrorCarga(mensajeErrorSin(e)); });
    return () => { vigente = false; };
  }, [productoId, catalogos, desdeFila]);

  // Con cambios sin guardar, el aviso de versión nueva no deja recargar.
  useTrabajoEnCurso(guardando || (decl != null && JSON.stringify(decl) !== JSON.stringify(guardada)));

  const cambiaALibro = decl?.tipo === "libro" && datos && tipoDe(datos.producto) !== "libro";
  useEffect(() => {
    if (!cambiaALibro) return;
    supabase.from("libro_categoria").select("id, nombre").eq("activo", true).order("orden")
      .then(({ data }) => setCategorias(data || []));
  }, [cambiaALibro]);

  if (errorCarga) return <p role="alert" className="p-6 text-sm text-red-700">{errorCarga}</p>;
  if (!decl) return <p role="status" className="flex items-center gap-2 p-6 text-sm text-slate-500"><Loader size={16} className="animate-spin" />Cargando producto…</p>;

  const { producto, presentaciones } = datos;
  const original = tipoDe(producto);
  const regla = catalogos.defaults[decl.tipo];
  const sector = decl.tipo === "libro" ? 8 : 1;
  // Sector 8: solo la actividad de libros. Sector 1: el resto.
  const actividades = catalogos.actividades.filter((a) => (a.codigo === catalogos.defaults.libro.actividad) === (sector === 8));
  const sugerida = original === decl.tipo ? producto.actividad_sin ?? regla.actividad : regla.actividad;
  const codigos = catalogos.productos
    .filter((c) => c.actividad === decl.actividad)
    .filter((c) => !busqueda.trim() || normalizar(`${c.codigo} ${c.descripcion}`).includes(normalizar(busqueda.trim())));
  const conUnidad = presentaciones.map((p) => ({ ...p, unidad_medida_sin: decl.unidades[p.id] || null }));

  // Lo que se guarda y lo que saldrá en la factura (un pendiente usa la regla por defecto).
  const propio = decl.modo === "codigo";
  const factura = propio ? { actividad: decl.actividad, codigo: decl.codigo } : { actividad: regla.actividad, codigo: regla.codigo };
  const origen = origenDe({ tipo: decl.tipo, pendiente: decl.modo === "pendiente", codigo_producto_sin: propio ? decl.codigo : null });

  const valido = [
    decl.tipo === original || decl.tipo === "producto" || (decl.libroOk && Boolean(decl.categoriaId)),
    Boolean(decl.actividad),
    decl.modo === "default" || decl.modo === "pendiente" || (propio && Boolean(decl.codigo)),
    presentaciones.every((p) => decl.unidades[p.id]),
    true,
  ];
  const cambiar = (cambios) => setDecl((d) => ({ ...d, ...cambios }));
  const irA = (n) => { setPaso(n); setBusqueda(""); setError(null); };

  function elegirTipo(tipo) {
    if (tipo === decl.tipo) return;
    const base = tipo === original
      ? declaracionDe(producto, catalogos)
      : { actividad: catalogos.defaults[tipo].actividad, codigo: null, modo: "default", nota: "" };
    cambiar({ tipo, libroOk: false, categoriaId: "", ...base });
  }

  function elegirActividad(codigo) {
    if (codigo === decl.actividad) return;
    if (codigo === regla.actividad) cambiar({ actividad: codigo, codigo: null, modo: "default" });
    else if (codigo === producto.actividad_sin) cambiar({ actividad: codigo, codigo: producto.codigo_producto_sin, modo: "codigo" });
    else cambiar({ actividad: codigo, codigo: null, modo: null });
  }

  // Elegir el mismo par de la regla por defecto no crea una excepción.
  function elegirCodigo(codigo) {
    if (decl.actividad === regla.actividad && codigo === regla.codigo) cambiar({ codigo: null, modo: "default" });
    else cambiar({ codigo, modo: "codigo" });
  }

  async function guardar() {
    setGuardando(true);
    setError(null);
    let tipoCambiado = null;
    try {
      if (decl.tipo !== original) {
        const payload = {
          ...payloadCambioTipo(decl.tipo, { categoriaId: decl.categoriaId }),
          actualizado_en: new Date().toISOString(),
        };
        const { error: errTipo } = await supabase.from("producto").update(payload).eq("id", producto.id);
        if (errTipo) throw errTipo;
        tipoCambiado = payload;
      }
      const declaracion = {
        tipo: decl.tipo,
        actividad: propio ? decl.actividad : null,
        codigo: propio ? decl.codigo : null,
        pendiente: decl.modo === "pendiente",
        nota: decl.modo === "default" ? null : decl.nota.trim() || null,
      };
      const cambiadas = presentaciones.filter((p) => decl.unidades[p.id] !== (p.unidad_medida_sin ?? ""));
      await guardarHomologacion(producto.id, {
        actividad: declaracion.actividad,
        codigo: declaracion.codigo,
        pendiente: declaracion.pendiente,
        nota: declaracion.nota,
        unidades: cambiadas.map((p) => ({ presentacion_id: p.id, unidad: decl.unidades[p.id] })),
      });
      setGuardada(decl);
      setHecho(true);
      // `declaracion` solo llega si la homologación quedó guardada: con ella se parchea la fila.
      onGuardado?.({
        productoId: producto.id, tipoCambiado,
        declaracion: { ...declaracion, unidades: Object.fromEntries(cambiadas.map((p) => [p.id, decl.unidades[p.id]])) },
      });
    } catch (e) {
      setError(`${tipoCambiado ? "El tipo se cambió, pero no se guardó la homologación. " : ""}${mensajeErrorSin(e)}`);
      if (tipoCambiado) onGuardado?.({ productoId: producto.id, tipoCambiado });
    } finally {
      setGuardando(false);
    }
  }

  const lineaFinal = `${decl.modo === "pendiente" ? "en blanco (pendiente)" : `${factura.actividad} · ${factura.codigo ?? "código sin confirmar"}`} · sector ${sector}`;

  return (
    <div className="sin-asistente overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="px-4 pt-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <ImagenProducto url={producto.imagen_miniatura_url || producto.imagen_url} urlCompleta={producto.imagen_url}
              nombre={producto.nombre} className="sin-foto-chica" ampliable />
            <div className="min-w-0">
              <p className="text-xs text-slate-500">Declarando</p>
              <h2 className="mt-0.5 text-lg font-bold leading-snug">{producto.nombre}</h2>
            </div>
          </div>
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${ORIGENES[origen].clase}`}>{ORIGENES[origen].texto}</span>
        </div>
        <ol className="mt-5 grid grid-cols-5 gap-1 sm:gap-2">
          {PASOS.map((texto, i) => {
            const n = i + 1;
            const completo = n < paso;
            return (
              <li key={texto}>
                <button type="button" disabled={!completo} onClick={() => irA(n)} aria-current={n === paso ? "step" : undefined}
                  className={`flex min-h-11 w-full flex-col items-center gap-1.5 rounded-xl p-2 sm:flex-row ${n === paso ? "bg-blue-50" : ""}`}>
                  <span className={`flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-bold ${completo ? "bg-green-700 text-white" : n === paso ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-600"}`}>
                    {completo ? <Check size={14} aria-hidden="true" /> : n}
                  </span>
                  <span className={`text-center text-[11px] font-semibold leading-tight sm:text-left sm:text-xs ${n <= paso ? "text-slate-900" : "text-slate-500"}`}>{texto}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="mt-3.5 h-1 overflow-hidden rounded bg-slate-200" role="progressbar" aria-label="Avance" aria-valuemin={1} aria-valuemax={5} aria-valuenow={paso}>
          <div className="sin-barra h-1 rounded bg-blue-600" style={{ width: `${((paso - 1) / 4) * 100}%` }} />
        </div>
      </div>

      <div className="min-h-[430px] p-4 sm:p-6">
        <section key={paso} className="sin-paso">
          {paso === 1 && (
            <>
              <h3 className="text-base font-bold">1 · ¿Qué tipo de bien es?</h3>
              <p className="mb-4 mt-1 text-sm text-slate-500">Define el documento sector: los libros van en una factura aparte (Tasa Cero, sin IVA).</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ["producto", "Producto", "Documento sector 1 · Compra-Venta", "Papelería, tintas, mochilas, electrónicos, regalos… todo lo que no es un libro impreso.", "border-blue-600 bg-blue-50"],
                  ["libro", "Libro", "Documento sector 8 · Tasa Cero", "Textos escolares, novelas, Baldor, caligrafía, Coquito. Nunca se deduce del nombre.", "border-violet-600 bg-violet-50"],
                ].map(([id, titulo, subtitulo, ejemplo, activa]) => (
                  <button key={id} type="button" aria-pressed={decl.tipo === id} disabled={!puedeCambiarTipo && decl.tipo !== id}
                    onClick={() => elegirTipo(id)}
                    className={`sin-tarjeta min-h-28 rounded-2xl border-2 p-4 text-left disabled:opacity-60 ${decl.tipo === id ? activa : "border-slate-200 bg-white"}`}>
                    <span className="block text-[15px] font-bold">{titulo}</span>
                    <span className="mt-1 block text-[13px] text-slate-500">{subtitulo}</span>
                    <span className="mt-2.5 block text-xs text-slate-600">{ejemplo}</span>
                  </button>
                ))}
              </div>
              {!puedeCambiarTipo && (
                <p className="mt-3 flex items-center gap-2 text-xs text-slate-500"><Lock size={13} aria-hidden="true" />Cambialo desde Editar producto</p>
              )}
              {cambiaALibro && (
                <div className="mt-3.5 space-y-2">
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-3">
                    <input type="checkbox" className="mt-0.5 h-[18px] w-[18px]" checked={decl.libroOk} onChange={(e) => cambiar({ libroOk: e.target.checked })} />
                    <span className="text-[13px] leading-snug text-violet-900">Confirmo que es un <strong>libro impreso</strong>. Un cuaderno, libro de actas, agenda o archivador es papelería y va en sector 1.</span>
                  </label>
                  <select aria-label="Categoría del libro" value={decl.categoriaId} onChange={(e) => cambiar({ categoriaId: e.target.value })}
                    className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    <option value="">Elegí una categoría</option>
                    {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select>
                  <p className="text-xs text-amber-800">Al guardar se borrarán los precios de mayoreo, institucional, corporativo y municipal. Solo quedará el precio de venta.</p>
                </div>
              )}
              {original === "libro" && decl.tipo === "producto" && (
                <p className="mt-3 text-xs text-amber-800">Al guardar se borrarán la categoría, el autor y la edición del libro. Los precios de canal se cargan después.</p>
              )}
            </>
          )}

          {paso === 2 && (
            <>
              <h3 className="text-base font-bold">2 · Actividad económica</h3>
              <p className="mb-4 mt-1 text-sm text-slate-500">Solo se muestran las actividades del padrón de CATION habilitadas para el sector {sector}.</p>
              <div className="flex flex-col gap-2">
                {actividades.map((a) => (
                  <button key={a.codigo} type="button" aria-pressed={decl.actividad === a.codigo} onClick={() => elegirActividad(a.codigo)} className={opcionCls(decl.actividad === a.codigo)}>
                    <span className="min-w-20 font-mono text-[13px] font-medium">{a.codigo}</span>
                    <span className="flex-1 text-[13px]">{a.descripcion}</span>
                    {a.codigo === sugerida && <Sugerida>Sugerida</Sugerida>}
                  </button>
                ))}
              </div>
            </>
          )}

          {paso === 3 && (
            <>
              <h3 className="text-base font-bold">3 · Código de producto SIN</h3>
              <p className="mb-3.5 mt-1 text-sm text-slate-500">Catálogo del SIN para la actividad <strong className="font-mono text-slate-900">{decl.actividad}</strong>. Actividad y código se guardan juntos: la base rechaza un par que el SIN no tenga.</p>
              <label htmlFor="sin-buscar-codigo" className="mb-1.5 block text-xs font-semibold text-slate-700">Buscar por código o descripción</label>
              <input id="sin-buscar-codigo" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Ej.: papelería, 1003646, ratones…"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
              <div className="mt-3 flex flex-col gap-2">
                {codigos.map((c) => {
                  const porDefecto = decl.actividad === regla.actividad && c.codigo === regla.codigo;
                  const activa = (propio && decl.codigo === c.codigo) || (decl.modo === "default" && porDefecto);
                  return (
                    <button key={c.codigo} type="button" aria-pressed={activa} onClick={() => elegirCodigo(c.codigo)} className={opcionCls(activa)}>
                      <span className="min-w-20 font-mono text-[13px] font-medium">{c.codigo}</span>
                      <span className="flex-1 text-[13px] leading-snug">{c.descripcion}</span>
                      {porDefecto && <Sugerida>Sugerido</Sugerida>}
                    </button>
                  );
                })}
                {codigos.length === 0 && (
                  <p className="rounded-xl bg-slate-50 p-3.5 text-sm text-slate-500">
                    {busqueda.trim() ? `Ningún código de esta actividad coincide con “${busqueda.trim()}”.` : "Todavía no hay códigos cargados para esta actividad."}
                  </p>
                )}
              </div>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <button type="button" aria-pressed={decl.modo === "default"} onClick={() => { setBusqueda(""); cambiar({ actividad: regla.actividad, codigo: null, modo: "default" }); }}
                  className="min-h-11 rounded-xl border border-dashed border-slate-400 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 aria-pressed:border-solid aria-pressed:border-blue-600 aria-pressed:bg-blue-50">
                  Volver a la regla por defecto ({regla.actividad} · {regla.codigo ?? "sin código confirmado"})
                </button>
                <button type="button" aria-pressed={decl.modo === "pendiente"} onClick={() => cambiar({ codigo: null, modo: "pendiente" })}
                  className="min-h-11 rounded-xl border border-dashed border-red-300 bg-white px-3.5 py-2 text-sm font-medium text-red-800 aria-pressed:border-solid aria-pressed:border-red-600 aria-pressed:bg-red-50">
                  Dejar en blanco (pendiente)
                </button>
              </div>
              {decl.modo === "pendiente" && (
                <label className="mt-3 block text-xs font-semibold text-slate-700">Nota (opcional)
                  <input value={decl.nota} onChange={(e) => cambiar({ nota: e.target.value })} placeholder="Consulta a Impuestos"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-normal" />
                </label>
              )}
            </>
          )}

          {paso === 4 && (
            <>
              <h3 className="text-base font-bold">4 · Unidad de medida por presentación</h3>
              <p className="mb-3.5 mt-1 text-sm text-slate-500">El código SIN es del producto; la unidad es de cómo se vende. Cada presentación lleva la suya.</p>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[620px] text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                      {["Presentación", "Contiene", "Unidad SIN", "Así sale en la factura"].map((t) => <th key={t} className="px-3.5 py-2.5 font-semibold">{t}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {conUnidad.map((p) => (
                      <tr key={p.id} className="border-t border-slate-200">
                        <td className="px-3.5 py-2.5 font-semibold">{p.nombre}</td>
                        <td className="px-3.5 py-2.5 text-slate-600">{Number(p.factor_unidad_base) === 1 ? "1 unidad" : `${Number(p.factor_unidad_base)} unidades`}</td>
                        <td className="px-3.5 py-2.5">
                          <select aria-label={`Unidad SIN de ${p.nombre}`} value={decl.unidades[p.id]}
                            onChange={(e) => cambiar({ unidades: { ...decl.unidades, [p.id]: e.target.value } })}
                            className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[13px]">
                            <option value="">Elegir…</option>
                            {catalogos.unidades.map((u) => <option key={u.codigo} value={u.codigo}>{u.codigo} · {u.descripcion}</option>)}
                          </select>
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-xs">{lineaFactura(p, producto.precio_base, catalogos)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-[13px] leading-relaxed text-blue-900">
                  <strong className="mb-1 block">¿Una caja de marcadores sigue siendo “unidad”?</strong>
                  No. Se factura como la vendés: <strong>1 CAJA</strong> al precio de la caja. El código SIN sigue siendo el mismo (papelería); solo cambia la unidad y la cantidad.
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-[13px] leading-relaxed text-amber-900">
                  <strong className="mb-1 block">Excepción: el estuche</strong>
                  Un set que el cliente compra como un solo artículo (12 colores en estuche) es <strong>1 UNIDAD (BIENES)</strong>. Si abrís la caja y vendés sueltos, cada uno es UNIDAD.
                </div>
              </div>
            </>
          )}

          {paso === 5 && (
            <>
              <h3 className="text-base font-bold">5 · Revisar y guardar</h3>
              <p className="mb-4 mt-1 text-sm text-slate-500">Queda registrado quién lo homologó y cuándo. Solo un admin puede guardar.</p>
              <div className="flex flex-wrap gap-4">
                <figure className="w-[220px] flex-none">
                  <ImagenProducto url={producto.imagen_url} urlCompleta={producto.imagen_url} nombre={producto.nombre} className="sin-foto-grande" ampliable />
                  <figcaption className="mt-2 text-xs leading-snug text-slate-500">Mirá la foto antes de guardar: confirma que el código y la unidad corresponden a lo que realmente se vende.</figcaption>
                </figure>
                <dl className="grid flex-[1_1_260px] grid-cols-[auto_1fr] content-start gap-x-4 gap-y-2 text-[13px]">
                  <dt className="text-slate-500">Documento sector</dt><dd className="font-semibold">{sector === 8 ? "8 · Tasa Cero (factura aparte)" : "1 · Compra-Venta"}</dd>
                  <dt className="text-slate-500">Actividad</dt><dd className="font-semibold">{factura.actividad} · {catalogos.actividades.find((a) => a.codigo === factura.actividad)?.descripcion}</dd>
                  <dt className="text-slate-500">Producto SIN</dt>
                  <dd className="font-semibold">{decl.modo === "pendiente" ? "En blanco · consulta a Impuestos" : factura.codigo ? `${factura.codigo} · ${descripcionCodigo(catalogos, factura.actividad, factura.codigo)}` : "Sin código confirmado"}</dd>
                  <dt className="text-slate-500">Unidades</dt><dd className="font-semibold">{conUnidad.map((p) => `${p.nombre} → ${unidadCorta(catalogos, p.unidad_medida_sin)}`).join(" · ")}</dd>
                  <dt className="text-slate-500">Origen</dt><dd className="font-semibold">{ORIGENES[origen].texto}</dd>
                </dl>
                <div className="min-w-0 flex-[1_1_320px]">
                  <p className="mb-1.5 text-xs font-semibold text-slate-700">Detalle que enviará el siat-service</p>
                  {decl.modo === "pendiente" && decl.tipo !== "libro" && <p className="mb-1.5 text-xs text-slate-500">Mientras esté pendiente, se factura con la regla por defecto.</p>}
                  <pre className="max-h-72 overflow-auto rounded-xl bg-slate-900 p-3.5 font-mono text-xs leading-relaxed text-slate-200">
                    {detalleXml({ producto, presentaciones: conUnidad, ...factura, sector, catalogos })}
                  </pre>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {error && <p role="alert" className="border-t border-red-200 bg-red-50 px-6 py-3 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-4 sm:px-6">
        <button type="button" onClick={() => irA(paso - 1)} disabled={paso === 1}
          className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50">Atrás</button>
        <span className="text-xs text-slate-500">{PISTAS[paso - 1]}</span>
        {paso < 5 ? (
          <button type="button" onClick={() => irA(paso + 1)} disabled={!valido[paso - 1]}
            className="min-h-11 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white disabled:bg-slate-300 disabled:text-slate-600">Siguiente</button>
        ) : (
          <button type="button" onClick={guardar} disabled={guardando || !valido.every(Boolean)}
            className="min-h-11 rounded-xl bg-green-700 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {guardando ? "Guardando…" : "Guardar homologación"}
          </button>
        )}
      </div>

      {hecho && (
        <CatalogDialog label="Homologación guardada" onClose={() => { setHecho(false); onCerrar?.(); }} className="sin-dialogo">
          <div className="sin-pop text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path className="sin-trazo" d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </div>
            <h3 className="mb-1 mt-4 text-lg font-bold">Homologación guardada</h3>
            <p className="text-[13px] text-slate-500">{producto.nombre}</p>
            <p className="mt-2.5 font-mono text-xs">{lineaFinal}</p>
            <p className="mt-1 font-mono text-xs">{conUnidad.map((p) => `${p.nombre}: ${p.unidad_medida_sin}`).join(" · ")}</p>
            <div className="mt-5 flex flex-col gap-2">
              {onSiguiente && (
                <button type="button" onClick={() => { setHecho(false); onSiguiente(); }} className="min-h-11 rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white">Declarar el siguiente producto</button>
              )}
              <button type="button" onClick={() => { setHecho(false); onCerrar?.(); }} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700">Cerrar</button>
            </div>
          </div>
        </CatalogDialog>
      )}
    </div>
  );
}
