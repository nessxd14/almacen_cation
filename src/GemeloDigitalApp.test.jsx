// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GemeloDigitalApp from './GemeloDigitalApp';
import { abreviaturaUnidad, nombreUnidad, resalte, resumenMueble } from './lib/gemelo';

const db = vi.hoisted(() => ({ rpcs: [], rol: 'admin', pendiente: false, almacenNuevo: null }));

const caja = (id, nombre, cantidad, extra = {}) => ({
  producto_id: id, nombre, sku_interno: `SKU-${id}`, tipo: 'producto', unidad_base: 'unidad', tamano_caja: null,
  imagen_miniatura_url: null, cantidad_base: cantidad, asignada: true, conteo_pendiente: null, ultimo_conteo: null, ...extra,
});
const zonas = {
  1: {
    id: 1, codigo: 'HUECO', estado: 'activo', solicitado_por: null, solicitado_en: null,
    muebles: [{ id: 10, letra: 'A', nombre: null, niveles: [
      { nivel: 0, ranuras: [{ ranura: 1, ubicacion_id: 100, cajas: [caja(7, 'RESMA CARTA', 40), caja(8, 'CUADERNO', 0)] }, { ranura: 2, ubicacion_id: 101, cajas: [] }] },
    ] }],
  },
  2: {
    id: 2, codigo: 'GARAJE', estado: 'activo', solicitado_por: null, solicitado_en: null,
    muebles: [{ id: 20, letra: 'A', nombre: null, niveles: [
      { nivel: 0, ranuras: [{ ranura: 1, ubicacion_id: 200, cajas: [caja(9, 'TIZA BLANCA', 5)] }] },
    ] }],
  },
};

function responder(nombre, args) {
  const estado = db.pendiente ? 'borrado_pendiente' : 'activo';
  switch (nombre) {
    case 'gemelo_almacenes':
      return {
        sucursal_id: 1, por_ubicar: { ubicacion_id: 58, cajas: 3 },
        almacenes: Object.values(zonas).concat(db.almacenNuevo ?? [])
          .map((z) => ({ id: z.id, codigo: z.codigo, estado, muebles: z.muebles.length, ranuras: 2, ocupadas: 1, cajas: 1, pendientes: 0 })),
      };
    case 'gemelo_zona': return { ...(zonas[args.p_zona_id] ?? db.almacenNuevo), estado };
    case 'gemelo_zona_crear':
      db.almacenNuevo = { id: 3, codigo: args.p_nombre.toUpperCase(), muebles: [] };
      return db.almacenNuevo.id;
    case 'gemelo_iso_leer':
      return args.p_zona_id === db.almacenNuevo?.id ? { revision: 0, superficie: null, muebles: [] } : null;
    case 'gemelo_iso_guardar':
      return args.p_revision + 1;
    case 'gemelo_buscar_ranura': return [
      { ubicacion_id: 100, zona_id: 1, zona: 'HUECO', mueble_id: 10, codigo: 'A-0-1' },
      { ubicacion_id: 200, zona_id: 2, zona: 'GARAJE', mueble_id: 20, codigo: 'A-0-1' },
    ];
    case 'gemelo_buscar':
      return [{ producto_id: 9, nombre: 'TIZA BLANCA', unidad_base: 'unidad', ubicacion_id: 200, cantidad_base: 5, zona_id: 2, zona: 'GARAJE', mueble_id: 20, codigo: 'A-0-1' }];
    case 'gemelo_producto': return {
        producto_id: args.p_producto_id, nombre: 'X', unidad_base: 'unidad', por_ubicar_base: 0,
        lugares: [{ tipo: 'otra', ubicacion_id: 70, cantidad_base: 8, codigo_zona: 'PLANTA BAJA', estante: 'Estante', nivel: 'B', compartimiento: '2' }],
      };
    case 'gemelo_origenes':
      return [
        { ubicacion_id: 58, es_por_ubicar: true, codigo_zona: 'POR UBICAR', productos: 1 },
        { ubicacion_id: 70, es_por_ubicar: false, codigo_zona: 'PLANTA BAJA', estante: 'Estante', nivel: 'B', compartimiento: '2', productos: 1 },
      ];
    case 'gemelo_por_ubicar':
      return args.p_origen === 70 ? [{ producto_id: 9, nombre: 'TIZA BLANCA', sku_interno: 'SKU-9', unidad_base: 'unidad', cantidad_base: 8 }] : [];
    default: return null;
  }
}

vi.mock('./supabaseClient', () => ({
  supabase: { rpc: (nombre, args) => { db.rpcs.push({ nombre, args }); return Promise.resolve({ data: responder(nombre, args), error: null }); } },
}));
vi.mock('./lib/useAuth', () => ({ useUsuarioActual: () => ({ id: 'u1', nombre: 'Ana', rol: db.rol }) }));

let contenedor, root;
const esperar = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
async function montar(rol = 'admin') {
  db.rol = rol;
  await act(async () => { root.render(<GemeloDigitalApp />); });
  await esperar();
}
const boton = (texto, base = document.body) => [...base.querySelectorAll('button,[role="button"]')]
  .find((b) => b.getAttribute('aria-label') === texto || b.textContent.trim() === texto);
async function pulsar(elemento) {
  const destino = typeof elemento === 'string' ? boton(elemento) : elemento;
  expect(destino, `no se encontró ${elemento}`).toBeTruthy();
  await act(async () => { destino.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await esperar();
}
async function escribir(input, valor) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, valor); input.dispatchEvent(new Event('input', { bubbles: true })); });
}
const llamadas = (nombre) => db.rpcs.filter((r) => r.nombre === nombre);
const cajaDe = (nombre) => [...contenedor.querySelectorAll('.gemelo-caja')].find((b) => b.getAttribute('aria-label').startsWith(nombre));
async function abrirResma() {
  await pulsar('Abrir mueble A');
  await pulsar(cajaDe('RESMA CARTA'));
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  db.rpcs = []; db.pendiente = false; db.almacenNuevo = null;
  window.happyDOM.setViewport({ width: 1400, height: 900 });
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

describe('Gemelo digital', () => {
  it('reutiliza la consulta al abrir la ficha desde el panel de la caja', async () => {
    await montar();
    await abrirResma();
    expect(llamadas('gemelo_producto')).toHaveLength(1);
    await pulsar('Ver ficha del producto');
    expect(llamadas('gemelo_producto')).toHaveLength(1);
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await esperar();
    expect(llamadas('gemelo_producto')).toHaveLength(2);
  });

  it('resume las cajas compartidas y conserva sus cantidades en el detalle, incluso sin stock', async () => {
    await montar();
    await pulsar('Abrir mueble A');
    expect(cajaDe('RESMA CARTA').getAttribute('aria-label')).toBe('RESMA CARTA, 40 unidades, ubicación A-0-1');
    const ranura = cajaDe('RESMA CARTA').closest('.gemelo-ranura');
    expect(ranura.textContent).toContain('2 cajas');
    expect(ranura.textContent).not.toContain('RESMA CARTA');
    await pulsar('Ranura A-0-1');
    const detalle = contenedor.querySelector('aside[aria-label="Detalle"]');
    expect(detalle.textContent).toMatch(/RESMA CARTA.*40\s*unidades/);
    expect(detalle.textContent).toMatch(/CUADERNO.*0\s*unidades/);
  });

  it('vuelve de una caja a la lista de su ranura y recupera el foco en la caja', async () => {
    await montar();
    await pulsar('Abrir mueble A');
    await pulsar('Ranura A-0-1');
    const detalle = contenedor.querySelector('aside[aria-label="Detalle"]');
    const fila = (nombre) => [...detalle.querySelectorAll('button')].find(b => b.textContent.includes(nombre));
    await pulsar(fila('RESMA CARTA'));
    const volver = boton('Volver a la ranura A-0-1', detalle);
    expect(document.activeElement).toBe(volver);
    await pulsar(volver);
    expect(document.activeElement).toBe(fila('RESMA CARTA'));
    expect(fila('CUADERNO')).toBeTruthy();
    await pulsar(boton('Cerrar detalle', detalle));
    expect(document.activeElement).toBe(boton('Ranura A-0-1'));
  });

  it('distingue una ranura escrita repetida y conserva su QR al imprimir desde una caja', async () => {
    await montar();
    await pulsar('Escanear código');
    const campo = contenedor.querySelector('input[name="codigo"]');
    campo.value = 'a-0-1';
    await act(async () => campo.form.requestSubmit());
    await esperar(330);
    expect(boton('Abrir ranura GARAJE · A-0-1')).toBeTruthy();
    await pulsar('Abrir ranura HUECO · A-0-1');
    const detalle = contenedor.querySelector('aside[aria-label="Detalle"]');
    await pulsar([...detalle.querySelectorAll('button')].find(b => b.textContent.includes('RESMA CARTA')));
    expect(detalle.querySelector('[aria-label="Código QR de la ficha del producto"]')).toBeTruthy();
    await pulsar('Imprimir etiqueta QR de A-0-1');
    expect([...document.querySelectorAll('.ge-qr')].map(q => q.dataset.valor)).toEqual(['GEMELO:U:100']);
  });

  it('cambia entre «Conteo correcto» y «Ajustar al conteo»; el ajuste lleva lo contado', async () => {
    await montar('almacenero');
    await abrirResma();
    expect(boton('Conteo correcto')).toBeTruthy();
    expect(boton('Ajustar al conteo')).toBeUndefined();

    await pulsar('Conteo correcto');
    expect(llamadas('gemelo_conteo_registrar')[0].args).toEqual({ p_producto_id: 7, p_ubicacion_id: 100, p_contado_base: 40, p_sistema_visto: 40 });
    expect(document.body.textContent).toContain('Conteo confirmado · sin cambios en el stock');

    await escribir(contenedor.querySelector('input[aria-label="Cantidad contada"]'), '37');
    expect(boton('Conteo correcto')).toBeUndefined();
    expect(document.body.textContent).toContain('Se registrará como ajuste de −3 unidades.');
    await pulsar('Ajustar al conteo');
    const dialogo = document.querySelector('dialog');
    expect(dialogo.textContent).toContain('¿Ajustar RESMA CARTA en HUECO · A-0-1 de 40 a 37? Queda registrado como ajuste a tu nombre.');
    expect(llamadas('gemelo_conteo_registrar')).toHaveLength(1);
    await pulsar(boton('Ajustar al conteo', dialogo));
    expect(llamadas('gemelo_conteo_registrar')[1].args).toMatchObject({ p_contado_base: 37, p_sistema_visto: 40 });
  });

  it('mueve una caja a otro almacén manteniendo el movimiento activo', async () => {
    await montar();
    await abrirResma();
    await pulsar('Mover de ranura');
    expect(document.body.textContent).toContain('Moviendo RESMA CARTA desde HUECO · A-0-1');
    await pulsar([...contenedor.querySelectorAll('nav[aria-label="Almacenes"] button')].find((b) => b.textContent.includes('GARAJE')));
    await pulsar('Abrir mueble A');
    expect(contenedor.textContent).toContain('Soltar aquí');
    await pulsar('Ranura A-0-1');
    expect(llamadas('gemelo_mover')).toHaveLength(0);
    await pulsar(boton('Mover', document.querySelector('dialog')));
    expect(llamadas('gemelo_mover')[0].args).toEqual({ p_producto_id: 7, p_origen: 100, p_destino: 200, p_saldo_esperado: 40 });
    expect(document.body.textContent).not.toContain('Moviendo RESMA CARTA');
  });

  it('confirma un traslado parcial conservando el saldo esperado y permitiendo elegir otro destino', async () => {
    await montar();
    await abrirResma();
    await pulsar('Mover de ranura');
    await pulsar('Ranura A-0-2');
    await pulsar(boton('Elegir otro destino', document.querySelector('dialog')));
    expect(llamadas('gemelo_mover_parcial')).toHaveLength(0);
    await pulsar('Ranura A-0-2');
    const dialogo = document.querySelector('dialog');
    await escribir(dialogo.querySelector('input[type="number"]'), '7.5');
    await pulsar(boton('Mover', dialogo));
    expect(llamadas('gemelo_mover_parcial')[0].args).toEqual({
      p_producto_id: 7, p_origen: 100, p_destino: 101, p_saldo_esperado: 40, p_cantidad_base: 7.5,
    });
    expect(llamadas('gemelo_mover')).toHaveLength(0);
  });

  it('trae una caja desde una ubicación anterior al gemelo', async () => {
    await montar('almacenero');
    await pulsar('Abrir mueble A');
    await pulsar('Ranura A-0-2');
    await pulsar('+ Agregar caja a esta ranura');
    const desde = document.querySelector('dialog select');
    expect(desde.textContent).toContain('PLANTA BAJA › Estante B › 2 (1 producto)');
    await act(async () => { desde.value = '70'; desde.dispatchEvent(new Event('change', { bubbles: true })); });
    await esperar();
    await pulsar([...document.querySelectorAll('dialog button')].find((b) => b.textContent.includes('TIZA BLANCA')));
    const dialogo = document.querySelector('dialog');
    expect(dialogo.textContent).toContain('En PLANTA BAJA › Estante B › 2: 8 unidades');
    await pulsar(boton('Colocar en HUECO · A-0-2', dialogo));
    expect(llamadas('gemelo_colocar')[0].args).toEqual({ p_producto_id: 9, p_ubicacion_destino: 101, p_cantidad_base: 8, p_origen: 70 });
  });

  it('distingue códigos iguales y abre la ranura del almacén elegido', async () => {
    await montar();
    const input = contenedor.querySelector('input[aria-label="Buscar producto"]');
    await escribir(input, 'a-0-1');
    await esperar(340);
    expect(llamadas('gemelo_buscar_ranura')[0].args).toEqual({ p_codigo: 'a-0-1' });
    expect(boton('Abrir ranura HUECO · A-0-1')).toBeTruthy();
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(contenedor.querySelector('section[aria-label="Mueble A"]')).toBeNull();
    await pulsar('Abrir ranura GARAJE · A-0-1');
    expect(contenedor.querySelector('section[aria-label="Mueble A"]').textContent).toContain('GARAJE');
    expect(contenedor.querySelector('aside[aria-label="Detalle"]').textContent).toContain('Ranura seleccionada');
  });

  it('conserva el almacén al ir del plano al mueble y volver', async () => {
    await montar();
    await pulsar([...contenedor.querySelectorAll('nav[aria-label="Almacenes"] button')].find((b) => b.textContent.includes('GARAJE')));
    await pulsar('Abrir mueble A');
    await pulsar('Volver a la vista general');
    expect(contenedor.textContent).toContain('Almacén GARAJE');
  });

  it('recupera el foco en el mueble de la lista al volver del frente', async () => {
    await montar();
    await pulsar('Lista de muebles');
    await pulsar('Abrir mueble A');
    const volver = boton('Volver a la vista general');
    expect(document.activeElement).toBe(volver);
    await pulsar(volver);
    expect(document.activeElement).toBe(boton('Abrir mueble A'));
    expect(contenedor.querySelector('.gd-lista')).toBeTruthy();
  });

  it('conserva la pantalla completa del navegador al cambiar de almacén y de modo', async () => {
    let actual = null;
    const cambiar = (el) => { actual = el; document.dispatchEvent(new Event('fullscreenchange')); };
    const definir = (obj, clave, descriptor) => {
      const anterior = Object.getOwnPropertyDescriptor(obj, clave);
      Object.defineProperty(obj, clave, { configurable: true, ...descriptor });
      return () => anterior ? Object.defineProperty(obj, clave, anterior) : delete obj[clave];
    };
    const restaurar = [
      definir(document, 'fullscreenEnabled', { value: true }),
      definir(document, 'fullscreenElement', { get: () => actual }),
      definir(document.documentElement, 'requestFullscreen', { value: async () => cambiar(document.documentElement) }),
      definir(document, 'exitFullscreen', { value: async () => cambiar(null) }),
    ];
    try {
      await montar();
      await pulsar('Pantalla completa del navegador');
      await pulsar([...contenedor.querySelectorAll('nav[aria-label="Almacenes"] button')].find(b => b.textContent.includes('GARAJE')));
      expect(actual).toBe(document.documentElement);
      await pulsar('Abrir mueble A');
      await pulsar('Modo celular');
      expect(boton('Salir de pantalla completa del navegador').getAttribute('aria-pressed')).toBe('true');
      await act(async () => root.render(null));
      expect(actual).toBeNull();
    } finally {
      restaurar.forEach(fn => fn());
    }
  });

  it('un resultado de otro almacén cambia de almacén y selecciona la caja', async () => {
    await montar();
    await escribir(contenedor.querySelector('input[aria-label="Buscar producto"]'), 'tiza');
    await esperar(350);
    await pulsar([...contenedor.querySelectorAll('button')].find((b) => b.textContent.includes('GARAJE · A-0-1')));
    expect(contenedor.querySelector('section[aria-label="Mueble A"]').textContent).toContain('GARAJE');
    expect(cajaDe('TIZA BLANCA').classList.contains('is-seleccionada')).toBe(true);
    expect(contenedor.textContent).toContain('Caja seleccionada');
  });

  it('abre Superficie al crear un almacén y guarda el plano en su ID nuevo', async () => {
    await montar();
    await act(async () => contenedor.querySelector('[aria-label="Elegir almacén"]').click());
    await pulsar('+ Nuevo almacén');
    const nombre = contenedor.querySelector('[aria-label="Nombre del almacén nuevo"]');
    await escribir(nombre, 'Depósito nuevo');
    await act(async () => nombre.form.requestSubmit());
    await esperar();
    const editor = () => document.querySelector('dialog[aria-label="Editar plano"][open]');
    expect(editor().textContent).toContain('Forma inicial');
    expect(llamadas('gemelo_zona_crear')).toHaveLength(1);
    await pulsar('Aumentar Ancho');
    await pulsar('Guardar plano');
    expect(llamadas('gemelo_iso_guardar')[0].args).toEqual({
      p_zona_id: 3, p_revision: 0, p_superficie: { w: 25, d: 20, tiles: {} }, p_muebles: [],
    });
    expect(editor()).toBeNull();
    expect(contenedor.querySelector('[aria-label="Elegir almacén"]').textContent).toContain('DEPÓSITO NUEVO');
    await pulsar('Modo edición');
    expect(editor().textContent).toContain('Forma inicial');
    await pulsar('Salir de edición');
    expect(editor()).toBeNull();
  });

  it('el almacenero no tiene botones de estructura ni «+ Nuevo almacén»', async () => {
    await montar('almacenero');
    expect(boton('+ Nuevo almacén')).toBeUndefined();
    expect(boton('+ Agregar mueble')).toBeUndefined();
    expect(boton('Modo edición')).toBeUndefined();
    expect(boton('Solicitar borrado del almacén')).toBeUndefined();
  });

  it('el gerente solo lee, y ve Aprobar/Rechazar solo con un borrado pendiente', async () => {
    await montar('gerente');
    expect(boton('Aprobar borrado')).toBeUndefined();
    await abrirResma();
    expect(contenedor.querySelector('input[aria-label="Cantidad contada"]')).toBeNull();
    expect(boton('Mover de ranura')).toBeUndefined();
    expect(boton('Quitar de la ranura')).toBeUndefined();

    db.pendiente = true;
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await esperar();
    await pulsar('Volver a la vista general');
    expect(boton('Rechazar')).toBeTruthy();
    expect(boton('Cancelar solicitud')).toBeUndefined();
    await pulsar('Aprobar borrado');
    expect(llamadas('gemelo_zona_resolver_borrado')).toHaveLength(0);
    await pulsar(boton('Aprobar borrado', document.querySelector('dialog')));
    expect(llamadas('gemelo_zona_resolver_borrado')[0].args).toEqual({ p_zona_id: 1, p_aprobar: true });
  });

  it('no consulta en intervalos y vuelve a leer al recuperar la ventana', async () => {
    await montar();
    const antes = db.rpcs.length;
    await esperar(80);
    expect(db.rpcs).toHaveLength(antes);
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await esperar();
    expect(llamadas('gemelo_zona')).toHaveLength(2);
  });

  it('desactiva las animaciones con prefers-reduced-motion', () => {
    const css = readFileSync(resolve('src/gemelo.css'), 'utf8');
    const regla = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(regla).toMatch(/\.gemelo \*,/);
    expect(regla).toContain('animation: none !important');
    expect(regla).toContain('transition: none !important');
  });
});

describe('derivados del gemelo', () => {
  it('pluraliza y abrevia la unidad base', () => {
    expect(nombreUnidad('Unidad', 1)).toBe('unidad');
    expect(nombreUnidad('CAJA X 24', 3)).toBe('cajas x 24');
    expect(nombreUnidad('SET', 2)).toBe('sets');
    expect(abreviaturaUnidad('PAQUETE X 6')).toBe('paq');
  });

  it('resume la ocupación y resalta por texto o desfase', () => {
    expect(resumenMueble(zonas[1].muebles[0])).toMatchObject({ ranuras: 2, ocupadas: 1, cajas: 2, ocupacion: 50, filas: 1, columnas: 2 });
    const filtro = { texto: '', soloDesfases: false, ids: new Set() };
    expect(resalte(caja(1, 'LÁPIZ', 1), filtro)).toBeNull();
    expect(resalte(caja(1, 'LÁPIZ', 1), { ...filtro, texto: 'lapiz' })).toBe(true);
    expect(resalte(caja(1, 'LÁPIZ', 1), { ...filtro, soloDesfases: true })).toBe(false);
  });
});
