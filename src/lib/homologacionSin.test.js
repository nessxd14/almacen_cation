import { describe, expect, it, vi } from "vitest";
import {
  codigoEfectivo, coincideFiltro, contadoresTrasCambio, csvHomologacion, datosDesdeFila, filaTrasGuardar,
  lineaSinCatalogo, mensajeErrorSin, origenDe, resumenHomologacion,
} from "./homologacionSin";

vi.mock("../supabaseClient", () => ({ supabase: {} }));

const catalogos = {
  productos: [{ actividad: "475990", codigo: "46410", descripcion: "PILAS" }],
  unidades: [{ codigo: "57", descripcion: "UNIDAD (BIENES)" }, { codigo: "6", descripcion: "CAJA" }],
  defaults: { producto: { actividad: "4761300", codigo: "1003646" }, libro: { actividad: "4761100", codigo: null } },
};

describe("homologación efectiva en pantalla", () => {
  it("un libro con código propio muestra el suyo, no el de la regla", () => {
    const libro = { tipo: "libro", actividad_sin: "4761100", codigo_producto_sin: "1001075" };
    expect(codigoEfectivo(libro, catalogos.defaults)).toEqual({ sector: 8, actividad: "4761100", codigo: "1001075" });
    expect(origenDe(libro)).toBe("libro");
  });

  it("textos de cada caso", () => {
    expect(resumenHomologacion({ tipo: "producto", homologacion_pendiente: true, homologacion_nota: "Consulta a Impuestos" }, catalogos))
      .toBe("Pendiente · consulta a Impuestos (Consulta a Impuestos)");
    expect(resumenHomologacion({ tipo: "producto", actividad_sin: "475990", codigo_producto_sin: "46410" }, catalogos))
      .toBe("Excepción: 475990 · 46410 · PILAS");
    expect(resumenHomologacion({ tipo: "libro" }, catalogos)).toBe("Libro · Tasa Cero · 4761100 · código sin confirmar");
    expect(lineaSinCatalogo({ tipo: "producto" }, [{ unidad_medida_sin: "57" }, { unidad_medida_sin: "6" }, { unidad_medida_sin: "6" }], catalogos))
      .toBe("SIN: 4761300 · 1003646 · UNIDAD/CAJA");
    expect(lineaSinCatalogo({ tipo: "producto", homologacion_pendiente: true }, [], catalogos)).toBe("SIN: pendiente");
  });

  it("CSV: una fila por presentación, escapado y sin fórmulas", () => {
    const csv = csvHomologacion([
      { nombre: '=CAJA; "X"', tipo: "producto", pendiente: false, presentaciones: [{ nombre: "Unidad", unidad_medida_sin: "57" }, { nombre: "Caja", unidad_medida_sin: "6" }] },
      { nombre: "TINTA", tipo: "producto", pendiente: true, nota: "Consulta a Impuestos", presentaciones: [{ nombre: "Unidad" }] },
    ], catalogos);
    const lineas = csv.slice(1).trim().split("\r\n");
    expect(lineas).toHaveLength(4);
    expect(lineas[0]).toBe("producto;presentación;actividad;código SIN;unidad;origen;nota");
    expect(lineas[1]).toBe(`"'=CAJA; ""X""";Unidad;4761300;1003646;57 UNIDAD (BIENES);Por defecto;`);
    expect(lineas[3]).toBe("TINTA;Unidad;;;;Pendiente;Consulta a Impuestos");
  });

  it("traduce los errores de la base", () => {
    expect(mensajeErrorSin({ code: "42501" })).toBe("Solo un administrador puede cambiar la homologación SIN.");
    expect(mensajeErrorSin({ code: "23503" })).toBe("Ese código no existe en el catálogo del SIN para esa actividad.");
  });
});

// Filas tal como las devuelve homologacion_listado() después de cada guardado.
describe("parcheo local tras guardar (mismas reglas que el servidor)", () => {
  const { defaults } = catalogos;
  const base = {
    id: 7, nombre: "MARCADOR", tipo: "producto", origen: "default", pendiente: false, nota: null,
    actividad_sin: null, codigo_producto_sin: null, actividad_efectiva: "4761300", codigo_efectivo: "1003646", documento_sector: 1,
    presentaciones: [{ id: 1, nombre: "Unidad", factor: 1, unidad_medida_sin: "57" }, { id: 2, nombre: "Caja", factor: 10, unidad_medida_sin: null }],
  };
  const contadores = { total: 10, por_defecto: 6, excepciones: 1, pendientes: 2, libros: 1, presentaciones: 20, sin_unidad: 3 };

  it("código propio → excepción con el código guardado", () => {
    const despues = filaTrasGuardar(base, { actividad: "475990", codigo: "46410", pendiente: false, nota: null, unidades: { 2: "6" } }, defaults);
    expect(despues).toMatchObject({
      origen: "producto", actividad_sin: "475990", codigo_producto_sin: "46410", pendiente: false,
      actividad_efectiva: "475990", codigo_efectivo: "46410", documento_sector: 1,
    });
    expect(despues.presentaciones.map((p) => p.unidad_medida_sin)).toEqual(["57", "6"]);
    expect(contadoresTrasCambio(contadores, [{ antes: base, despues }]))
      .toEqual({ ...contadores, por_defecto: 5, excepciones: 2, sin_unidad: 2 });
  });

  it("pendiente → código efectivo de la regla, nota guardada", () => {
    const despues = filaTrasGuardar(base, { actividad: null, codigo: null, pendiente: true, nota: "Consulta" }, defaults);
    expect(despues).toMatchObject({ origen: "pendiente", pendiente: true, nota: "Consulta", actividad_efectiva: "4761300", codigo_efectivo: "1003646" });
    expect(origenDe(despues)).toBe("pendiente");
    expect(contadoresTrasCambio(contadores, [{ antes: base, despues }])).toMatchObject({ por_defecto: 5, pendientes: 3 });
    expect(coincideFiltro(despues, "pendientes")).toBe(true);
    expect(coincideFiltro(despues, "excepciones")).toBe(false);
  });

  it("volver a la regla por defecto desde una excepción", () => {
    const antes = { ...base, origen: "producto", actividad_sin: "475990", codigo_producto_sin: "46410", actividad_efectiva: "475990", codigo_efectivo: "46410" };
    const despues = filaTrasGuardar(antes, { actividad: null, codigo: null, pendiente: false, nota: null }, defaults);
    expect(despues).toMatchObject({ ...base, presentaciones: base.presentaciones });
    expect(contadoresTrasCambio(contadores, [{ antes, despues }])).toMatchObject({ por_defecto: 7, excepciones: 0 });
    expect(coincideFiltro(despues, "excepciones")).toBe(false);
  });

  it("solo la unidad: el origen no cambia y baja «sin unidad»", () => {
    const despues = filaTrasGuardar(base, { actividad: null, codigo: null, pendiente: false, nota: null, unidades: { 2: "6" } }, defaults);
    expect(despues).toMatchObject({ origen: "default", codigo_efectivo: "1003646" });
    expect(contadoresTrasCambio(contadores, [{ antes: base, despues }])).toEqual({ ...contadores, sin_unidad: 2 });
    expect(coincideFiltro(despues, "sin_unidad")).toBe(false);
  });

  it("libro: origen libro y sector 8, aunque tenga código propio (como homologacion_listado)", () => {
    const libro = { ...base, tipo: "libro", origen: "libro", actividad_efectiva: "4761100", codigo_efectivo: null, documento_sector: 8 };
    const despues = filaTrasGuardar(libro, { actividad: "4761100", codigo: "1001075", pendiente: false, nota: null }, defaults);
    expect(despues).toMatchObject({ origen: "libro", documento_sector: 8, codigo_producto_sin: "1001075", actividad_efectiva: "4761100", codigo_efectivo: null });
    expect(contadoresTrasCambio(contadores, [{ antes: libro, despues }])).toEqual(contadores);
  });

  it("cambio de tipo a libro en el asistente mueve el contador", () => {
    const despues = filaTrasGuardar(base, { tipo: "libro", actividad: null, codigo: null, pendiente: false, nota: null }, defaults);
    expect(despues).toMatchObject({ tipo: "libro", origen: "libro", documento_sector: 8, actividad_efectiva: "4761100" });
    expect(contadoresTrasCambio(contadores, [{ antes: base, despues }])).toMatchObject({ por_defecto: 5, libros: 2 });
  });

  it("la fila del listado alcanza para el asistente", () => {
    const { producto, presentaciones } = datosDesdeFila({ ...base, pendiente: true, nota: "x", precio_base: 5 });
    expect(producto).toMatchObject({ id: 7, tipo: "producto", precio_base: 5, homologacion_pendiente: true, homologacion_nota: "x" });
    expect(presentaciones[1]).toEqual({ id: 2, nombre: "Caja", factor_unidad_base: 10, precio: null, unidad_medida_sin: null });
  });
});
