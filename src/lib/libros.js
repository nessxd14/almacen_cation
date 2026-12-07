/**
 * libros.js — lógica pura del tipo de artículo "libro" (alta, edición, catálogo).
 * Un libro solo tiene precio retail (precio_base): los precios de canal
 * (mayoreo/institución/corporativo; precio_municipal es GENERATED desde
 * corporativo) quedan siempre en NULL. La constraint producto_libro_coherente
 * es el respaldo en la base.
 */

export const TIPO_PRODUCTO = "producto";
export const TIPO_LIBRO = "libro";
export const UNIDAD_LIBRO = "unidad";

export const PRECIOS_VACIOS = { precio_base: "", precio_mayoreo: "", precio_institucion: "", precio_corporativo: "" };

export function formVacio(tipo = TIPO_PRODUCTO) {
  return {
    tipo,
    nombre: "",
    marca: "",            // marca (producto) o editorial (libro)
    skuInterno: "",
    unidadBase: "Unidad",
    categoriaId: "",
    autor: "",
    edicion: "",
    codigo: "",           // código de barras / ISBN de la presentación base
    presentacionesExtra: [],
    precios: { ...PRECIOS_VACIOS },
    mostrarEntrada: false,
    ubicacionId: "",
    cantidadInicial: "",
    mostrarFicha: false,
    fichaMd: "",
    etiqueta: null,       // etiqueta interna (solo productos)
    temporada: "",
  };
}

// Cambia el tipo conservando lo que comparten (título/nombre, SKU, código/ISBN,
// marca-editorial, presentaciones extra, precio retail y entrada inicial) y
// descartando lo que no aplica al tipo nuevo.
export function cambiarTipo(form, tipo) {
  if (form.tipo === tipo) return form;
  const nuevo = formVacio(tipo);
  const comun = {
    nombre: form.nombre,
    marca: form.marca,
    skuInterno: form.skuInterno,
    codigo: form.codigo,
    presentacionesExtra: form.presentacionesExtra,
    mostrarEntrada: form.mostrarEntrada,
    ubicacionId: form.ubicacionId,
    cantidadInicial: form.cantidadInicial,
    precios: { ...nuevo.precios, precio_base: form.precios.precio_base },
  };
  return { ...nuevo, ...comun };
}

// Devuelve el mensaje de error de validación propio del tipo, o null.
export function validarTipo(form) {
  if (form.tipo === TIPO_LIBRO && !form.categoriaId) return "Elegí una categoría";
  return null;
}

const numeroONull = (v) => (v === "" ? null : Number(v));
const columnasFicha = (form, ahoraIso) =>
  (form.mostrarFicha && form.fichaMd.trim() ? { ficha_md: form.fichaMd.trim(), ficha_actualizada_en: ahoraIso } : {});

// Payload de INSERT en producto. Los precios solo viajan para admin. Un libro
// nunca manda precios de canal (quedan NULL) ni etiqueta interna (la fija un
// trigger). La etiqueta solo viaja si se eligió una.
export function construirPayloadProducto(form, { esAdmin, ahoraIso }) {
  if (form.tipo === TIPO_LIBRO) {
    return {
      nombre: form.nombre.trim(),
      marca: form.marca.trim() || null,
      sku_interno: form.skuInterno.trim() || null,
      unidad_base: UNIDAD_LIBRO,
      activo: true,
      tipo: TIPO_LIBRO,
      libro_categoria_id: Number(form.categoriaId),
      libro_autor: form.autor.trim() || null,
      libro_edicion: form.edicion.trim() || null,
      ...(esAdmin ? { precio_base: numeroONull(form.precios.precio_base) } : {}),
      ...columnasFicha(form, ahoraIso),
    };
  }
  const p = form.precios;
  return {
    nombre: form.nombre.trim(),
    marca: form.marca.trim() || null,
    sku_interno: form.skuInterno.trim() || null,
    unidad_base: form.unidadBase.trim() || "Unidad",
    activo: true,
    ...(esAdmin ? {
      precio_base: numeroONull(p.precio_base),
      precio_mayoreo: numeroONull(p.precio_mayoreo),
      precio_institucion: numeroONull(p.precio_institucion),
      precio_corporativo: numeroONull(p.precio_corporativo),
    } : {}),
    ...columnasFicha(form, ahoraIso),
    ...(form.etiqueta ? {
      etiqueta_interna: form.etiqueta,
      temporada: form.etiqueta === "temporada" ? form.temporada.trim() || null : null,
    } : {}),
  };
}

// Mensaje legible para un error de INSERT/UPDATE en producto.
export function mensajeErrorProducto(error, accion = "crear el producto") {
  const msg = error?.message || String(error || "");
  if (msg.includes("producto_libro_coherente")) {
    return "Un libro necesita categoría y no puede tener precios de mayoreo, institucional ni corporativo.";
  }
  if (msg.includes("sku_interno")) return "Ese SKU ya existe en otro producto";
  return `Error al ${accion}: ${msg}`;
}

// Filtros del catálogo: agrega tipo/categoría a la consulta paginada.
export function aplicarFiltroLibros(query, { soloLibros, categoriaId }) {
  if (!soloLibros) return query;
  let q = query.eq("tipo", TIPO_LIBRO);
  if (categoriaId) q = q.eq("libro_categoria_id", Number(categoriaId));
  return q;
}

// Cambio de tipo en Editar (un solo UPDATE, para que la constraint pase).
export function payloadCambioTipo(destino, { categoriaId, autor = "", edicion = "" } = {}) {
  if (destino === TIPO_LIBRO) {
    return {
      tipo: TIPO_LIBRO,
      libro_categoria_id: Number(categoriaId),
      libro_autor: autor.trim() || null,
      libro_edicion: edicion.trim() || null,
      precio_mayoreo: null,
      precio_institucion: null,
      precio_corporativo: null,
      etiqueta_interna: "continuo",
      temporada: null,
    };
  }
  return { tipo: TIPO_PRODUCTO, libro_categoria_id: null, libro_autor: null, libro_edicion: null };
}

export const esLibro = (p) => p?.tipo === TIPO_LIBRO;

// "Categoría · Editorial" para un libro (omite lo que falte).
export function lineaLibro(p, categorias) {
  const cat = categorias?.get?.(p.libro_categoria_id) || null;
  return [cat, p.marca && String(p.marca).trim()].filter(Boolean).join(" · ");
}

// La sucursal "Tienda" no tiene un tipo propio (ambas físicas son tipo
// 'fisica'): se reconoce por el nombre, sin fijar ids.
export function sucursalTienda(sucursales = []) {
  return sucursales.find((s) => s.tipo !== "virtual" && /^\s*tienda\b/i.test(s.nombre || "")) || null;
}

// Ubicación por defecto de la entrada inicial: la de Tienda para un libro,
// la primera de la lista para un producto (comportamiento de siempre).
export function ubicacionPorDefecto(ubicaciones, tipo, sucursales) {
  if (!ubicaciones?.length) return "";
  if (tipo === TIPO_LIBRO) {
    const tienda = sucursalTienda(sucursales);
    const enTienda = tienda && ubicaciones.find((u) => u.sucursal_id === tienda.id);
    if (enTienda) return String(enTienda.id);
  }
  return String(ubicaciones[0].id);
}
