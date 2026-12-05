import { describe, expect, it, vi } from "vitest";
import {
  codigoEfectivo, csvHomologacion, lineaSinCatalogo, mensajeErrorSin, origenDe, resumenHomologacion,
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
