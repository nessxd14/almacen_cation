// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GemeloDigitalApp from './GemeloDigitalApp';
import { useModoGemelo } from './gemelo/useModoGemelo';
import { MENSAJE_CAMBIO, nivelAntiguedad, textoAntiguedad } from './lib/gemelo';

const db = vi.hoisted(() => ({ rpcs: [], rol: 'admin', errores: {}, codigo: null, porUbicar: 0, lineasRepetidas: false }));
const haceDias = (n) => new Date(Date.now() - n * 86400000).toISOString();

const caja = (id, nombre, cantidad, extra = {}) => ({
  producto_id: id, nombre, sku_interno: `SKU-${id}`, tipo: 'producto', unidad_base: 'unidad', tamano_caja: null,
  cantidad_base: cantidad, asignada: true, conteo_pendiente: null, ultimo_conteo: null, ultimo_conteo_en: null,
  es_principal: false, lugares: 1, ...extra,
});
const zonas = {
  1: { id: 1, codigo: 'HUECO', estado: 'activo', muebles: [{ id: 10, letra: 'A', nombre: null, niveles: [{ nivel: 0, ranuras: [
    { ranura: 1, ubicacion_id: 100, bloqueo_motivo: null, cajas: [
      caja(7, 'RESMA CARTA', 40, { ultimo_conteo_en: haceDias(2), es_principal: true, lugares: 2 }),
      caja(8, 'CUADERNO', 3, { es_principal: true, lugares: 1 }),
    ] },
    { ranura: 2, ubicacion_id: 101, bloqueo_motivo: 'Rota', cajas: [] },
    { ranura: 3, ubicacion_id: 102, bloqueo_motivo: null, cajas: [] },
  ] }] }] },
  2: { id: 2, codigo: 'GARAJE', estado: 'activo', muebles: [{ id: 20, letra: 'A', nombre: null, niveles: [{ nivel: 0, ranuras: [
    { ranura: 1, ubicacion_id: 200, bloqueo_motivo: null, cajas: [caja(9, 'TIZA BLANCA', 5, { ultimo_conteo_en: haceDias(12) })] },
  ] }] }] },
};
const pedido = {
  tipo: 'pedido', id: 5, numero: 'PED-1043', cliente: 'Colegio Sur',
  lineas: [
    { n: 1, producto_id: 7, nombre: 'RESMA CARTA', unidad_base: 'unidad', cantidad_pendiente_base: 10, ubicacion_id: 100, zona_id: 1, zona: 'HUECO', mueble_id: 10, codigo: 'A-0-1', otras_ubicaciones: 1 },
    { n: 2, producto_id: 9, nombre: 'TIZA BLANCA', unidad_base: 'unidad', cantidad_pendiente_base: 2, ubicacion_id: 200, zona_id: 2, zona: 'GARAJE', mueble_id: 20, codigo: 'A-0-1', otras_ubicaciones: 0 },
    { n: 3, producto_id: 11, nombre: 'GOMA', unidad_base: 'unidad', cantidad_pendiente_base: 1, ubicacion_id: null, zona_id: null, zona: null, mueble_id: null, codigo: null, otras_ubicaciones: 0 },
  ],
};

function responder(nombre, args) {
  switch (nombre) {
    case 'gemelo_almacenes': return { sucursal_id: 1, por_ubicar: { ubicacion_id: 58, cajas: db.porUbicar },
      almacenes: Object.values(zonas).map((z) => ({ id: z.id, codigo: z.codigo, estado: 'activo', muebles: 1, ranuras: 3, ocupadas: 1, cajas: 2, pendientes: 0 })) };
    case 'gemelo_zona': return zonas[args.p_zona_id];
    case 'gemelo_avance': return { porcentaje: 25, cajas_por_ubicar: db.porUbicar };
    case 'gemelo_contar_hoy': return { atrasadas: 4, cajas: [
      { producto_id: 8, nombre: 'CUADERNO', ubicacion_id: 100, zona_id: 1, mueble_id: 10, codigo: 'A-0-1', ultimo_conteo_en: null },
      { producto_id: 9, nombre: 'TIZA BLANCA', ubicacion_id: 200, zona_id: 2, mueble_id: 20, codigo: 'A-0-1', ultimo_conteo_en: haceDias(40) },
    ] };
    case 'gemelo_historial_ranura': return [{ en: haceDias(1), usuario: 'Beto', texto: 'Colocó RESMA CARTA desde Por ubicar' }];
    case 'gemelo_pedidos_abiertos': return [{ tipo: 'pedido', id: 5, numero: 'PED-1043', cliente: 'Colegio Sur', lineas: 3, creado_en: haceDias(1) }];
    case 'gemelo_ubicar_pedido': return db.lineasRepetidas ? {
      ...pedido, lineas: [...pedido.lineas, { ...pedido.lineas[0], n: 4 }],
    } : pedido;
    case 'gemelo_por_ubicar': return db.porUbicar ? [{ producto_id: 12, nombre: 'LAPIZ', sku_interno: 'SKU-12', unidad_base: 'unidad', cantidad_base: 6 }] : [];
    case 'gemelo_origenes': return [];
    case 'gemelo_producto': return { producto_id: args.p_producto_id, nombre: 'LAPIZ', unidad_base: 'unidad', por_ubicar_base: db.porUbicar ? 6 : 0, lugares: [] };
    case 'gemelo_ranura_ver': return { ubicacion_id: args.p_ubicacion_id, zona_id: 1, zona: 'HUECO', mueble_id: 10, codigo: args.p_ubicacion_id === 100 ? 'A-0-1' : 'A-0-3' };
    case 'resolver_identificador': return args.p_codigo === '777' ? [{ producto_id: 12 }] : [];
    default: return null;
  }
}

vi.mock('./supabaseClient', () => ({
  supabase: {
    rpc: (nombre, args) => {
      db.rpcs.push({ nombre, args });
      const error = db.errores[nombre];
      return Promise.resolve(error ? { data: null, error: { message: error } } : { data: responder(nombre, args), error: null });
    },
  },
}));
vi.mock('./lib/useAuth', () => ({ useUsuarioActual: () => ({ id: 'u1', nombre: 'Ana', rol: db.rol }) }));
vi.mock('./EscanerCodigo', () => ({
  default: ({ onDetect }) => <button type="button" onClick={() => onDetect(db.codigo)}>SIMULAR ESCANEO</button>,
}));

let contenedor, root;
const esperar = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
async function montar({ rol = 'admin', ancho = 1400 } = {}) {
  db.rol = rol;
  window.happyDOM.setViewport({ width: ancho, height: 900 });
  await act(async () => { root.render(<GemeloDigitalApp />); });
  await esperar();
}
const boton = (texto, base = document.body) => [...base.querySelectorAll('button,[role="button"]')]
  .find((b) => b.getAttribute('aria-label') === texto || b.textContent.trim() === texto);
const botonCon = (texto, base = document.body) => [...base.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
async function pulsar(elemento) {
  const destino = typeof elemento === 'string' ? boton(elemento) : elemento;
  expect(destino, `no se encontró ${elemento}`).toBeTruthy();
  await act(async () => { destino.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await esperar();
}
const llamadas = (nombre) => db.rpcs.filter((r) => r.nombre === nombre);
const cajaDe = (nombre) => [...contenedor.querySelectorAll('.gemelo-caja')].find((b) => b.getAttribute('aria-label').startsWith(nombre));
const texto = () => document.body.textContent;
const detalle = () => contenedor.querySelector('aside[aria-label="Detalle"]');
async function escanear(codigo) {
  db.codigo = codigo;
  await pulsar('SIMULAR ESCANEO');
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(db, { rpcs: [], errores: {}, codigo: null, porUbicar: 1, lineasRepetidas: false });
  window.history.replaceState(null, '', '/');
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

describe('antigüedad del conteo', () => {
  it('verde hasta 7 días, ámbar hasta 30, rojo después o nunca', () => {
    const ahora = new Date(2026, 11, 31, 12);
    const dia = (n) => new Date(2026, 11, 31 - n, 23, 0).toISOString();
    expect([0, 7, 8, 30, 31].map((n) => nivelAntiguedad(dia(n), ahora))).toEqual(['reciente', 'reciente', 'media', 'media', 'vieja']);
    expect(nivelAntiguedad(null, ahora)).toBe('vieja');
    expect([null, dia(0), dia(1), dia(5)].map((f) => textoAntiguedad(f, ahora)))
      .toEqual(['Nunca contada', 'Contada hoy', 'Contada hace 1 día', 'Contada hace 5 días']);
  });

  it('pinta las cajas, muestra la leyenda y es excluyente con «Desfases»', async () => {
    await montar();
    await pulsar('Antigüedad del conteo');
    expect(texto()).toContain('1 caja atrasada en HUECO');
    const leyenda = contenedor.querySelector('.gd-leyenda');
    expect(leyenda.getAttribute('aria-label')).toBe('Antigüedad del último conteo');
    expect(leyenda.textContent).toContain('Más de 30 días o nunca');
    await pulsar('Planta');
    expect(contenedor.querySelector('[data-id="A"] [data-antiguedad="vieja"]')).toBeTruthy();
    await pulsar('Lista de muebles');
    expect(contenedor.querySelector('.gemelo-celda.is-edad-vieja')).toBeTruthy();
    await pulsar('Abrir mueble A');
    expect(cajaDe('RESMA CARTA').classList.contains('is-edad-reciente')).toBe(true);
    expect(cajaDe('CUADERNO').classList.contains('is-edad-vieja')).toBe(true);
    await pulsar(botonCon('Desfases ('));
    expect(leyenda.getAttribute('aria-label')).toBe('Leyenda de ocupación');
    expect(leyenda.textContent).not.toContain('Más de 30 días o nunca');
    expect(cajaDe('CUADERNO').classList.contains('is-edad-vieja')).toBe(false);
    await pulsar('Ocupación');
    expect(boton('Ocupación').getAttribute('aria-pressed')).toBe('true');
  });

  it('«Para contar hoy» respeta el orden recibido y salta a la caja', async () => {
    await montar();
    const lista = contenedor.querySelector('section[aria-label="Para contar hoy"]');
    expect([...lista.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      'A-0-1CUADERNONunca contada', 'A-0-1TIZA BLANCAContada hace 40 días',
    ]);
    expect(lista.textContent).toContain('4 atrasadas');
    await pulsar(botonCon('TIZA BLANCA', lista));
    expect(cajaDe('TIZA BLANCA').classList.contains('is-seleccionada')).toBe(true);
    expect(texto()).toContain('Historial de la ranura');
    expect(llamadas('gemelo_historial_ranura').at(-1).args).toEqual({ p_ubicacion_id: 200, p_limit: 5 });
  });
});

describe('sesión de conteo del resumen', () => {
  it('sigue el orden de la lista del servidor después de confirmar el primer saldo', async () => {
    await montar({ rol: 'almacenero' });
    await pulsar('Iniciar conteo (2)');
    expect(texto()).toContain('Conteo 1 de 2');
    await pulsar('Conteo correcto');
    expect(llamadas('gemelo_conteo_registrar')[0].args).toMatchObject({ p_producto_id: 8, p_ubicacion_id: 100 });
    expect(texto()).toContain('Conteo 2 de 2');
    expect(detalle().textContent).toContain('TIZA BLANCA');
    await pulsar('Conteo correcto');
    expect(llamadas('gemelo_conteo_registrar')[1].args).toMatchObject({ p_producto_id: 9, p_ubicacion_id: 200 });
    expect(texto()).not.toContain('Terminar sesión de conteo');
  });
});

describe('ubicación principal y ranura bloqueada', () => {
  it('la estrella solo sale con más de una ubicación; marcar llama con la caja y la ranura', async () => {
    await montar();
    await pulsar('Abrir mueble A');
    expect(cajaDe('RESMA CARTA').querySelector('.gemelo-estrella')).toBeTruthy();
    expect(cajaDe('CUADERNO').querySelector('.gemelo-estrella')).toBeNull();
    await pulsar(cajaDe('RESMA CARTA'));
    expect(texto()).toContain('★ Ubicación principal · se repone primero');

    await pulsar(botonCon('GARAJE'));
    await pulsar('Abrir mueble A');
    await pulsar(cajaDe('TIZA BLANCA'));
    await pulsar('★ Marcar como ubicación principal');
    expect(llamadas('gemelo_marcar_principal')[0].args).toEqual({ p_producto_id: 9, p_ubicacion_id: 200 });
  });

  it('no deja soltar ni agregar en una ranura bloqueada', async () => {
    await montar();
    await pulsar('Abrir mueble A');
    expect(texto()).toContain('Bloqueada · Rota');
    await pulsar(cajaDe('RESMA CARTA'));
    await pulsar('Mover de ranura');
    await pulsar('Ranura A-0-2');
    expect(texto()).toContain('Ranura bloqueada: Rota');
    expect(llamadas('gemelo_mover')).toHaveLength(0);
    await pulsar('Cancelar');
    await pulsar('Ranura A-0-2');
    expect(texto()).toContain('Bloqueada · Rota. No se puede colocar ni soltar cajas aquí.');
    expect(boton('+ Agregar caja a esta ranura')).toBeUndefined();
    await pulsar('Desbloquear ranura');
    expect(llamadas('gemelo_ranura_desbloquear')[0].args).toEqual({ p_ubicacion_id: 101 });
  });

  it('abre la ranura bloqueada directamente desde el resumen de zona', async () => {
    await montar({ rol: 'almacenero' });
    await pulsar(detalle().querySelector('.gd-bloqueos > button'));
    const lista = detalle().querySelector('ul[aria-label="Ranuras bloqueadas"]');
    const aviso = lista.querySelector('button');
    expect(aviso.textContent).toContain('A-0-2');
    expect(aviso.textContent).toContain('Rota');
    await pulsar(aviso);
    expect(detalle().textContent).toContain('Bloqueada · Rota');
    expect(contenedor.querySelector('[data-ranura-gemelo="101"]').classList.contains('is-seleccionada')).toBe(true);
    expect(boton('Desbloquear ranura')).toBeUndefined();
  });

  it('bloquear es solo del admin y el gerente no opera', async () => {
    await montar({ rol: 'almacenero' });
    await pulsar('Abrir mueble A');
    await pulsar('Ranura A-0-3');
    expect(boton('En limpieza')).toBeUndefined();
    expect(boton('+ Agregar caja a esta ranura')).toBeTruthy();

    await act(async () => { root.unmount(); });
    root = createRoot(contenedor);
    await montar({ rol: 'gerente' });
    await pulsar('Abrir mueble A');
    await pulsar(cajaDe('RESMA CARTA'));
    expect(boton('Conteo correcto')).toBeUndefined();
    expect(boton('★ Marcar como ubicación principal')).toBeUndefined();
  });

  it('el admin bloquea con un motivo', async () => {
    await montar();
    await pulsar('Abrir mueble A');
    await pulsar('Ranura A-0-3');
    await pulsar('Reservada');
    expect(llamadas('gemelo_ranura_bloquear')[0].args).toEqual({ p_ubicacion_id: 102, p_motivo: 'Reservada' });
  });
});

describe('Por ubicar', () => {
  it('«Colocar» permite confirmar una parte del saldo en la ranura elegida', async () => {
    await montar({ rol: 'almacenero' });
    expect(texto()).toContain('Reordenamiento · 25% ubicado');
    await pulsar(botonCon('Por ubicar: 1 caja'));
    await pulsar(boton('Colocar', document.querySelector('dialog')));
    expect(document.querySelector('dialog')).toBeNull();
    expect(texto()).toContain('Moviendo LAPIZ desde Por ubicar — toca la ranura destino');
    await pulsar('Abrir mueble A');
    await pulsar('Ranura A-0-3');
    const dialogo = () => document.querySelector('dialog[aria-label="Confirmar destino"]');
    expect(dialogo().textContent).toContain('desde Por ubicar a HUECO · A-0-3');
    await pulsar(boton('Elegir otro destino', dialogo()));
    expect(llamadas('gemelo_colocar')).toHaveLength(0);
    await pulsar('Ranura A-0-3');
    const input = dialogo().querySelector('input[type="number"]');
    const fijarValor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { fijarValor.call(input, '2.5'); input.dispatchEvent(new Event('input', { bubbles: true })); });
    await pulsar(boton('Colocar', dialogo()));
    expect(llamadas('gemelo_colocar')[0].args).toEqual({ p_producto_id: 12, p_ubicacion_destino: 102, p_cantidad_base: 2.5 });
  });

  it('desde una ranura permite revisar la caja y confirmar todo el saldo', async () => {
    await montar();
    await pulsar('Abrir mueble A');
    await pulsar('Ranura A-0-3');
    await pulsar('+ Agregar caja a esta ranura');
    expect(document.querySelector('dialog').textContent).toContain('Elegir caja para HUECO · A-0-3');
    const dialogo = document.querySelector('dialog');
    await pulsar(botonCon('LAPIZ', dialogo));
    expect(llamadas('gemelo_colocar')).toHaveLength(0);
    expect(dialogo.querySelector('input[type="number"]').value).toBe('6');
    db.errores.gemelo_colocar = 'Cambió el saldo en Por ubicar.';
    await pulsar('Colocar en HUECO · A-0-3');
    expect(dialogo.querySelector('[role="alert"]').textContent).toBe('Cambió el saldo en Por ubicar.');
    expect(dialogo.querySelector('input[type="number"]').value).toBe('6');
    delete db.errores.gemelo_colocar;
    await pulsar('Colocar en HUECO · A-0-3');
    expect(llamadas('gemelo_colocar')).toHaveLength(2);
    expect(llamadas('gemelo_colocar')[1].args).toEqual({ p_producto_id: 12, p_ubicacion_destino: 102, p_cantidad_base: 6 });
  });

  it('desde Por ubicar permite asignar la ranura sin trasladar saldo', async () => {
    await montar({ rol: 'almacenero' });
    await pulsar(botonCon('Por ubicar: 1 caja'));
    await pulsar(boton('Colocar', document.querySelector('dialog')));
    await pulsar('Abrir mueble A');
    await pulsar('Ranura A-0-3');
    await pulsar(document.querySelector('dialog input[type="checkbox"]'));
    await pulsar('Asignar destino');
    expect(llamadas('gemelo_colocar')[0].args).toEqual({ p_producto_id: 12, p_ubicacion_destino: 102, p_cantidad_base: 0 });
  });

  it('avisa cuando no queda nada', async () => {
    db.porUbicar = 0;
    await montar();
    await pulsar(botonCon('Por ubicar: 0 cajas'));
    expect(document.querySelector('dialog').textContent).toContain('Todo está ubicado. No quedan cajas en Por ubicar.');
  });
});

it('la actividad de la sesión solo muestra operaciones exitosas y ordena primero la última', async () => {
  await montar();
  const actividad = () => document.querySelector('dialog[aria-label="Actividad de la sesión"]');
  await pulsar('Actividad de la sesión');
  expect(actividad().textContent).toContain('Aún no hay operaciones confirmadas');
  await pulsar('Cerrar actividad');

  await pulsar('Abrir mueble A');
  await pulsar('Ranura A-0-3');
  db.errores.gemelo_ranura_bloquear = 'Cambió la ranura.';
  await pulsar('En limpieza');
  await pulsar('Actividad de la sesión');
  expect(actividad().querySelector('ol')).toBeNull();
  await pulsar('Cerrar actividad');

  delete db.errores.gemelo_ranura_bloquear;
  await pulsar('Reservada');
  await pulsar('Ranura A-0-2');
  await pulsar('Desbloquear ranura');
  await pulsar('Actividad de la sesión');
  const entradas = [...actividad().querySelectorAll('li')].map(li => li.firstElementChild.textContent);
  expect(entradas).toEqual(['Ranura A-0-2 desbloqueada', 'Ranura A-0-3 bloqueada · Reservada']);
});

describe('ubicar pedido', () => {
  it('agrupa el recorrido por almacén, mantiene los números y abre la ranura elegida', async () => {
    await montar();
    await pulsar('Ubicar pedido');
    await pulsar(botonCon('Pedido PED-1043', document.querySelector('dialog')));
    await pulsar('Recorrido sugerido');
    const recorrido = document.querySelector('dialog');
    expect(recorrido.textContent).toContain('Línea 3 · GOMA · Sin ubicación');
    const destinos = [...recorrido.querySelectorAll('ol button')];
    expect(destinos.map(b => b.querySelector('b').textContent)).toEqual(['1', '2']);
    await pulsar(destinos[1]);
    expect(document.querySelector('dialog')).toBeNull();
    expect(cajaDe('TIZA BLANCA').querySelector('.gemelo-linea').textContent).toBe('2');
  });

  it('muestra el banner, numera las cajas, cuenta por almacén y marca lo que no tiene ubicación', async () => {
    await montar();
    await pulsar('Ubicar pedido');
    await pulsar(botonCon('Pedido PED-1043', document.querySelector('dialog')));
    expect(texto()).toContain('Ubicando Pedido PED-1043 · Colegio Sur — 3 productos · 2 ranuras en 2 almacenes. Las cajas numeradas son las del pedido.');
    expect([...contenedor.querySelectorAll('nav[aria-label="Almacenes"] [title$="del pedido"]')].map((e) => e.textContent)).toEqual(['1', '1']);
    expect(texto()).toContain('Sin ubicación');
    expect(texto()).toContain('+1 más');
    await pulsar('Lista de muebles');
    expect(contenedor.querySelector('.gemelo-celda.is-pedido')).toBeTruthy();
    await pulsar('Abrir mueble A');
    expect(cajaDe('RESMA CARTA').querySelector('.gemelo-linea').textContent).toBe('1');
    expect(cajaDe('CUADERNO').classList.contains('is-atenuada')).toBe(true);
    await pulsar(botonCon('GARAJE · A-0-1', detalle()));
    expect(cajaDe('TIZA BLANCA').querySelector('.gemelo-linea').textContent).toBe('2');
    await pulsar('Cerrar pedido');
    expect(texto()).not.toContain('Ubicando Pedido');
  });

  it('se abre desde «Ver en el gemelo» y al cerrarlo limpia la dirección', async () => {
    window.history.replaceState(null, '', '/?tab=gemelo&ver=pedido-5');
    await montar();
    expect(llamadas('gemelo_ubicar_pedido')[0].args).toEqual({ p_tipo: 'pedido', p_id: 5 });
    await pulsar('Cerrar pedido');
    expect(window.location.search).toBe('?tab=gemelo');
  });

  it('mantiene visible el mueble del pedido y conserva las líneas que comparten caja', async () => {
    db.lineasRepetidas = true;
    await montar();
    await pulsar(botonCon('Desfases ('));
    await pulsar('Ubicar pedido');
    await pulsar(botonCon('Pedido PED-1043', document.querySelector('dialog')));
    expect(boton('Ocupación').getAttribute('aria-pressed')).toBe('true');
    await pulsar(botonCon('Desfases ('));
    const figura = boton('Abrir mueble A');
    expect(figura.getAttribute('opacity')).toBe('1');
    await pulsar(figura);
    const caja = cajaDe('RESMA CARTA');
    expect(caja.querySelector('.gemelo-linea').textContent).toBe('1, 4');
    expect(caja.getAttribute('aria-label')).toContain('líneas 1, 4 del pedido');
    await pulsar('Cerrar pedido');
    expect(cajaDe('RESMA CARTA').querySelector('.gemelo-linea')).toBeNull();
  });
});

describe('cambios simultáneos', () => {
  it('con GEMELO_CAMBIO avisa y vuelve a leer la zona', async () => {
    await montar();
    await pulsar('Abrir mueble A');
    await pulsar(cajaDe('RESMA CARTA'));
    db.errores.gemelo_conteo_registrar = 'GEMELO_CAMBIO: Esta caja cambió recién (otra persona la movió o contó).';
    const antes = llamadas('gemelo_zona').length;
    await pulsar('Conteo correcto');
    expect(texto()).toContain(MENSAJE_CAMBIO);
    expect(llamadas('gemelo_zona').length).toBeGreaterThan(antes);
    expect(texto()).toContain('Caja seleccionada');
  });
});

describe('etiquetas de ranura', () => {
  it('imprime el mueble o una sola ranura con el QR GEMELO:U:{id}', async () => {
    await montar();
    await pulsar('Abrir mueble A');
    await pulsar('Etiquetas QR');
    const hoja = () => document.querySelector('[aria-label="Etiquetas de ranura"]');
    expect(hoja().textContent).toContain('Etiquetas de ranura · HUECO · Mueble A');
    expect(hoja().textContent).toContain('Hoja 1 de 1');
    expect([...hoja().querySelectorAll('[data-valor]')].map((q) => q.dataset.valor)).toEqual(['GEMELO:U:100', 'GEMELO:U:101', 'GEMELO:U:102']);
    await pulsar('Una ranura');
    expect(hoja().querySelectorAll('.ge-etiqueta')).toHaveLength(1);
    await pulsar('Cerrar etiquetas');
    expect(hoja()).toBeNull();
  });
});

describe('modos de pantalla', () => {
  it('useModoGemelo según el ancho', async () => {
    let modo;
    const Sonda = () => { modo = useModoGemelo(); return null; };
    for (const [ancho, esperado] of [[1400, 'escritorio'], [1024, 'tablet'], [820, 'tablet'], [390, 'celular']]) {
      window.happyDOM.setViewport({ width: ancho, height: 900 });
      await act(async () => { root.render(<Sonda key={ancho} />); });
      expect(modo, `${ancho} px`).toBe(esperado);
    }
  });

  it('tablet: el panel se abre al elegir, se cierra y el botón flotante cambia según el contexto', async () => {
    await montar({ ancho: 1024 });
    expect(detalle()).toBeNull();
    await pulsar('Resumen de HUECO');
    expect(detalle().textContent).toContain('Panel');
    await pulsar('Cerrar panel');
    await pulsar(boton('Abrir mueble A'));
    expect(boton('Resumen del mueble')).toBeTruthy();
    await pulsar(cajaDe('RESMA CARTA'));
    expect(detalle().textContent).toContain('Caja seleccionada');
    await pulsar('Cerrar panel');
    expect(detalle()).toBeNull();
    await pulsar(cajaDe('RESMA CARTA'));
    expect(detalle()).toBeTruthy();
    await pulsar('Ubicar pedido');
    await pulsar(botonCon('Pedido PED-1043', document.querySelector('dialog')));
    await pulsar('Cerrar panel');
    expect(boton('Ver Pedido PED-1043')).toBeTruthy();
  });

  it('«Modo celular» se abre a propósito y se puede volver', async () => {
    await montar();
    await pulsar('Modo celular');
    expect(texto()).toContain('Apunta al QR de la ranura');
    await pulsar('Volver al gemelo de escritorio');
    expect(texto()).toContain('Gemelo digital · Almacén');
  });
});

describe('celular', () => {
  it('el QR de ranura la abre; un código de producto muestra la pista', async () => {
    await montar({ rol: 'almacenero', ancho: 390 });
    await pulsar('Modo celular');
    expect(texto()).toContain('Por ubicar · 1 caja');
    await escanear('https://app/productos/12/ficha?sucursal=1');
    expect(texto()).toContain('Ese código es de un producto. Escanea la etiqueta de la ranura.');
    await esperar(1600);
    await escanear('GEMELO:U:100');
    expect(texto()).toContain('HUECO · Nivel 0 · Ranura 1');
    expect(texto()).toContain('RESMA CARTA');
    expect(boton('+ Colocar caja aquí')).toBeTruthy();
  });

  it('revisa una cantidad decimal en la caja elegida antes de ajustar y devuelve el foco', async () => {
    await montar({ rol: 'almacenero', ancho: 390 });
    await pulsar('Modo celular');
    await escanear('GEMELO:U:100');
    const tarjeta = () => [...contenedor.querySelectorAll('main article')].find(a => a.textContent.includes('SKU-8'));
    await pulsar(boton('Contar', tarjeta()));
    expect(boton('Conteo correcto')).toBeTruthy();
    const input = contenedor.querySelector('input[aria-label="Cantidad contada"]');
    const valor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { valor.call(input, '3.125'); input.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(boton('Conteo correcto')).toBeUndefined();
    await pulsar('Ajustar al conteo');
    const revision = () => document.querySelector('dialog[aria-label="Revisar diferencia"][open]');
    expect(revision().textContent).toContain('CUADERNO · A-0-1');
    expect(llamadas('gemelo_conteo_registrar')).toHaveLength(0);
    await pulsar(boton('Cancelar', revision()));
    expect(input.value).toBe('3.125');
    expect(llamadas('gemelo_conteo_registrar')).toHaveLength(0);
    await pulsar('Ajustar al conteo');
    await pulsar(boton('Confirmar ajuste', revision()));
    expect(llamadas('gemelo_conteo_registrar')[0].args).toEqual({ p_producto_id: 8, p_ubicacion_id: 100, p_contado_base: 3.125, p_sistema_visto: 3 });
    expect(document.activeElement).toBe(boton('Contar', tarjeta()));
    expect(texto()).toContain('+ Colocar caja aquí');
  });

  it('colocar con «Solo asignar» no mueve stock; sin stock en Por ubicar queda forzado', async () => {
    await montar({ rol: 'almacenero', ancho: 390 });
    await pulsar('Modo celular');
    await escanear('GEMELO:U:102');
    await pulsar('+ Colocar caja aquí');
    await escanear('777');
    expect(texto()).toContain('En Por ubicar: 6 unidades');
    await pulsar(contenedor.querySelector('input[type="checkbox"]'));
    await pulsar('Colocar en HUECO · A-0-3');
    expect(llamadas('gemelo_colocar')[0].args).toEqual({ p_producto_id: 12, p_ubicacion_destino: 102, p_cantidad_base: 0 });

    db.porUbicar = 0;
    await pulsar('+ Colocar caja aquí');
    await escanear('777');
    expect(texto()).toContain('Este producto no está en Por ubicar. Solo se asignará la ubicación.');
    expect(contenedor.querySelector('input[type="checkbox"]').disabled).toBe(true);
    expect(contenedor.querySelector('input[type="checkbox"]').checked).toBe(true);
  });

  it('mover: escanea el destino y confirma', async () => {
    await montar({ rol: 'almacenero', ancho: 390 });
    await pulsar('Modo celular');
    await escanear('GEMELO:U:100');
    await pulsar('Mover');
    await escanear('GEMELO:U:102');
    expect(texto()).toContain('¿Mover RESMA CARTA (40 unidades) a HUECO · A-0-3?');
    await pulsar('Mover');
    expect(llamadas('gemelo_mover')[0].args).toEqual({ p_producto_id: 7, p_origen: 100, p_destino: 102, p_saldo_esperado: 40 });
  });

  it('el gerente solo lee', async () => {
    await montar({ rol: 'gerente', ancho: 390 });
    await pulsar('Modo celular');
    await escanear('GEMELO:U:100');
    expect(boton('Contar')).toBeUndefined();
    expect(boton('Mover')).toBeUndefined();
    expect(boton('+ Colocar caja aquí')).toBeUndefined();
  });
});
