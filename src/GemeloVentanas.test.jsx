// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GemeloDigitalApp from './GemeloDigitalApp';
import { posicionVentana } from './lib/gemelo';

const db = vi.hoisted(() => ({ rpcs: [], rol: 'admin' }));
const haceDias = (n) => new Date(Date.now() - n * 86400000).toISOString();

const caja = (id, nombre, cantidad, extra = {}) => ({
  producto_id: id, nombre, sku_interno: `SKU-${id}`, tipo: 'producto', unidad_base: 'unidad', tamano_caja: null,
  cantidad_base: cantidad, asignada: true, conteo_pendiente: null, ultimo_conteo: null, ultimo_conteo_en: null,
  es_principal: false, lugares: 1, ...extra,
});
const zona = {
  id: 1, codigo: 'HUECO', estado: 'activo', muebles: [{ id: 10, letra: 'A', nombre: null, niveles: [{ nivel: 0, ranuras: [
    { ranura: 1, ubicacion_id: 100, bloqueo_motivo: null, cajas: [
      caja(7, 'RESMA CARTA', 40, { ultimo_conteo_en: haceDias(2), es_principal: true, lugares: 3, conteo_pendiente: { contado: 38 } }),
      caja(8, 'CUADERNO', 3, { tipo: 'libro' }),
    ] },
    { ranura: 2, ubicacion_id: 101, bloqueo_motivo: 'Rota', cajas: [] },
    { ranura: 3, ubicacion_id: 102, bloqueo_motivo: null, cajas: [caja(7, 'RESMA CARTA', 5, { lugares: 3 })] },
    { ranura: 4, ubicacion_id: 103, bloqueo_motivo: null, cajas: [] },
  ] }] }],
};

function responder(nombre) {
  switch (nombre) {
    case 'gemelo_almacenes': return { sucursal_id: 1, por_ubicar: { ubicacion_id: 58, cajas: 0 },
      almacenes: [{ id: 1, codigo: 'HUECO', estado: 'activo', muebles: 1, ranuras: 4, ocupadas: 2, cajas: 3, pendientes: 1 }] };
    case 'gemelo_zona': return zona;
    case 'gemelo_avance': return { porcentaje: 100, cajas_por_ubicar: 0 };
    case 'gemelo_producto': return { producto_id: 7, nombre: 'RESMA CARTA', unidad_base: 'unidad', por_ubicar_base: 0, lugares: [] };
    case 'gemelo_por_ubicar': return [];
    default: return null;
  }
}

vi.mock('./supabaseClient', () => ({
  supabase: { rpc: (nombre, args) => { db.rpcs.push({ nombre, args }); return Promise.resolve({ data: responder(nombre, args), error: null }); } },
}));
vi.mock('./lib/useAuth', () => ({ useUsuarioActual: () => ({ id: 'u1', nombre: 'Ana', rol: db.rol }) }));

let contenedor, root;
const esperar = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const boton = (texto, base = document.body) => [...base.querySelectorAll('button,[role="button"]')]
  .find((b) => b.getAttribute('aria-label') === texto || b.textContent.trim() === texto);
async function pulsar(elemento) {
  expect(elemento).toBeTruthy();
  await act(async () => { elemento.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await esperar();
}
const ventana = () => document.querySelector('[role="dialog"].gemelo-ventana');
const cajas = (nombre) => [...contenedor.querySelectorAll('.gemelo-caja')].filter((b) => b.getAttribute('aria-label').startsWith(nombre));
const hueco = (codigo) => contenedor.querySelector(`button[aria-label="Ranura ${codigo}"]`);
const rect = (left, top, width, height) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });

async function montar({ rol = 'admin', ancho = 1400 } = {}) {
  db.rol = rol;
  window.happyDOM.setViewport({ width: ancho, height: 900 });
  await act(async () => { root.render(<GemeloDigitalApp />); });
  await esperar();
  await pulsar(boton('Ventana rápida'));
  await pulsar(boton('Abrir mueble A'));
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  db.rpcs = [];
  window.history.replaceState(null, '', '/');
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; vi.restoreAllMocks(); });

describe('posición de la ventana', () => {
  const pantalla = { alto: 400, vw: 1400, vh: 900 };
  it('a la derecha del elemento cuando cabe, con el zoom saliendo de su centro', () => {
    const p = posicionVentana({ left: 200, top: 300, width: 60, height: 40 }, pantalla);
    expect(p.left).toBe(274);
    expect(p.top).toBe(120);
    expect(p.origen).toBe('-44px 200px');
  });
  it('a la izquierda cuando a la derecha no cabe', () => {
    expect(posicionVentana({ left: 1200, top: 300, width: 60, height: 40 }, pantalla).left).toBe(1200 - 340 - 14);
  });
  it('centrada sobre el elemento si no cabe a ningún lado, y siempre dentro de la pantalla', () => {
    const angosta = { alto: 400, vw: 600, vh: 900 };
    expect(posicionVentana({ left: 250, top: 300, width: 100, height: 40 }, angosta).left).toBe(130);
    expect(posicionVentana({ left: 20, top: 300, width: 100, height: 40 }, { ...angosta, vw: 400 }).left).toBe(12);
    expect(posicionVentana({ left: 200, top: 5, width: 60, height: 20 }, pantalla).top).toBe(12);
    expect(posicionVentana({ left: 200, top: 880, width: 60, height: 20 }, pantalla).top).toBe(900 - 400 - 12);
    expect(posicionVentana({ left: 200, top: 400, width: 60, height: 20 }, { ...pantalla, alto: 2000 }).top).toBe(12);
  });
});

describe('ventana de caja', () => {
  it('se abre junto a la caja con su producto, y el panel derecho sigue mostrándola', async () => {
    await montar();
    const resma = cajas('RESMA CARTA')[0];
    resma.getBoundingClientRect = rect(300, 400, 60, 34);
    await pulsar(resma);

    const v = ventana();
    expect(v).toBeTruthy();
    expect(v.getAttribute('aria-label')).toBe('Caja RESMA CARTA en A-0-1');
    expect(v.style.left).toBe(`${300 + 60 + 14}px`);
    expect(v.textContent).toContain('unidades · SKU-7');
    expect(v.textContent).toContain('Producto · caja mediana · unidad base: unidad');
    expect(v.textContent).toContain('Sistema: 40 unidades');
    expect(v.textContent).toContain('−2 unidades');
    expect(v.textContent).toContain('Contada hace 2 días');
    expect(v.textContent).toContain('★ Ubicación principal');
    expect(v.textContent).toContain('También en:HUECO · A-0-3+1 en otro almacén');
    expect(document.activeElement).toBe(boton('Ver ficha completa', v));
    expect(contenedor.querySelector('aside[aria-label="Detalle"]').textContent).toContain('Caja seleccionada');
  });

  it('a la izquierda cuando la caja está cerca del borde derecho', async () => {
    await montar();
    const resma = cajas('RESMA CARTA')[0];
    resma.getBoundingClientRect = rect(1250, 400, 60, 34);
    await pulsar(resma);
    expect(ventana().style.left).toBe(`${1250 - 340 - 14}px`);
  });

  it('«Ver ficha completa» abre la ficha y cierra la ventana', async () => {
    await montar();
    await pulsar(cajas('RESMA CARTA')[0]);
    await pulsar(boton('Ver ficha completa', ventana()));
    expect(ventana()).toBeNull();
    expect(db.rpcs.some((r) => r.nombre === 'gemelo_producto' && r.args.p_producto_id === 7)).toBe(true);
  });

  it('el gerente no ve «Mover»', async () => {
    await montar({ rol: 'gerente' });
    await pulsar(cajas('RESMA CARTA')[0]);
    expect(boton('Mover', ventana())).toBeUndefined();
  });
});

describe('ventana de ranura', () => {
  it('muestra una fila por caja y al elegir una fila selecciona la caja y se cierra', async () => {
    await montar();
    const celda = hueco('A-0-1').closest('.gemelo-ranura');
    celda.getBoundingClientRect = rect(100, 300, 120, 110);
    await pulsar(hueco('A-0-1'));

    const v = ventana();
    expect(v.getAttribute('aria-label')).toBe('Resumen de la ranura A-0-1');
    expect(v.style.left).toBe(`${100 + 120 + 14}px`);
    expect(v.textContent).toContain('HUECO · Mueble A · Piso · Ranura 1');
    expect(v.textContent).toContain('43 unidades en total · 2 productos');
    const filas = [...v.querySelectorAll('button')].filter((b) => b.textContent.includes('SKU-'));
    expect(filas).toHaveLength(2);
    expect(filas[0].textContent).toContain('Sistema 40 · desfase −2');
    expect(filas[1].textContent).toContain('Cuadra con el sistema');
    expect(filas[1].textContent).toContain('Nunca contada');

    await pulsar(filas[1]);
    expect(ventana()).toBeNull();
    expect(cajas('CUADERNO')[0].getAttribute('aria-pressed')).toBe('true');
  });

  it('vacía ofrece «+ Agregar caja aquí» que abre Por ubicar para esa ranura', async () => {
    await montar();
    await pulsar(hueco('A-0-4'));
    expect(ventana().textContent).toContain('Vacía');
    await pulsar(boton('+ Agregar caja aquí', ventana()));
    expect(ventana()).toBeNull();
    expect(db.rpcs.some((r) => r.nombre === 'gemelo_por_ubicar')).toBe(true);
  });

  it('bloqueada muestra el motivo y no deja agregar', async () => {
    await montar();
    await pulsar(hueco('A-0-2'));
    expect(ventana().textContent).toContain('Bloqueada · Rota');
    expect(boton('+ Agregar caja aquí', ventana())).toBeUndefined();
  });
});

describe('cierre y movimiento', () => {
  it('se cierra con Esc, con el fondo y con ✕, y el foco vuelve a lo tocado', async () => {
    await montar();
    const resma = cajas('RESMA CARTA')[0];
    await pulsar(resma);
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(ventana()).toBeNull();
    expect(document.activeElement).toBe(resma);

    await pulsar(resma);
    await pulsar(boton('Cerrar ventana emergente'));
    expect(ventana()).toBeNull();

    await pulsar(hueco('A-0-1'));
    await pulsar(boton('Cerrar ventana', ventana()));
    expect(ventana()).toBeNull();
    expect(document.activeElement).toBe(hueco('A-0-1'));
  });

  it('se cierra al limpiar la selección desde el panel', async () => {
    await montar();
    await pulsar(cajas('RESMA CARTA')[0]);
    await pulsar(boton('Cerrar detalle', contenedor));
    expect(ventana()).toBeNull();
  });

  it('«Mover» cierra la ventana y mientras se mueve el toque suelta la caja sin abrir otra', async () => {
    await montar();
    await pulsar(cajas('RESMA CARTA')[0]);
    await pulsar(boton('Mover', ventana()));
    expect(ventana()).toBeNull();
    await pulsar(hueco('A-0-4'));
    expect(ventana()).toBeNull();
    await pulsar(boton('Mover', document.querySelector('dialog')));
    expect(db.rpcs.find((r) => r.nombre === 'gemelo_mover')?.args).toMatchObject({ p_producto_id: 7, p_origen: 100, p_destino: 103 });
  });

  it('con movimiento reducido no hay animación', async () => {
    const original = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => (q.includes('reduced-motion')
      ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : original(q)));
    await montar();
    await pulsar(cajas('RESMA CARTA')[0]);
    expect(ventana().classList.contains('gemelo-zoom')).toBe(false);
  });

  it('sin movimiento reducido entra con zoom', async () => {
    await montar();
    await pulsar(cajas('RESMA CARTA')[0]);
    expect(ventana().classList.contains('gemelo-zoom')).toBe(true);
  });

  it('en tablet la ventana flota sobre el mueble con el panel lateral abierto', async () => {
    await montar({ ancho: 1024 });
    await pulsar(cajas('RESMA CARTA')[0]);
    expect(ventana()).toBeTruthy();
    expect(document.querySelector('.gemelo-cajon')).toBeTruthy();
  });
});
