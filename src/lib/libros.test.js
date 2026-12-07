import { describe, expect, it } from "vitest";
import {
  formVacio, cambiarTipo, validarTipo, construirPayloadProducto, mensajeErrorProducto,
  aplicarFiltroLibros, payloadCambioTipo, lineaLibro,
} from "./libros";

const AHORA = "2026-12-01T00:00:00.000Z";

function libro(extra = {}) {
  return {
    ...formVacio("libro"), nombre: " Rayuela ", marca: " Alfaguara ", categoriaId: "6",
    autor: "Cortázar", edicion: "2020", precios: { precio_base: "80", precio_mayoreo: "70", precio_institucion: "1", precio_corporativo: "2" },
    ...extra,
  };
}

describe("construirPayloadProducto", () => {
  it("libro: nunca manda precios de canal y fija unidad", () => {
    const p = construirPayloadProducto(libro(), { esAdmin: true, ahoraIso: AHORA });
    expect(p).toEqual({
      nombre: "Rayuela", marca: "Alfaguara", sku_interno: null, unidad_base: "unidad", activo: true,
      tipo: "libro", libro_categoria_id: 6, libro_autor: "Cortázar", libro_edicion: "2020", precio_base: 80,
    });
    for (const k of ["precio_mayoreo", "precio_institucion", "precio_corporativo", "precio_municipal"]) expect(p).not.toHaveProperty(k);
  });

  it("libro: sin admin no manda precio; autor/edición vacíos van null", () => {
    const p = construirPayloadProducto(libro({ autor: " ", edicion: "" }), { esAdmin: false, ahoraIso: AHORA });
    expect(p).not.toHaveProperty("precio_base");
    expect(p.libro_autor).toBeNull();
    expect(p.libro_edicion).toBeNull();
  });

  it("producto: payload de siempre (snapshot)", () => {
    const f = { ...formVacio(), nombre: "Resma", marca: "Chamex", skuInterno: "R1", unidadBase: "Hoja",
      precios: { precio_base: "36", precio_mayoreo: "30", precio_institucion: "", precio_corporativo: "35" },
      mostrarFicha: true, fichaMd: "# ficha" };
    expect(construirPayloadProducto(f, { esAdmin: true, ahoraIso: AHORA })).toEqual({
      nombre: "Resma", marca: "Chamex", sku_interno: "R1", unidad_base: "Hoja", activo: true,
      precio_base: 36, precio_mayoreo: 30, precio_institucion: null, precio_corporativo: 35,
      ficha_md: "# ficha", ficha_actualizada_en: AHORA,
    });
    expect(construirPayloadProducto(f, { esAdmin: false, ahoraIso: AHORA })).not.toHaveProperty("precio_base");
  });
});

describe("validación y errores", () => {
  it("libro sin categoría falla; sin ISBN es válido", () => {
    expect(validarTipo(libro({ categoriaId: "" }))).toBe("Elegí una categoría");
    expect(validarTipo(libro({ codigo: "" }))).toBeNull();
    expect(validarTipo(formVacio())).toBeNull();
  });

  it("mapea el error de la constraint a un mensaje legible", () => {
    const m = mensajeErrorProducto({ message: 'violates check constraint "producto_libro_coherente"' });
    expect(m).not.toContain("producto_libro_coherente");
    expect(m).toContain("categoría");
    expect(mensajeErrorProducto({ message: "dup sku_interno" })).toBe("Ese SKU ya existe en otro producto");
    expect(mensajeErrorProducto({ message: "boom" })).toBe("Error al crear el producto: boom");
  });
});

describe("cambiarTipo", () => {
  it("producto → libro conserva lo compartido y descarta lo demás", () => {
    const f = { ...formVacio(), nombre: "X", skuInterno: "S", codigo: "9780306406157", marca: "M", unidadBase: "Metro",
      mostrarEntrada: true, ubicacionId: "3", cantidadInicial: "5", precios: { precio_base: "10", precio_mayoreo: "8", precio_institucion: "", precio_corporativo: "" },
      mostrarFicha: true, fichaMd: "f" };
    const l = cambiarTipo(f, "libro");
    expect(l).toMatchObject({ tipo: "libro", nombre: "X", skuInterno: "S", codigo: "9780306406157", mostrarEntrada: true, ubicacionId: "3", cantidadInicial: "5", unidadBase: "Unidad", mostrarFicha: false, fichaMd: "" });
    expect(l.precios).toEqual({ precio_base: "10", precio_mayoreo: "", precio_institucion: "", precio_corporativo: "" });
  });

  it("libro → producto descarta categoría, autor y edición", () => {
    const p = cambiarTipo(libro(), "producto");
    expect(p).toMatchObject({ tipo: "producto", nombre: " Rayuela ", categoriaId: "", autor: "", edicion: "" });
    expect(p.precios.precio_mayoreo).toBe("");
  });
});

describe("catálogo y edición", () => {
  const fake = () => { const llamadas = []; const q = { eq: (c, v) => { llamadas.push([c, v]); return q; } }; return { q, llamadas }; };

  it("Libros agrega tipo; categoría agrega libro_categoria_id", () => {
    const a = fake(); aplicarFiltroLibros(a.q, { soloLibros: true, categoriaId: "" });
    expect(a.llamadas).toEqual([["tipo", "libro"]]);
    const b = fake(); aplicarFiltroLibros(b.q, { soloLibros: true, categoriaId: "3" });
    expect(b.llamadas).toEqual([["tipo", "libro"], ["libro_categoria_id", 3]]);
    const c = fake(); aplicarFiltroLibros(c.q, { soloLibros: false, categoriaId: "3" });
    expect(c.llamadas).toEqual([]);
  });

  it("producto → libro: un update con los precios de canal en NULL", () => {
    expect(payloadCambioTipo("libro", { categoriaId: "6", autor: "A" })).toEqual({
      tipo: "libro", libro_categoria_id: 6, libro_autor: "A", libro_edicion: null,
      precio_mayoreo: null, precio_institucion: null, precio_corporativo: null,
      etiqueta_interna: "continuo", temporada: null,
    });
    expect(payloadCambioTipo("producto")).toEqual({ tipo: "producto", libro_categoria_id: null, libro_autor: null, libro_edicion: null });
  });

  it("lineaLibro arma Categoría · Editorial", () => {
    const cats = new Map([[6, "Novelas"]]);
    expect(lineaLibro({ libro_categoria_id: 6, marca: "Alfaguara" }, cats)).toBe("Novelas · Alfaguara");
    expect(lineaLibro({ libro_categoria_id: 6, marca: null }, cats)).toBe("Novelas");
  });
});
