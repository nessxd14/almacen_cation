// stockSucursal.js
// Lógica pura del desglose de stock por sucursal en el Catálogo (brief W9),
// separada para poder testearla sin Supabase ni React — mismo patrón que
// src/lib/inventario.js.
//
// mapaSucursalCantidad es el Map interno que devuelve stockPorSucursalBatch
// para UN producto: Map<sucursal_id, cantidad_base>. Incluye sucursales
// virtuales (Shopify) si stock_actual tiene filas ahí — el total las suma
// (no cambia el comportamiento actual), el desglose las omite.

// Suma de todo el Map — es el mismo total que mostraba v_producto_stock,
// ahora derivado en el cliente en vez de leído de la vista.
export function sumaStockPorSucursal(mapaSucursalCantidad) {
  let total = 0;
  for (const cantidad of (mapaSucursalCantidad || new Map()).values()) {
    total += Number(cantidad) || 0;
  }
  return total;
}

// -> [{ sucursalId, nombre, cantidad }], solo sucursales físicas con
// cantidad distinta de cero. `sucursales` viene de SucursalContext — nunca
// se hardcodea un id ni un nombre acá.
export function desgloseStockPorSucursal(mapaSucursalCantidad, sucursales) {
  const mapa = mapaSucursalCantidad || new Map();
  const desglose = [];
  for (const s of sucursales || []) {
    if (s.tipo === "virtual") continue;
    const cantidad = Number(mapa.get(s.id)) || 0;
    if (cantidad === 0) continue;
    desglose.push({ sucursalId: s.id, nombre: s.nombre, cantidad });
  }
  return desglose;
}

// Línea "Almacén 1.170 · Tienda 75" — null con 0 o 1 sucursal (el total ya
// lo dice, no hay nada que desglosar). formatearCantidad es inyectable para
// no atar esta función pura al formato de número de la pantalla.
export function textoDesgloseSucursal(desglose, formatearCantidad = String) {
  if (!desglose || desglose.length < 2) return null;
  return desglose.map((d) => `${d.nombre} ${formatearCantidad(d.cantidad)}`).join(" · ");
}

/* ══════════════════════════════════════════════════════════════════════
 * Indicador de estado de stock (Catálogo): Tienda vs Almacén Central
 * ══════════════════════════════════════════════════════════════════════ */

function normalizarNombre(nombre) {
  return String(nombre || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

// La tabla sucursal no tiene un campo que marque cuál es Tienda y cuál
// Almacén: se identifican por nombre normalizado (empieza con "tienda" /
// "almacen"), nunca por id. Solo sucursales físicas.
// -> { tiendaId, almacenId } (null si no se encuentra)
export function sucursalesIndicador(sucursales) {
  let tiendaId = null;
  let almacenId = null;
  for (const s of sucursales || []) {
    if (s.tipo === "virtual") continue;
    const nombre = normalizarNombre(s.nombre);
    if (tiendaId === null && nombre.startsWith("tienda")) tiendaId = s.id;
    else if (almacenId === null && nombre.startsWith("almacen")) almacenId = s.id;
  }
  return { tiendaId, almacenId };
}

// Cantidad física (≤ 0 cuenta como 0) en Tienda y en Almacén Central.
export function cantidadesIndicador(mapaSucursalCantidad, sucursales) {
  const mapa = mapaSucursalCantidad || new Map();
  const { tiendaId, almacenId } = sucursalesIndicador(sucursales);
  const leer = (id) => (id === null ? 0 : Math.max(0, Number(mapa.get(id)) || 0));
  return { tienda: leer(tiendaId), almacen: leer(almacenId) };
}

// "ambos" | "almacen" | "tienda" | "agotado"
export function estadoStock(tienda, almacen) {
  const t = Number(tienda) > 0;
  const a = Number(almacen) > 0;
  if (t && a) return "ambos";
  if (a) return "almacen";
  if (t) return "tienda";
  return "agotado";
}

export const ESTADOS_STOCK = {
  ambos: { etiqueta: "En ambos", rgb: "22,163,74", texto: "#15803d", respira: "5.5s" },
  almacen: { etiqueta: "Solo almacén", rgb: "37,99,235", texto: "#1d4ed8", respira: "4.5s" },
  tienda: { etiqueta: "Sin reserva", rgb: "234,88,12", texto: "#c2410c", respira: "3s" },
  agotado: { etiqueta: "Sin existencias", rgb: "220,38,38", texto: "#b91c1c", respira: "2.2s" },
};
export const ORDEN_ESTADOS_STOCK = ["ambos", "almacen", "tienda", "agotado"];

/* ══════════════════════════════════════════════════════════════════════
 * Brief — Traslados: stock despachable por sucursal (debe coincidir con lo
 * que ve despachar_traslado, no con el total crudo de stock_actual)
 * ══════════════════════════════════════════════════════════════════════ */

// Suma de cantidad_base por producto_id en UNA sucursal, contando solo bins
// positivos en ubicaciones con excluye_disponible = false — mismo criterio
// que despachar_traslado usa para chequear disponibilidad (F2 de la
// migración 2026-09-25). Sin este filtro el total incluye VENTAS DIRECTAS y
// SOBREGIRO ONLINE, que viven en grandes negativos y hacían ver "Stock:
// −400" en la tarjeta cuando el RPC en verdad tenía +200 disponibles.
// rows: [{ producto_id, cantidad_base, ubicacion: { sucursal_id, excluye_disponible } }]
// -> Map<producto_id, cantidad_base>
export function stockDespachable(rows, sucursalId) {
  const mapa = new Map();
  const sid = Number(sucursalId);
  for (const row of rows || []) {
    if (!row.ubicacion) continue;
    if (row.ubicacion.sucursal_id !== sid) continue;
    if (row.ubicacion.excluye_disponible === true) continue;
    const cantidad = Number(row.cantidad_base) || 0;
    if (cantidad <= 0) continue;
    mapa.set(row.producto_id, (mapa.get(row.producto_id) || 0) + cantidad);
  }
  return mapa;
}
