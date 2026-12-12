// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { supabase } from "../../supabaseClient";
import { armarPlano, parametros } from "./adaptador";
import { boxes, sample } from "./contenido";
import Visor from "./Visor";
import AccionesPlano from "./AccionesPlano";

vi.mock("../../supabaseClient", () => ({ supabase: { rpc: vi.fn() } }));

const cajas = Array.from({ length: 6 }, (_, i) => ({
  producto_id: 10 + i, tamano_caja: "chica", conteo_pendiente: i === 5, cantidad_base: 40,
}));
const rack = { id: 572, letra: "AA", nombre: "Oficina", niveles: [
  { nivel: 0, ranuras: [{ ubicacion_id: 789, codigo: "AA-0-1", cajas }] },
] };
const vacio = { revision: 0, superficie: null, muebles: [] };

it("conserva los seis productos de la ranura y solo envía geometría y el ID real", () => {
  const plano = armarPlano([rack], vacio, false);
  const grupo = boxes(plano.items[0].cells[0]);
  expect(grupo).toHaveLength(6);
  const { visible, extra } = sample(grupo, "normal");
  expect(visible[0].alert).toBe(true);
  expect(extra).toBe(3);
  const args = parametros(9, 3, plano);
  expect(args.p_muebles).toEqual([{ id: 572, x: 2, y: 2, w: 8, d: 2, h: 220, type: "rack", turn: false, off: false }]);
  expect(args.p_revision).toBe(3);
});

it("importa porcentajes sin mutar Tienda, conserva ambas caras y no superpone figuras", () => {
  const tienda = {
    id: 20, letra: "G", tipo: "gondola", plano: { x: 25, y: 25, w: 10, h: 30 },
    lados: [1, 2].map(cara => ({ cara, niveles: [{ nivel: 0, ranuras: [
      { id: cara, productos: [{ id: 123, hueco: cara === 2 }] },
    ] }] })),
  };
  const muebles = [tienda, { ...tienda, id: 21, letra: "H" }];
  const previo = structuredClone(muebles);
  const plano = armarPlano(muebles, vacio, true);
  expect(plano.items[0]).toMatchObject({ x: 6, y: 5, turn: true, w: 6, d: 2, off: false });
  expect(plano.items[0].cells[1]).toMatchObject({ face: 2, alert: true });
  expect(plano.items[1].off).toBe(true);
  const { p_muebles, p_superficie } = parametros(7, 0, plano);
  expect(p_muebles[1]).toMatchObject({ x: 0, y: 0, off: true });
  const nuevo = { ...tienda, letra: "G", id: 22 };
  const lectura = armarPlano([nuevo], { muebles: p_muebles, superficie: p_superficie, revision: 1 }, true);
  expect(lectura.items[0].off).toBe(true);
  expect(muebles).toEqual(previo);
});

let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  supabase.rpc.mockReset();
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});
const boton = nombre => [...document.querySelectorAll("button")].find(
  b => b.textContent.trim() === nombre || b.getAttribute("aria-label") === nombre);
const pulsar = nombre => act(async () => boton(nombre).click());
const abrir = (abrirMueble, puedeEditar = true) => act(async () => {
  root.render(<Visor zona={9} nombre="Prueba" muebles={[rack]} abrirMueble={abrirMueble}
    puedeEditar={puedeEditar} cerrar={vi.fn()} />);
});

it("mantiene el acceso al mueble sin habilitar escritura cuando falta la migración", async () => {
  supabase.rpc.mockResolvedValueOnce({ error: { code: "PGRST202" } });
  const seleccionar = vi.fn();
  await abrir(seleccionar);
  expect(boton("Editar plano")).toBeUndefined();
  const figura = document.querySelector('[aria-label="Abrir mueble AA, Oficina"]');
  await act(async () => figura.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  expect(seleccionar).toHaveBeenCalledWith(572);
  expect(supabase.rpc).toHaveBeenCalledExactlyOnceWith("gemelo_iso_leer", { p_zona_id: 9 });
});

it("protege el borrador en un conflicto sin reintentar con otra revisión", async () => {
  supabase.rpc.mockResolvedValueOnce({ data: vacio })
    .mockResolvedValueOnce({ error: { message: "GEMELO_ISO_CAMBIO: actualización concurrente" } });
  await abrir(vi.fn());
  await pulsar("Editar plano");
  await pulsar("Aumentar Ancho");
  await pulsar("Guardar plano");
  expect(document.querySelector('[role="alert"]').textContent).toContain("No se guardaron");
  expect(boton("Deshacer").disabled).toBe(false);
  expect(supabase.rpc).toHaveBeenLastCalledWith("gemelo_iso_guardar", expect.objectContaining({
    p_revision: 0, p_zona_id: 9, p_superficie: { w: 25, d: 20, tiles: {} },
  }));
  expect(supabase.rpc).toHaveBeenCalledTimes(2);
});

it("un lector ve el plano guardado sin herramientas de edición", async () => {
  supabase.rpc.mockResolvedValueOnce({ data: { revision: 4, superficie: { w: 6, d: 8, tiles: {} }, muebles: [] } });
  await abrir(vi.fn(), false);
  expect(document.body.textContent).toContain("12 m²");
  expect(boton("Editar plano")).toBeUndefined();
});

it("Escape sale de la pantalla nativa sin cancelar el plano ni cambiar el menú", async () => {
  let activa = null;
  const definir = (obj, clave, valor) => {
    const anterior = Object.getOwnPropertyDescriptor(obj, clave);
    Object.defineProperty(obj, clave, { configurable: true, ...valor });
    return () => {
      if (anterior) Object.defineProperty(obj, clave, anterior);
      else delete obj[clave];
    };
  };
  function cambiar(elemento) {
    activa = elemento;
    document.dispatchEvent(new Event("fullscreenchange"));
  }
  const restaurar = [
    definir(document, "fullscreenEnabled", { value: true }),
    definir(document, "fullscreenElement", { get: () => activa }),
    definir(document.documentElement, "requestFullscreen", { value: async () => cambiar(document.documentElement) }),
    definir(document, "exitFullscreen", { value: async () => cambiar(null) }),
  ];
  try {
    await act(async () => root.render(<AccionesPlano />));
    await pulsar("Pantalla completa del navegador");
    expect(activa).toBe(document.documentElement);
    const escape = new KeyboardEvent("keydown", { key: "Escape", cancelable: true, bubbles: true });
    await act(async () => { document.dispatchEvent(escape); });
    expect(escape.defaultPrevented).toBe(true);
    expect(activa).toBeNull();
    expect(boton("Pantalla completa del navegador").getAttribute("aria-pressed")).toBe("false");
  } finally {
    restaurar.forEach(fn => fn());
  }
});
