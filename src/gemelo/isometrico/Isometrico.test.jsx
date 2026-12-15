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
  { nivel: 0, ranuras: [{ ubicacion_id: 789, codigo: "AA-0-1", ranura: 1, cajas }] },
] };
const vacio = { revision: 0, superficie: null, muebles: [] };

it("conserva los seis productos de la ranura y solo envía geometría y el ID real", () => {
  const plano = armarPlano([rack], vacio, false);
  const grupo = boxes(plano.items[0].cells[0]);
  expect(grupo).toHaveLength(6);
  const { visible, extra } = sample(grupo, "normal");
  expect(visible[0].alert).toBe(true);
  expect(sample(grupo.map((producto, i) => ({ ...producto, match: i === 4 })), "normal").visible[0].uid)
    .toBe(grupo[4].uid);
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
  const figura = document.querySelector('[aria-label="Abrir mueble AA"]');
  await act(async () => figura.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  expect(seleccionar).toHaveBeenCalledWith(572, figura);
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

it("mantiene los trazos si se cancela la salida y solo descarta tras confirmar", async () => {
  supabase.rpc.mockResolvedValueOnce({ data: vacio });
  await abrir(vi.fn());
  await pulsar("Editar plano");
  await pulsar("Aumentar Ancho");
  boton("Salir de edición").focus();
  await pulsar("Salir de edición");
  const aviso = document.querySelector('[role="alertdialog"]');
  expect(aviso.textContent).toContain("¿Descartar los cambios del plano?");
  expect(document.activeElement).toBe(boton("Cancelar"));
  await act(async () => document.querySelector("dialog[open]").dispatchEvent(new Event("cancel", { cancelable: true })));
  expect(document.activeElement).toBe(boton("Salir de edición"));
  expect(boton("Deshacer").disabled).toBe(false);
  await pulsar("Salir de edición");
  await pulsar("Descartar");
  expect(document.querySelector("dialog[open]")).toBeNull();
  expect(supabase.rpc).toHaveBeenCalledTimes(1);
});

it("permite cancelar la baja de un mueble vacío antes de marcarlo en el borrador", async () => {
  const mueble = { ...rack, niveles: [{ nivel: 0, ranuras: [{ ubicacion_id: 789, ranura: 1, cajas: [] }] }] };
  supabase.rpc.mockResolvedValueOnce({ data: vacio }).mockResolvedValueOnce({
    data: { revision: 1, superficie: { w: 24, d: 20, tiles: {} }, muebles: [] },
  });
  await act(async () => root.render(<Visor zona={9} nombre="Prueba" muebles={[mueble]} puedeEditar abrirMueble={vi.fn()} />));
  await pulsar("Editar plano");
  await pulsar("2 · Muebles (1)");
  await pulsar("Seleccionar mueble AA");
  await pulsar("Eliminar mueble vacío");
  expect(document.querySelector('[role="alertdialog"]').textContent).toContain("¿Eliminar el mueble vacío AA?");
  await pulsar("Cancelar");
  expect(boton("2 · Muebles (1)")).toBeTruthy();
  await pulsar("Eliminar mueble vacío");
  await pulsar("Marcar para eliminar");
  expect(document.body.textContent).toContain("Pendientes de eliminar al guardar · AA");
  expect(supabase.rpc).toHaveBeenCalledTimes(1);
  await pulsar("Guardar plano");
  expect(supabase.rpc).toHaveBeenLastCalledWith("gemelo_iso_guardar_estructura", expect.objectContaining({
    p_bajas: [572], p_muebles: [],
  }));
});

it("permite desplazar la vista con el teclado sin editar la superficie", async () => {
  supabase.rpc.mockResolvedValueOnce({ data: vacio });
  await abrir(vi.fn());
  expect(boton("Mover vista")).toBeUndefined();
  await pulsar("Editar plano");
  await pulsar("Mover vista");
  const dibujo = document.querySelector("dialog[open] svg.map");
  await act(async () => dibujo.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })));
  expect(dibujo.style.transform).toContain("translate(30px,0px)");
  expect(boton("Mover vista").getAttribute("aria-pressed")).toBe("true");
  expect(boton("Deshacer").disabled).toBe(true);
  await act(async () => document.querySelector('dialog[open] button[aria-label="Centrar plano"]').click());
  expect(dibujo.style.transform).toContain("translate(0px,0px)");
});

it("un lector ve el plano guardado sin herramientas de edición", async () => {
  supabase.rpc.mockResolvedValueOnce({ data: { revision: 4, superficie: { w: 6, d: 8, tiles: {} }, muebles: [] } });
  await abrir(vi.fn(), false);
  expect(document.body.textContent).toContain("12 m²");
  expect(boton("Editar plano")).toBeUndefined();
});

it("colorea la planta por el conteo más antiguo de cada mueble", async () => {
  const fecha = dias => new Date(Date.now() - dias * 86400000).toISOString();
  const muebles = [[fecha(4)], [fecha(12)], [fecha(1), null], []].map((fechas, i) => ({
    id: i + 1, letra: "ABCD"[i], niveles: [{ nivel: 0, ranuras: [{
      ubicacion_id: i + 20, ranura: 1,
      cajas: fechas.map((ultimo_conteo_en, n) => ({ producto_id: n + 1, ultimo_conteo_en })),
    }] }],
  }));
  supabase.rpc.mockResolvedValueOnce({ data: vacio });
  await act(async () => root.render(<Visor zona={9} nombre="Prueba" muebles={muebles} abrirMueble={vi.fn()}
    filtro={{ texto: "", antiguedad: true }} />));
  await pulsar("Planta");
  const tramo = letra => document.querySelector(`[data-id="${letra}"] [data-antiguedad]`).dataset.antiguedad;
  expect(["A", "B", "C", "D"].map(tramo)).toEqual(["reciente", "media", "vieja", "vacia"]);
  expect(document.querySelector('[data-id="C"]').getAttribute("aria-description")).toBe("1 caja atrasada");
});

it("dibuja los niveles y ranuras reales de ambas caras del mueble", async () => {
  const mueble = {
    id: 20, letra: "G", tipo: "gondola", caras: 2, plano: { x: 20, y: 20, w: 30, h: 20 },
    lados: [1, 2].map(cara => ({ cara, niveles: [0, 1].map(nivel => ({ nivel, ranuras: [
      { id: cara * 100 + nivel, ranura: 1, codigo: `G${cara}-${nivel}-1`, productos: [{ id: 7 }] },
    ] })) })),
  };
  supabase.rpc.mockResolvedValueOnce({ data: vacio });
  await act(async () => root.render(<Visor zona={9} nombre="Tienda" tienda muebles={[mueble]} abrirMueble={vi.fn()} />));
  for (const cara of [1, 2]) {
    const caraDibujada = document.querySelector(`svg g[data-cara="${cara}"]`);
    expect([...caraDibujada.querySelectorAll("[data-codigo-ranura]")].map(r => r.dataset.codigoRanura))
      .toEqual([`G${cara}-0-1`, `G${cara}-1-1`]);
  }
});

it("permite abrir la lista o reubicar el primer mueble sin posición", async () => {
  supabase.rpc.mockResolvedValueOnce({ data: {
    revision: 1, superficie: { w: 24, d: 20, tiles: {} },
    muebles: [{ id: 572, x: 0, y: 0, w: 8, d: 2, h: 220, type: "rack", turn: false, off: true }],
  } });
  await abrir(vi.fn());
  await pulsar("Ver lista");
  expect(document.querySelector(".gd-lista").textContent).toContain("Sin colocar");
  await pulsar("Mostrar plano");
  await pulsar("Reubicar");
  expect(document.querySelector("dialog[open]").textContent).toContain("Mueble AA");
  expect(boton("Buscar espacio libre")).toBeTruthy();
});

it("duplica en el borrador sin copiar productos y guarda la geometría y el alta juntas", async () => {
  supabase.rpc.mockResolvedValueOnce({ data: vacio })
    .mockResolvedValueOnce({ error: { code: "PGRST202", message: "Sin migración" } });
  await abrir(vi.fn());
  await pulsar("Editar plano");
  await pulsar("2 · Muebles (1)");
  await pulsar("Seleccionar mueble AA");
  await pulsar("Duplicar vacío");
  expect(supabase.rpc).toHaveBeenCalledTimes(1);
  await pulsar("Deshacer");
  expect(boton("2 · Muebles (1)")).toBeTruthy();
  await pulsar("Rehacer");
  await pulsar("Guardar plano");
  const [rpc, args] = supabase.rpc.mock.lastCall;
  expect(rpc).toBe("gemelo_iso_guardar_estructura");
  expect(args.p_bajas).toEqual([]);
  expect(args.p_muebles.map(m => m.id)).toEqual([572]);
  expect(args.p_altas).toEqual([{
    origen: 572, nombre: "Oficina · copia", ranuras: [[1, 0, 1]],
    figura: { x: 0, y: 0, w: 8, d: 2, h: 220, type: "rack", turn: false, off: false },
  }]);
  expect(document.querySelector('[role="alert"]').textContent).toContain("Tus cambios siguen en el editor");
  expect(boton("2 · Muebles (2)")).toBeTruthy();
});

it("crea un mueble del catálogo con sus ranuras y pide recargar el inventario de la zona al guardar", async () => {
  const recargarMuebles = vi.fn();
  supabase.rpc.mockResolvedValueOnce({ data: vacio }).mockResolvedValueOnce({
    data: { revision: 1, superficie: { w: 24, d: 20, tiles: {} }, muebles: [], creados: 1 },
  });
  await act(async () => root.render(<Visor zona={9} nombre="Zona" muebles={[]} puedeEditar
    abrirMueble={vi.fn()} recargarMuebles={recargarMuebles}/>));
  await pulsar("Editar plano");
  await pulsar("Continuar con muebles");
  await pulsar("Nuevo mueble");
  await pulsar("Vitrina");
  await pulsar("Reducir Nivel 3");
  await pulsar("Guardar plano");
  const [, args] = supabase.rpc.mock.lastCall;
  expect(args.p_muebles).toEqual([]);
  expect(args.p_altas[0]).toMatchObject({
    origen: null, nombre: "Vitrina",
    figura: { type: "vitrina", x: 0, y: 0, off: false },
  });
  expect(args.p_altas[0].ranuras).toHaveLength(15);
  expect(args.p_altas[0].ranuras.filter(([, nivel]) => nivel === 3))
    .toEqual([[1, 3, 1], [1, 3, 2], [1, 3, 3]]);
  expect(recargarMuebles).toHaveBeenCalledOnce();
});

it("configura distintos niveles y ranuras por cara para una góndola nueva", async () => {
  supabase.rpc.mockResolvedValueOnce({ data: vacio }).mockResolvedValueOnce({
    data: { revision: 1, superficie: { w: 24, d: 20, tiles: {} }, muebles: [] },
  });
  await act(async () => root.render(<Visor zona={9} nombre="Tienda" tienda muebles={[]} puedeEditar abrirMueble={vi.fn()} />));
  await pulsar("Editar plano");
  await pulsar("Continuar con muebles");
  await pulsar("Nuevo mueble");
  await pulsar("Góndola");
  await pulsar("Reducir Piso");
  await pulsar("Cara 2");
  await pulsar("Reducir Niveles");
  await pulsar("Aumentar Piso");
  await pulsar("Guardar plano");
  const [rpc, args] = supabase.rpc.mock.lastCall;
  expect(rpc).toBe("gemelo_iso_guardar_estructura");
  const alta = args.p_altas[0];
  expect(alta.figura.type).toBe("gondola");
  expect(alta.ranuras.filter(([cara, nivel]) => cara === 1 && nivel === 0))
    .toEqual([[1, 0, 1], [1, 0, 2], [1, 0, 3]]);
  expect(alta.ranuras).toContainEqual([1, 3, 4]);
  expect(alta.ranuras).not.toContainEqual([2, 3, 1]);
  expect(alta.ranuras.filter(([cara, nivel]) => cara === 2 && nivel === 0))
    .toEqual([[2, 0, 1], [2, 0, 2], [2, 0, 3], [2, 0, 4], [2, 0, 5]]);
});

it("agrega niveles o ranuras sin incluir cajas en la edición estructural", async () => {
  supabase.rpc.mockResolvedValueOnce({ data: vacio }).mockResolvedValueOnce({
    data: { revision: 1, superficie: { w: 24, d: 20, tiles: {} }, muebles: [] },
  });
  await abrir(vi.fn());
  await pulsar("Editar plano");
  await pulsar("2 · Muebles (1)");
  await pulsar("Seleccionar mueble AA");
  expect(boton("Reducir Piso").disabled).toBe(true);
  await pulsar("Aumentar Piso");
  await pulsar("Aumentar Niveles");
  await pulsar("Deshacer");
  expect(boton("Aumentar Nivel 1")).toBeUndefined();
  await pulsar("Rehacer");
  expect(boton("Aumentar Nivel 1")).toBeTruthy();
  await pulsar("Guardar plano");
  const [rpc, args] = supabase.rpc.mock.lastCall;
  expect(rpc).toBe("gemelo_iso_guardar_distribucion");
  expect(args.p_ajustes).toEqual([{
    id: 572,
    antes: { caras: 1, nombre: "Oficina", nota1: null, nota2: null, ranuras: [[1, 0, 1]] },
    despues: { caras: 1, nombre: "Oficina", nota1: null, nota2: null,
      ranuras: [[1, 0, 1], [1, 0, 2], [1, 1, 1], [1, 1, 2]] },
  }]);
});

it("detecta que una copia vacía quedó desactualizada si se cambia la estructura original en el mismo borrador", async () => {
  supabase.rpc.mockResolvedValueOnce({ data: vacio });
  await abrir(vi.fn());
  await pulsar("Editar plano");
  await pulsar("2 · Muebles (1)");
  await pulsar("Seleccionar mueble AA");
  await pulsar("Duplicar vacío");
  await pulsar("Muebles");
  await pulsar("Seleccionar mueble AA");
  await pulsar("Aumentar Piso");
  await pulsar("Guardar plano");
  expect(document.querySelector('[role="alert"]').textContent).toContain("vuelve a duplicar");
  expect(supabase.rpc).toHaveBeenCalledTimes(1);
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
