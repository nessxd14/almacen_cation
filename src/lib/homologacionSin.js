// Homologación SIN: reglas puras y acceso a las RPC de 2026-12-05_homologacion_sin.sql.
// El esquema `sin` no está expuesto en la API: los catálogos llegan por homologacion_catalogos().
import { supabase } from "../supabaseClient";
import { formatearBs } from "./presentaciones";

export const ORIGENES = {
  default: { texto: "Por defecto", clase: "bg-slate-100 text-slate-700" },
  producto: { texto: "Excepción", clase: "bg-amber-100 text-amber-800" },
  pendiente: { texto: "Pendiente", clase: "bg-red-100 text-red-800" },
  libro: { texto: "Libro", clase: "bg-violet-100 text-violet-800" },
};

export const FILTROS = [
  { id: "todos", texto: "Todos" },
  { id: "excepciones", texto: "Excepciones" },
  { id: "pendientes", texto: "Pendientes" },
  { id: "libros", texto: "Libros" },
  { id: "sin_unidad", texto: "Sin unidad" },
];

const tipoDe = (p) => (p?.tipo === "libro" ? "libro" : "producto");
const pendienteDe = (p) => Boolean(p?.pendiente ?? p?.homologacion_pendiente);

export function origenDe(p) {
  if (pendienteDe(p)) return "pendiente";
  if (tipoDe(p) === "libro") return "libro";
  return p?.codigo_producto_sin ? "producto" : "default";
}

// Código que se muestra: el propio, o el de la regla por defecto. Un pendiente
// se muestra en blanco. El sector sale siempre del tipo del producto.
export function codigoEfectivo(p, defaults) {
  const regla = defaults?.[tipoDe(p)] ?? {};
  const sector = tipoDe(p) === "libro" ? 8 : 1;
  if (pendienteDe(p)) return { sector, actividad: null, codigo: null };
  return {
    sector,
    actividad: p?.actividad_sin ?? regla.actividad ?? null,
    codigo: p?.codigo_producto_sin ?? regla.codigo ?? null,
  };
}

export function textoCodigo(p, defaults) {
  if (pendienteDe(p)) return "En blanco · consulta a Impuestos";
  const { actividad, codigo } = codigoEfectivo(p, defaults);
  if (!codigo) return `${actividad ?? "—"} · código sin confirmar`;
  return `${actividad} · ${codigo}`;
}

// Nombres cortos para los códigos que más se ven (el catálogo del SIN los trae largos).
const NOMBRES_CORTOS = { "4761300/1003646": "Artículos de papelería" };

export function descripcionCodigo(catalogos, actividad, codigo) {
  const corto = NOMBRES_CORTOS[`${actividad}/${codigo}`];
  if (corto) return corto;
  return catalogos?.productos?.find((c) => c.actividad === actividad && c.codigo === codigo)?.descripcion ?? "";
}

export function nombreUnidadSin(catalogos, codigo) {
  return catalogos?.unidades?.find((u) => u.codigo === codigo)?.descripcion ?? codigo ?? "";
}

export const unidadCorta = (catalogos, codigo) => nombreUnidadSin(catalogos, codigo).replace(/\s*\(BIENES\)$/i, "");

// Línea de lectura del editor: «Por defecto: 4761300 · 1003646 · Artículos de papelería».
export function resumenHomologacion(p, catalogos) {
  const origen = origenDe(p);
  if (origen === "pendiente") {
    return `Pendiente · consulta a Impuestos${p.homologacion_nota ? ` (${p.homologacion_nota})` : ""}`;
  }
  const { actividad, codigo } = codigoEfectivo(p, catalogos?.defaults);
  if (origen === "libro") return `Libro · Tasa Cero · ${actividad} · ${codigo ?? "código sin confirmar"}`;
  const etiqueta = origen === "producto" ? "Excepción" : "Por defecto";
  return [`${etiqueta}: ${actividad}`, codigo, descripcionCodigo(catalogos, actividad, codigo)]
    .filter(Boolean).join(" · ");
}

// Detalle de catálogo: «SIN: 4761300 · 1003646 · UNIDAD/CAJA».
export function lineaSinCatalogo(p, presentaciones, catalogos) {
  if (pendienteDe(p)) return "SIN: pendiente";
  const { actividad, codigo } = codigoEfectivo(p, catalogos?.defaults);
  const unidades = [...new Set((presentaciones || [])
    .filter((x) => x.unidad_medida_sin)
    .map((x) => unidadCorta(catalogos, x.unidad_medida_sin)))];
  return `SIN: ${[actividad, codigo ?? "código sin confirmar", unidades.join("/")].filter(Boolean).join(" · ")}`;
}

export function precioPresentacion(presentacion, precioBase) {
  if (presentacion.precio != null) return Number(presentacion.precio);
  if (precioBase == null || precioBase === "") return null;
  return Math.round(Number(precioBase) * Number(presentacion.factor_unidad_base ?? presentacion.factor ?? 1) * 100) / 100;
}

export function lineaFactura(presentacion, precioBase, catalogos) {
  if (!presentacion.unidad_medida_sin) return "Elegí una unidad";
  const precio = precioPresentacion(presentacion, precioBase);
  return `1 · ${unidadCorta(catalogos, presentacion.unidad_medida_sin)} · ${precio == null ? "sin precio" : formatearBs(precio)}`;
}

const xml = (v) => String(v ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// Vista previa de las líneas <detalle>. Un pendiente se factura con la regla por defecto.
export function detalleXml({ producto, presentaciones, actividad, codigo, sector, catalogos }) {
  const lineas = presentaciones.map((p) => {
    const factor = Number(p.factor_unidad_base ?? 1);
    const precio = precioPresentacion(p, producto.precio_base);
    return [
      "<detalle>",
      `  <actividadEconomica>${xml(actividad)}</actividadEconomica>`,
      `  <codigoProductoSin>${codigo ? xml(codigo) : "<!-- sin confirmar -->"}</codigoProductoSin>`,
      `  <codigoProducto>${xml(producto.id)}</codigoProducto>`,
      `  <descripcion>${xml(producto.nombre)}${factor > 1 ? ` · ${xml(p.nombre.toUpperCase())} X ${factor}` : ""}</descripcion>`,
      "  <cantidad>1</cantidad>",
      `  <unidadMedida>${xml(p.unidad_medida_sin)}</unidadMedida>  <!-- ${xml(nombreUnidadSin(catalogos, p.unidad_medida_sin))} -->`,
      `  <precioUnitario>${precio == null ? "" : precio.toFixed(2)}</precioUnitario>`,
      "</detalle>",
    ].join("\n");
  });
  return [...lineas, `<!-- codigoDocumentoSector: ${sector} -->`].join("\n");
}

// CSV para el contador: una fila por presentación. «;» y BOM para que Excel lo abra bien.
export function csvHomologacion(filas, catalogos) {
  const celda = (v) => {
    let t = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return /[";\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
  };
  const salida = [["producto", "presentación", "actividad", "código SIN", "unidad", "origen", "nota"]];
  for (const f of filas) {
    const { actividad, codigo } = codigoEfectivo(f, catalogos?.defaults);
    const presentaciones = f.presentaciones?.length ? f.presentaciones : [{}];
    for (const p of presentaciones) {
      salida.push([
        f.nombre, p.nombre, actividad, codigo,
        p.unidad_medida_sin ? `${p.unidad_medida_sin} ${nombreUnidadSin(catalogos, p.unidad_medida_sin)}` : "",
        ORIGENES[origenDe(f)].texto, f.nota ?? f.homologacion_nota,
      ]);
    }
  }
  return "﻿" + salida.map((fila) => fila.map(celda).join(";")).join("\r\n") + "\r\n";
}

// ─── Parcheo local tras guardar (sin volver a pedir el listado) ─────────────
// Mismas reglas que homologacion_listado() y homologacion_contadores().

// Fila del listado con lo que se acaba de guardar. `cambios`: { actividad, codigo,
// pendiente, nota, unidades?: { [presentacionId]: unidad }, tipo? }.
export function filaTrasGuardar(fila, cambios, defaults) {
  const tipo = cambios.tipo ?? fila.tipo;
  const codigo = cambios.codigo ?? null;
  const pendiente = Boolean(cambios.pendiente);
  const esLibro = tipo === "libro";
  const origen = esLibro ? "libro" : codigo ? "producto" : pendiente ? "pendiente" : "default";
  const regla = defaults?.[esLibro ? "libro" : "producto"] ?? {};
  const unidades = cambios.unidades ?? {};
  return {
    ...fila,
    tipo,
    actividad_sin: cambios.actividad ?? null,
    codigo_producto_sin: codigo,
    pendiente,
    nota: cambios.nota ?? null,
    origen,
    actividad_efectiva: origen === "producto" ? cambios.actividad : regla.actividad ?? null,
    codigo_efectivo: origen === "producto" ? codigo : regla.codigo ?? null,
    documento_sector: esLibro ? 8 : 1,
    presentaciones: (fila.presentaciones ?? []).map((p) => (
      Object.hasOwn(unidades, p.id) ? { ...p, unidad_medida_sin: unidades[p.id] || null } : p
    )),
  };
}

function aportes(fila) {
  const libro = fila.tipo === "libro";
  const pendiente = Boolean(fila.pendiente ?? fila.homologacion_pendiente);
  return {
    por_defecto: !libro && !fila.codigo_producto_sin && !pendiente ? 1 : 0,
    excepciones: !libro && fila.codigo_producto_sin ? 1 : 0,
    pendientes: pendiente ? 1 : 0,
    libros: libro ? 1 : 0,
    sin_unidad: (fila.presentaciones ?? []).filter((p) => !p.unidad_medida_sin).length,
  };
}

// Contadores tras cambiar filas: [{ antes, despues }]. Total y presentaciones no cambian.
export function contadoresTrasCambio(contadores, pares) {
  if (!contadores) return contadores;
  const nuevo = { ...contadores };
  for (const { antes, despues } of pares) {
    const a = aportes(antes);
    const d = aportes(despues);
    for (const k of Object.keys(a)) nuevo[k] = Number(nuevo[k] ?? 0) + d[k] - a[k];
  }
  return nuevo;
}

// ¿La fila sigue perteneciendo al filtro? (para marcar las que saldrían al actualizar)
export function coincideFiltro(fila, filtro) {
  const origen = fila.origen ?? (fila.tipo === "libro" ? "libro" : fila.codigo_producto_sin ? "producto" : fila.pendiente ? "pendiente" : "default");
  switch (filtro) {
    case "excepciones": return origen === "producto";
    case "pendientes": return Boolean(fila.pendiente);
    case "libros": return origen === "libro";
    case "por_defecto": return origen === "default";
    case "sin_unidad": return (fila.presentaciones ?? []).some((p) => !p.unidad_medida_sin);
    default: return true;
  }
}

// Datos del asistente a partir de una fila del listado (evita leer producto y presentacion).
export function datosDesdeFila(fila) {
  return {
    producto: {
      id: fila.id, nombre: fila.nombre, tipo: fila.tipo, precio_base: fila.precio_base,
      imagen_url: fila.imagen_url, imagen_miniatura_url: fila.imagen_miniatura_url,
      actividad_sin: fila.actividad_sin ?? null, codigo_producto_sin: fila.codigo_producto_sin ?? null,
      homologacion_pendiente: Boolean(fila.pendiente), homologacion_nota: fila.nota ?? null,
    },
    presentaciones: (fila.presentaciones ?? []).map((p) => ({
      id: p.id, nombre: p.nombre, factor_unidad_base: p.factor ?? p.factor_unidad_base ?? 1,
      precio: p.precio ?? null, unidad_medida_sin: p.unidad_medida_sin ?? null,
    })),
  };
}

export function mensajeErrorSin(error) {
  if (error?.code === "42501") return "Solo un administrador puede cambiar la homologación SIN.";
  if (error?.code === "23503") return "Ese código no existe en el catálogo del SIN para esa actividad.";
  return error?.message || "No se pudo completar la operación.";
}

async function rpc(nombre, args) {
  const { data, error } = await supabase.rpc(nombre, args);
  if (error) throw error;
  return data;
}

export const cargarCatalogos = () => rpc("homologacion_catalogos");
export const cargarContadores = () => rpc("homologacion_contadores");

export const cargarListado = ({ filtro = "todos", busqueda = "", offset = 0, limite = 50 }) =>
  rpc("homologacion_listado", {
    p_filtro: filtro, p_busqueda: busqueda.trim() || null, p_offset: offset, p_limit: limite,
  });

// Todas las filas del filtro, de a 200 (el máximo de la RPC).
export async function cargarListadoCompleto({ filtro, busqueda }) {
  const filas = [];
  for (;;) {
    const pagina = await cargarListado({ filtro, busqueda, offset: filas.length, limite: 200 });
    filas.push(...(pagina?.filas ?? []));
    if (!pagina?.filas?.length || filas.length >= pagina.total) return filas;
  }
}

export const asignarHomologacion = (ids, { actividad = null, codigo = null, pendiente = false, nota = null } = {}) =>
  rpc("homologacion_asignar", {
    p_producto_ids: ids, p_actividad: actividad, p_codigo: codigo, p_pendiente: pendiente, p_nota: nota,
  });

export const guardarHomologacion = (productoId, { actividad, codigo, pendiente, nota, unidades }) =>
  rpc("homologacion_guardar", {
    p_producto_id: productoId, p_actividad: actividad, p_codigo: codigo,
    p_pendiente: pendiente, p_nota: nota, p_unidades: unidades,
  });

// Un producto con sus presentaciones activas (lectura puntual por id).
export async function cargarProductoSin(productoId) {
  const [producto, presentaciones] = await Promise.all([
    supabase.from("producto")
      .select("id, nombre, tipo, precio_base, imagen_url, imagen_miniatura_url, actividad_sin, codigo_producto_sin, homologacion_pendiente, homologacion_nota")
      .eq("id", productoId).single(),
    supabase.from("presentacion")
      .select("id, nombre, factor_unidad_base, precio, es_base, unidad_medida_sin")
      .eq("producto_id", productoId).eq("activo", true).order("factor_unidad_base").order("id"),
  ]);
  if (producto.error) throw producto.error;
  if (presentaciones.error) throw presentaciones.error;
  return { producto: producto.data, presentaciones: presentaciones.data || [] };
}
