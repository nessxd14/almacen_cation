/**
 * NuevoProducto.jsx — Brief WMS (unidades base): alta de productos ahora que
 * Shopify salió del circuito. Ronda 2: múltiples presentaciones extra,
 * código por presentación, y ficha técnica opcional.
 *
 * Invariantes de diseño (no negociables, ver brief):
 * - unidad_base es editable (texto libre, "unidad" por defecto) para dar de
 *   alta productos que se venden por metro/kilo — el tamaño de BULTO sigue
 *   viviendo siempre en `presentacion`, nunca en unidad_base.
 * - Siempre se crea la presentación base (factor 1, es_base), con el nombre
 *   de "¿Qué es 1 unidad?" (Hoja, Pieza…; "Unidad" si queda vacío) —
 *   sin ella fallan registrar_venta/registrar_entrada. No se puede editar
 *   ni borrar acá.
 * - Cada presentación extra: factor entero > 1, sin factores repetidos
 *   entre sí en el mismo producto.
 * - Código de la base va con tipo 'barra'; código de cada bulto, 'empaque'.
 * - Los 4 precios solo viajan en el payload si el usuario es admin (el
 *   trigger precio_solo_admin solo cubre UPDATE, no INSERT).
 * - La entrada inicial se registra por RPC (registrar_entrada), nunca por
 *   INSERT directo a stock_actual — el Kardex es append-only.
 * - ficha_md/ficha_actualizada_en no pasan por el trigger de precios —
 *   cualquier usuario logueado puede cargar la ficha.
 */

import { useState, useEffect, useMemo } from "react";
import { supabase } from "./supabaseClient";
import { ejecutarOperacion, asegurarAsignacion, labelUbicacion } from "./lib/operaciones";
import { useUsuarioActual } from "./lib/useAuth";
import EscanerCodigo from "./EscanerCodigo";
import CampoUnidadBase from "./CampoUnidadBase";
import ExitoAlta from "./ExitoAlta";
import AyudaSin from "./AyudaSin";
import { unidadSinSugerida, avisoSinUnidad } from "./lib/unidadSin";
import { useSucursal } from "./lib/useSucursal";
import { subirImagenProducto, tipoImagenValido } from "./lib/imagenProducto";
import {
  TIPO_PRODUCTO, TIPO_LIBRO, UNIDAD_LIBRO, formVacio, cambiarTipo, validarTipo,
  construirPayloadProducto, mensajeErrorProducto, ubicacionPorDefecto, lineaLibro,
} from "./lib/libros";
import {
  X, Save, Loader, AlertCircle, Package2, Barcode, Camera, Plus, Trash2,
  Store, Users, Building2, Briefcase, Boxes, FileText, ImagePlus, Lock,
} from "lucide-react";

const uuid = () => crypto.randomUUID ? crypto.randomUUID() : "tmp-" + Date.now() + "-" + Math.random().toString(16).slice(2);

// Dígito verificador EAN-13 — ataja el bug conocido de lectores que
// extraen un código de 13 dígitos con el último dígito corrupto (ej.
// OpenClaw: lee 6197208186473 cuando el código real es 6972081864731).
// Códigos que no tienen 13 dígitos (SKUs internos, códigos de empaque
// cortos, etc.) no son EAN-13 y no se validan acá.
function esEAN13Valido(codigo) {
  if (!/^\d{13}$/.test(codigo)) return true;
  const digitos = codigo.split("").map(Number);
  let suma = 0;
  for (let i = 0; i < 12; i++) suma += digitos[i] * (i % 2 === 0 ? 1 : 3);
  const verificador = (10 - (suma % 10)) % 10;
  return verificador === digitos[12];
}

// Deshace lo que ya se haya insertado si un paso posterior falla — en el
// orden inverso de creación (identificador -> presentacion -> producto),
// porque las FK no tienen ON DELETE CASCADE hacia producto/presentacion.
async function rollback(productoId, presentacionIds) {
  if (!productoId) return;
  if (presentacionIds?.length) {
    await supabase.from("identificador").delete().in("presentacion_id", presentacionIds);
    await supabase.from("presentacion").delete().in("id", presentacionIds);
  }
  await supabase.from("producto").delete().eq("id", productoId);
}

const inputCls = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none";

export default function NuevoProducto({ onClose, onCreado }) {
  const usuarioActual = useUsuarioActual();
  const { sucursales, nombreSucursal } = useSucursal();
  const esAdmin = usuarioActual?.rol === "admin";

  const [form, setForm] = useState(() => formVacio(TIPO_PRODUCTO));
  const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
  const esLibro = form.tipo === TIPO_LIBRO;
  const nombreUnidad = esLibro ? "Unidad" : (form.unidadBase.trim() || "Unidad");

  const [scanTarget, setScanTarget] = useState(null); // "base" | key de una fila extra
  const [categorias, setCategorias] = useState([]);

  const [ubicaciones, setUbicaciones] = useState([]);
  const [ubicacionManual, setUbicacionManual] = useState(false);

  // Portada / foto (solo admin, igual que en EditarProducto).
  const [foto, setFoto] = useState(null);
  const [errorFoto, setErrorFoto] = useState(null);
  const fotoUrl = useMemo(() => (foto ? URL.createObjectURL(foto) : null), [foto]);
  useEffect(() => () => { if (fotoUrl) URL.revokeObjectURL(fotoUrl); }, [fotoUrl]);

  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const [exito, setExito] = useState(null); // resumen del último alta
  const [creadoId, setCreadoId] = useState(null);

  useEffect(() => {
    if (!esLibro || categorias.length > 0) return;
    supabase.from("libro_categoria").select("id, nombre").eq("activo", true).order("orden")
      .then(({ data }) => setCategorias(data || []));
  }, [esLibro, categorias.length]);

  useEffect(() => {
    if (!form.mostrarEntrada || ubicaciones.length > 0) return;
    supabase.from("ubicacion")
      .select("id, codigo_zona, estante, nivel, compartimiento, sucursal_id")
      .eq("activo", true)
      .order("codigo_zona").order("estante").order("nivel").order("compartimiento")
      .then(({ data }) => setUbicaciones(data || []));
  }, [form.mostrarEntrada, ubicaciones.length]);

  // Ubicación por defecto (Tienda para libros) mientras no se haya elegido a mano.
  useEffect(() => {
    if (ubicacionManual || ubicaciones.length === 0) return;
    const id = ubicacionPorDefecto(ubicaciones, form.tipo, sucursales);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm((f) => (f.ubicacionId === id ? f : { ...f, ubicacionId: id }));
  }, [ubicaciones, form.tipo, sucursales, ubicacionManual]);

  const categoriasPorId = useMemo(() => new Map(categorias.map((c) => [c.id, c.nombre])), [categorias]);

  function agregarPresentacionExtra() {
    set("presentacionesExtra", [...form.presentacionesExtra, { key: uuid(), nombre: "", factor: "", codigo: "" }]);
  }
  function actualizarPresentacionExtra(key, campo, valor) {
    set("presentacionesExtra", form.presentacionesExtra.map((p) => p.key === key ? { ...p, [campo]: valor } : p));
  }
  function quitarPresentacionExtra(key) {
    set("presentacionesExtra", form.presentacionesExtra.filter((p) => p.key !== key));
  }

  function onScan(codigo) {
    const target = scanTarget;
    setScanTarget(null);
    if (!target) return;
    if (target === "base") set("codigo", codigo);
    else actualizarPresentacionExtra(target, "codigo", codigo);
  }

  function elegirFoto(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!tipoImagenValido(file)) { setError("Formato de foto no soportado — usá JPEG, PNG o WebP"); return; }
    setError(null);
    setFoto(file);
  }

  // Cierra el modal; si ya se creó algo, avisa para refrescar el catálogo.
  function cerrarModal() {
    if (creadoId != null) onCreado?.(creadoId);
    else onClose();
  }

  function reiniciar(tipo) {
    setExito(null);
    setError(null);
    setForm((f) => ({ ...formVacio(tipo), ubicacionId: f.ubicacionId }));
    setFoto(null);
    setErrorFoto(null);
  }

  async function crear() {
    setError(null);
    const { nombre, presentacionesExtra, mostrarEntrada, ubicacionId, cantidadInicial, codigo } = form;
    if (!nombre.trim()) { setError(esLibro ? "El título es obligatorio" : "El nombre es obligatorio"); return; }
    const errTipo = validarTipo(form);
    if (errTipo) { setError(errTipo); return; }

    for (const p of presentacionesExtra) {
      if (!p.nombre.trim()) { setError("Todas las presentaciones extra necesitan un nombre"); return; }
      const factor = Number(p.factor);
      if (!Number.isInteger(factor) || factor <= 1) {
        setError(`Factor inválido en "${p.nombre}" — debe ser un entero mayor a 1`); return;
      }
    }
    const factores = presentacionesExtra.map((p) => Number(p.factor));
    if (new Set(factores).size !== factores.length) {
      setError("No puede haber dos presentaciones con el mismo factor"); return;
    }

    if (mostrarEntrada) {
      if (!ubicacionId) { setError("Elegí una ubicación para la entrada inicial"); return; }
      if (!cantidadInicial || Number(cantidadInicial) <= 0) { setError("Cantidad inicial inválida"); return; }
    }

    const codigosAValidar = [
      codigo.trim() && { valor: codigo.trim(), label: esLibro ? "el ISBN" : "el código base" },
      ...presentacionesExtra.map((p) => p.codigo.trim() && { valor: p.codigo.trim(), label: `el código de "${p.nombre}"` }),
    ].filter(Boolean);

    for (const c of codigosAValidar) {
      if (!esEAN13Valido(c.valor)) {
        setError(`El dígito verificador de ${c.label} (${c.valor}) no coincide — revisá que el escaneo no haya quedado corrupto`);
        return;
      }
    }

    if (codigosAValidar.length > 0) {
      const { data: existentes, error: errorExistentes } = await supabase
        .from("identificador")
        .select("valor")
        .in("valor", codigosAValidar.map((c) => c.valor));
      if (errorExistentes) {
        setError("No se pudo verificar si el código ya existe en otro producto. Revisá la conexión e intentá de nuevo.");
        return;
      }
      if (existentes?.length) {
        const repetidos = [...new Set(existentes.map((e) => e.valor))].join(", ");
        const continuar = window.confirm(
          `Este código ya existe en otro producto: ${repetidos}. Los códigos ambiguos hacen que el escáner no sepa qué producto agregar. ¿Crear igual?`
        );
        if (!continuar) return;
      }
    }

    setGuardando(true);

    // Mismo nombre para producto.unidad_base y la presentación base.
    const payloadProducto = construirPayloadProducto(form, { esAdmin, ahoraIso: new Date().toISOString() });
    const nombreBase = payloadProducto.unidad_base;

    const { data: prod, error: errProd } = await supabase
      .from("producto").insert(payloadProducto).select("id").single();
    if (errProd) {
      setGuardando(false);
      setError(mensajeErrorProducto(errProd));
      return;
    }
    const productoId = prod.id;

    const { data: presBase, error: errBase } = await supabase
      .from("presentacion")
      .insert({ producto_id: productoId, nombre: nombreBase, factor_unidad_base: 1, es_base: true, unidad_medida_sin: unidadSinSugerida(nombreBase) })
      .select("id").single();
    if (errBase) {
      await rollback(productoId, []);
      setGuardando(false);
      setError("Error al crear la presentación base: " + errBase.message);
      return;
    }
    const presentacionesCreadas = [presBase.id];
    const idsPresExtra = [];

    for (const p of presentacionesExtra) {
      const { data: presRow, error: errPres } = await supabase
        .from("presentacion")
        .insert({
          producto_id: productoId, nombre: p.nombre.trim(), factor_unidad_base: Number(p.factor), es_base: false,
          unidad_medida_sin: unidadSinSugerida(p.nombre),
        })
        .select("id").single();
      if (errPres) {
        await rollback(productoId, presentacionesCreadas);
        setGuardando(false);
        setError(`Error al crear la presentación "${p.nombre}": ` + errPres.message);
        return;
      }
      presentacionesCreadas.push(presRow.id);
      idsPresExtra.push(presRow.id);
    }

    const codigos = [];
    if (codigo.trim()) codigos.push({ presentacion_id: presBase.id, valor: codigo.trim(), tipo: "barra", origen: "interno", es_principal: false });
    presentacionesExtra.forEach((p, i) => {
      if (p.codigo.trim()) codigos.push({ presentacion_id: idsPresExtra[i], valor: p.codigo.trim(), tipo: "empaque", origen: "interno", es_principal: false });
    });
    if (codigos.length > 0) {
      const { error: errCod } = await supabase.from("identificador").insert(codigos);
      if (errCod) {
        await rollback(productoId, presentacionesCreadas);
        setGuardando(false);
        setError("Error al guardar los códigos: " + errCod.message);
        return;
      }
    }

    let stock = null;
    if (mostrarEntrada) {
      const { error: errEntrada } = await ejecutarOperacion({
        modo: "ENTRADA",
        presentacionId: presBase.id,
        ubicacionId: Number(ubicacionId),
        cantidad: Number(cantidadInicial),
        referencia: "Alta de producto",
        usuario: usuarioActual.nombre,
      });
      if (errEntrada) {
        await rollback(productoId, presentacionesCreadas);
        setGuardando(false);
        setError("Error al registrar la entrada inicial: " + errEntrada.message);
        return;
      }
      await asegurarAsignacion(productoId, Number(ubicacionId));
      const u = ubicaciones.find((x) => String(x.id) === String(ubicacionId));
      stock = { cantidad: cantidadInicial, unidad: nombreBase, ubicacion: u ? labelUbicacion(u, { nombreSucursal }) : "—" };
    }

    // La foto es accesoria: si falla, el producto ya está creado.
    let imagenUrl = null;
    let motivoFoto = null;
    if (foto && esAdmin) {
      try { imagenUrl = await subirImagenProducto(productoId, foto); }
      catch (e) { motivoFoto = e?.message || "error desconocido"; }
    }

    setGuardando(false);
    setCreadoId(productoId);
    setExito({
      tipo: form.tipo,
      nombre: payloadProducto.nombre,
      detalle: esLibro
        ? lineaLibro({ libro_categoria_id: payloadProducto.libro_categoria_id, marca: payloadProducto.marca }, categoriasPorId)
        : (payloadProducto.marca || ""),
      precio: payloadProducto.precio_base ?? null,
      mostrarPrecio: esAdmin,
      imagenUrl,
      miniaturaUrl: null,
      stock,
      errorFoto: motivoFoto,
    });
  }

  const etiquetaCodigo = esLibro ? "ISBN (opcional)" : "Código de barras (opcional)";
  // Presentaciones cuyo nombre no dice la unidad SIN: quedan en blanco para el admin.
  const sinUnidadSin = [...new Set([nombreUnidad, ...form.presentacionesExtra.map((p) => p.nombre.trim()).filter(Boolean)])]
    .filter((n) => !unidadSinSugerida(n));

  return (
    <div className="fixed inset-0 z-[55] flex justify-end bg-black/40" onClick={cerrarModal}>
      {scanTarget && <EscanerCodigo onDetect={onScan} onClose={() => setScanTarget(null)} />}
      {exito && <ExitoAlta tipo={exito.tipo} resumen={exito} onNuevo={reiniciar} onCerrar={cerrarModal} />}

      <div className="h-full w-full max-w-lg overflow-y-auto bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">{esLibro ? "Nuevo libro" : "Nuevo producto"}</h2>
          <button onClick={cerrarModal} aria-label="Cerrar" className="text-slate-400 hover:text-slate-700"><X size={20} /></button>
        </div>

        <div className="space-y-6 p-5">
          {error && (
            <div role="alert" className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertCircle size={14} /> {error}
            </div>
          )}

          {/* ── Tipo de artículo ── */}
          <section>
            <label htmlFor="tipo-articulo" className="mb-1 block text-xs font-medium text-slate-600">Tipo de artículo</label>
            <select id="tipo-articulo" value={form.tipo} onChange={e => setForm(f => cambiarTipo(f, e.target.value))}
              className={`${inputCls} hidden sm:block`}>
              <option value={TIPO_PRODUCTO}>Producto</option>
              <option value={TIPO_LIBRO}>Libro</option>
            </select>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:hidden" role="group" aria-label="Tipo de artículo">
              {[[TIPO_PRODUCTO, "Producto"], [TIPO_LIBRO, "Libro"]].map(([valor, texto]) => (
                <button key={valor} type="button" aria-pressed={form.tipo === valor}
                  onClick={() => setForm(f => cambiarTipo(f, valor))}
                  className={`rounded-md py-2 text-sm font-medium ${form.tipo === valor ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>
                  {texto}
                </button>
              ))}
            </div>
          </section>

          {/* ── Portada / foto (solo admin) ── */}
          {esAdmin && (
            <section>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{esLibro ? "Portada" : "Foto"}</h3>
              <div className="flex items-center gap-3">
                {fotoUrl ? (
                  <img src={fotoUrl} alt="Vista previa" className="h-16 w-16 rounded-lg border border-slate-200 object-cover" />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-slate-300 text-slate-300">
                    <ImagePlus size={20} />
                  </div>
                )}
                <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">
                  <ImagePlus size={15} />
                  {foto ? "Cambiar foto" : esLibro ? "Subir portada (opcional)" : "Subir foto (opcional)"}
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={elegirFoto} />
                </label>
                {foto && <button type="button" onClick={() => setFoto(null)} className="text-xs text-slate-500 underline">Quitar</button>}
              </div>
              {errorFoto && <p className="mt-1 text-xs text-red-600">{errorFoto}</p>}
            </section>
          )}

          {/* ── Datos básicos ── */}
          <section>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Datos básicos</h3>
            <div className="space-y-3">
              <div>
                <label htmlFor="np-nombre" className="mb-1 block text-xs font-medium text-slate-600">{esLibro ? "Título *" : "Nombre"}</label>
                <input id="np-nombre" value={form.nombre} onChange={e => set("nombre", e.target.value)} className={inputCls} />
              </div>

              {esLibro && (
                <div>
                  <label htmlFor="np-categoria" className="mb-1 block text-xs font-medium text-slate-600">Categoría *</label>
                  <select id="np-categoria" value={form.categoriaId} onChange={e => set("categoriaId", e.target.value)} className={inputCls}>
                    <option value="">Elegí una categoría</option>
                    {categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="np-marca" className="mb-1 block text-xs font-medium text-slate-600">{esLibro ? "Editorial" : "Marca"}</label>
                  <input id="np-marca" value={form.marca} onChange={e => set("marca", e.target.value)} placeholder="Opcional" className={inputCls} />
                </div>
                <div>
                  <label htmlFor="np-sku" className="mb-1 block text-xs font-medium text-slate-600">SKU interno</label>
                  <input id="np-sku" value={form.skuInterno} onChange={e => set("skuInterno", e.target.value)} placeholder="Opcional" className={inputCls} />
                </div>
              </div>

              {esLibro ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="np-autor" className="mb-1 block text-xs font-medium text-slate-600">Autor</label>
                      <input id="np-autor" value={form.autor} onChange={e => set("autor", e.target.value)} placeholder="Opcional" className={inputCls} />
                    </div>
                    <div>
                      <label htmlFor="np-edicion" className="mb-1 block text-xs font-medium text-slate-600">Año / edición</label>
                      <input id="np-edicion" value={form.edicion} onChange={e => set("edicion", e.target.value)} placeholder="Opcional" className={inputCls} />
                    </div>
                  </div>
                  <div>
                    <span className="inline-block rounded-full bg-violet-100 px-2.5 py-1 text-xs font-medium text-violet-800">Grupo: Libros</span>
                    <p className="mt-1 text-xs text-slate-400">Fijo para todo libro · unidad base: {UNIDAD_LIBRO}</p>
                  </div>
                </>
              ) : (
                <div>
                  <CampoUnidadBase value={form.unidadBase} onChange={(v) => set("unidadBase", v)} />
                  <p className="mt-1 text-xs text-slate-400">El tamaño de bulto (Caja, Paquete…) se define abajo en Presentaciones, no acá.</p>
                </div>
              )}
            </div>
          </section>

          {/* ── Precios (solo admin) ── */}
          <section className="border-t border-slate-100 pt-5">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Precio</h3>
            {esAdmin ? (
              <div className="space-y-3">
                <CampoPrecio icono={Store} label={esLibro ? "Precio de venta (Tienda / Retail)" : "Tienda (Retail)"}
                  value={form.precios.precio_base} onChange={v => set("precios", { ...form.precios, precio_base: v })} />
                {esLibro ? (
                  ["Mayoreo", "Instituciones", "Corporativo"].map((canal) => (
                    <div key={canal} className="flex items-center gap-3 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-400">
                      <Lock size={14} className="shrink-0" />
                      <span className="flex-1">{canal}</span>
                      <span className="text-xs">No aplica · usan el precio de venta</span>
                    </div>
                  ))
                ) : (
                  <>
                    <CampoPrecio icono={Users} label="Mayoreo"
                      value={form.precios.precio_mayoreo} onChange={v => set("precios", { ...form.precios, precio_mayoreo: v })} />
                    <CampoPrecio icono={Building2} label="Instituciones"
                      value={form.precios.precio_institucion} onChange={v => set("precios", { ...form.precios, precio_institucion: v })} />
                    <CampoPrecio icono={Briefcase} label="Corporativo"
                      value={form.precios.precio_corporativo} onChange={v => set("precios", { ...form.precios, precio_corporativo: v })} />
                  </>
                )}
              </div>
            ) : (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                Solo un administrador puede fijar precios. El producto se crea sin precio y se completa después.
              </p>
            )}
          </section>

          {/* ── Presentación y código ── */}
          <section className="border-t border-slate-100 pt-5">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{esLibro ? "Presentación y código" : "Presentaciones"}</h3>
            <p className="mb-1 text-xs text-slate-400">La base ("{nombreUnidad}", ×1) siempre se crea. Agregá las de bulto que necesites (Paquete, Caja…), con el factor en {nombreUnidad}.</p>
            {!esLibro && <p className="mb-3 text-xs text-slate-400">Para armar una presentación dentro de otra (24 × Paquete) o ponerle precio propio, editá el producto después de crearlo.</p>}

            <div className="space-y-2">
              {/* Base — fija, no editable */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="flex items-center gap-2">
                  <Package2 size={14} className="shrink-0 text-slate-400" />
                  <span className="flex-1 text-sm font-medium text-slate-700">{nombreUnidad}</span>
                  <span className="text-xs text-slate-400">×1</span>
                  <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-500">base</span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <Barcode size={13} className="shrink-0 text-slate-400" />
                  <input value={form.codigo} onChange={e => set("codigo", e.target.value)}
                    aria-label={etiquetaCodigo} placeholder={etiquetaCodigo}
                    className="flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm focus:border-slate-500 focus:outline-none" />
                  <button onClick={() => setScanTarget("base")} title="Escanear" aria-label="Escanear código"
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-600 hover:bg-slate-100">
                    <Camera size={14} />
                  </button>
                </div>
                {esLibro && <p className="mt-1 text-xs text-slate-400">ISBN opcional: no todas las novelas lo tienen. Si lo tiene, sirve como código de barras.</p>}
              </div>

              {/* Extra — dinámicas */}
              {form.presentacionesExtra.map((p) => (
                <div key={p.key} className="rounded-lg border border-slate-200 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <input value={p.nombre} onChange={e => actualizarPresentacionExtra(p.key, "nombre", e.target.value)}
                      placeholder='Ej. "Caja (24 und)"'
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm focus:border-slate-500 focus:outline-none" />
                    <input type="number" min="2" step="1" value={p.factor}
                      onChange={e => actualizarPresentacionExtra(p.key, "factor", e.target.value)}
                      placeholder="Factor" title={`Cuántas ${nombreUnidad} trae`}
                      className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-right focus:border-slate-500 focus:outline-none" />
                    <button onClick={() => quitarPresentacionExtra(p.key)} aria-label="Quitar presentación" className="text-slate-300 hover:text-red-500">
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Barcode size={13} className="shrink-0 text-slate-400" />
                    <input value={p.codigo} onChange={e => actualizarPresentacionExtra(p.key, "codigo", e.target.value)}
                      placeholder="Código de empaque (opcional)"
                      className="flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm focus:border-slate-500 focus:outline-none" />
                    <button onClick={() => setScanTarget(p.key)} title="Escanear" aria-label="Escanear código de empaque"
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-600 hover:bg-slate-100">
                      <Camera size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button onClick={agregarPresentacionExtra}
              className="mt-2 flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700">
              <Plus size={14} /> {esLibro ? "Agregar presentación (paquete de libros)" : "Agregar presentación"}
            </button>
            {sinUnidadSin.map((n) => (
              <p key={n} className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
                <AlertCircle size={13} className="mt-0.5 shrink-0" /> {avisoSinUnidad(n)}
              </p>
            ))}
          </section>

          {/* ── Entrada inicial ── */}
          <section className="border-t border-slate-100 pt-5">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Entrada inicial</h3>
            <p className="mb-3 text-xs text-slate-400">Opcional — registra stock inicial por RPC, en unidad base.</p>
            {!form.mostrarEntrada ? (
              <button onClick={() => set("mostrarEntrada", true)}
                className="flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700">
                <Boxes size={14} /> Agregar entrada inicial
              </button>
            ) : (
              <div className="space-y-2 rounded-lg bg-slate-50 p-3">
                <select aria-label="Ubicación de la entrada inicial" value={form.ubicacionId}
                  onChange={e => { setUbicacionManual(true); set("ubicacionId", e.target.value); }}
                  className={inputCls}>
                  {ubicaciones.map(u => (
                    <option key={u.id} value={u.id}>{labelUbicacion(u, { nombreSucursal })}</option>
                  ))}
                </select>
                <input type="number" min="0.001" step="any" value={form.cantidadInicial} onChange={e => set("cantidadInicial", e.target.value)}
                  placeholder="Cantidad (unidad base)" className={inputCls} />
                <button onClick={() => { set("mostrarEntrada", false); set("cantidadInicial", ""); }}
                  className="text-xs text-slate-500 underline">Quitar</button>
              </div>
            )}
          </section>

          {/* ── Ficha técnica (solo productos) ── */}
          {!esLibro && (
            <section className="border-t border-slate-100 pt-5">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Ficha técnica</h3>
              <p className="mb-3 text-xs text-slate-400">Opcional — Markdown pegado tal cual.</p>
              {!form.mostrarFicha ? (
                <button onClick={() => set("mostrarFicha", true)}
                  className="flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700">
                  <FileText size={14} /> Agregar ficha técnica
                </button>
              ) : (
                <div className="space-y-2">
                  <textarea value={form.fichaMd} onChange={e => set("fichaMd", e.target.value)}
                    rows={12} placeholder="Pegá acá el Markdown de la ficha técnica…"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-slate-500 focus:outline-none" />
                  <button onClick={() => { set("mostrarFicha", false); set("fichaMd", ""); }}
                    className="text-xs text-slate-500 underline">Quitar</button>
                </div>
              )}
            </section>
          )}

          <button onClick={crear} disabled={guardando}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50">
            {guardando ? <Loader size={15} className="animate-spin" /> : <Save size={15} />}
            {guardando ? "Creando…" : esLibro ? "Crear libro" : "Crear producto"}
          </button>

          <AyudaSin compacta />
        </div>
      </div>
    </div>
  );
}

function CampoPrecio({ icono: Icono, label, value, onChange }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2">
      <Icono size={16} className="shrink-0 text-slate-400" />
      <p className="min-w-0 flex-1 text-sm font-medium text-slate-700">{label}</p>
      <div className="flex items-center gap-1">
        <span className="text-sm text-slate-400">Bs</span>
        <input type="number" min={0} step="0.01" value={value} onChange={e => onChange(e.target.value)}
          placeholder="0.00"
          className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-right text-sm focus:border-slate-500 focus:outline-none" />
      </div>
    </div>
  );
}
