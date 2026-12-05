import { describe, expect, it } from "vitest";
import { unidadSinSugerida } from "./unidadSin";

describe("unidadSinSugerida", () => {
  it.each([
    ["Unidad", "57"], ["unidad (bienes)", "57"],
    ["cajita", "6"], ["master (40)", "6"], ["paquete (12)", "42"], ["caja x set", "130"], ["set", "130"], ["Set x 12", "130"],
    ["Caja", "6"], ["Cajita ×10", "6"], ["caja máster", "6"], ["CAJA MASTER", "6"], ["master (24)", "6"],
    ["Paquete", "42"], ["paquet (12)", "42"], ["paqute", "42"], ["paquetes (12)", "42"], ["pack", "42"], ["jaba x 12paq", "42"],
    ["Resma", "51"], ["tubo", "86"], ["bote (60 und)", "121"], ["envase", "80"], ["Hoja", "20"], ["rollo", "70"],
    ["  CAJA  ", "6"],
  ])("«%s» → %s", (nombre, codigo) => {
    expect(unidadSinSugerida(nombre)).toBe(codigo);
  });

  it.each(["Pieza", "Metro", "Docena", "", null, undefined, "x caja"])("«%s» no se reconoce", (nombre) => {
    expect(unidadSinSugerida(nombre)).toBeNull();
  });
});
