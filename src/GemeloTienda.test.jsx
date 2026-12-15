// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GemeloDigitalApp from './GemeloDigitalApp';

const db = vi.hoisted(() => ({ rpcs: [], rol: 'admin', huecoResma: true, conteosSugeridos: false, planoDisponible: false, puedeContarExhibicion: null, ranuraCompartida: false, muebleSinPlano: false }));

const producto = (id, nombre, extra = {}) => ({
  id, nombre, sku: `SKU-${id}`, tipo: 'producto', unidad_base: 'unidad', imagen_miniatura_url: null,
  stock_tienda: 10, minimo: null, stock_almacen: 0, ultimo_conteo_en: null, en_camino: null, hueco: null, ...extra,
});
const resma = (extra) => producto(1, 'RESMA CARTA', {
  stock_tienda: 34, minimo: 40, stock_almacen: 65, en_camino: { numero: 'TR-0007', cantidad: 15, solicitud_id: 7 }, ...extra,
});
const colores = producto(3, 'COLORES 12', { unidad_base: 'paquete', stock_tienda: 12, minimo: 4, ultimo_conteo_en: new Date().toISOString() });
const libro = producto(4, 'LIBRO LECTURA', { tipo: 'libro', stock_tienda: 0, minimo: 2, stock_almacen: 8 });
const ranura = (id, n, codigo, productos, extra = {}) => ({ id, ranura: n, codigo, bloqueo_motivo: null, bloqueo_por: null, bloqueo_en: null, productos, ...extra });

function gemelo() {
  const hueco = db.huecoResma ? { por: 'Vico', en: '2026-12-09T10:00:00Z' } : null;
  const adicionales = db.ranuraCompartida ? Array.from({ length: 6 }, (_, i) => producto(23 + i, 'PAPEL ' + i, {
    imagen_miniatura_url: '/test/miniatura.png',
    imagen_url: '/test/foto.png',
  })) : [];
  return {
    sucursal_id: 2, almacen_sucursal_id: 1, zona_id: 90, piso_ubicacion_id: 70,
    muebles: [
      {
        id: 10, letra: 'A', nombre: 'Pared izquierda', tipo: 'pared', caras: 1,
        plano: db.muebleSinPlano ? null : { x: 2, y: 4, w: 30, h: 8 }, cara1_nota: null, cara2_nota: null,
        lados: [{ cara: 1, niveles: [{ nivel: 0, ranuras: [ranura(1, 1, 'A-0-1', [colores]), ranura(2, 2, 'A-0-2', [resma(), libro, ...adicionales])] }] }],
      },
      {
        id: 20, letra: 'C', nombre: 'Góndola central', tipo: 'gondola', caras: 2, plano: { x: 40, y: 30, w: 24, h: 16 }, cara1_nota: null, cara2_nota: null,
        lados: [
          { cara: 1, niveles: [{ nivel: 0, ranuras: [ranura(11, 1, 'C1-0-1', [])] }] },
          { cara: 2, niveles: [
            { nivel: 0, ranuras: [ranura(21, 1, 'C2-0-1', [], { bloqueo_motivo: 'Rota' })] },
            { nivel: 2, ranuras: [ranura(23, 3, 'C2-2-3', [resma({ hueco })])] },
          ] },
        ],
      },
    ],
    para_reponer: [
      ...(hueco ? [{ ...resma(), motivo: 'hueco', ranura_id: 23, mueble_id: 20, codigo: 'C2-2-3', por: 'Vico', en: hueco.en }] : []),
      { ...libro, motivo: 'minimo', ranura_id: 2, mueble_id: 10, codigo: 'A-0-2', por: null, en: null },
    ],
    sin_ubicacion: [{ id: 5, nombre: 'GOMA', sku: 'GOM-1', tipo: 'producto', unidad_base: 'unidad', stock_tienda: 9 }, { id: 6, nombre: 'SALDO NEGATIVO', stock_tienda: -3 }],
  };
}

function responder(nombre, args) {
  switch (nombre) {
    case 'gemelo_iso_leer': return db.planoDisponible ? { revision: 0, superficie: null, muebles: [] } : null;
    case 'gemelo_iso_guardar': return args.p_revision + 1;
    case 'tienda_conteo_hoy': return db.conteosSugeridos ? {
      pendientes: 2,
      lugares: [
        { asignacion_id: 2, nombre: 'RESMA CARTA', codigo: 'C1-0-1', motivo: 'sin_conteo' },
        { asignacion_id: 1, nombre: 'RESMA CARTA', codigo: 'A-1-1', motivo: 'antiguo' },
      ],
    } : { pendientes: 0, lugares: [] };
    case 'tienda_conteo_lugares': return db.puedeContarExhibicion != null ? [
      { asignacion_id: 31, producto_id: 1, nombre: 'RESMA CARTA', mueble_id: 10, mueble: 'A', codigo: 'A-0-2', puede_contar: db.puedeContarExhibicion, total_sistema: 34, conteo_id: 4, cantidad: 19, contado_en: '2026-12-14', actor_nombre: 'Rita' },
      { asignacion_id: 32, producto_id: 1, nombre: 'RESMA CARTA', mueble_id: 20, mueble: 'C', codigo: 'C2-2-3', puede_contar: false, total_sistema: 34 },
    ] : [
      { asignacion_id: 1, producto_id: 1, nombre: 'RESMA CARTA', mueble: 'A', codigo: 'A-1-1', puede_contar: true, conteo_id: 9, antiguo: db.conteosSugeridos },
      ...(db.conteosSugeridos ? [
        { asignacion_id: 2, producto_id: 1, nombre: 'RESMA CARTA', mueble: 'C', codigo: 'C1-0-1', puede_contar: true },
        { asignacion_id: 3, producto_id: 1, nombre: 'RESMA CARTA', mueble: 'D', codigo: 'D-0-1', puede_contar: false },
      ] : []),
    ];
    case 'tienda_conteo_mueble_revisar': return db.puedeContarExhibicion != null
      ? { estado: 'INCOMPLETO', mensaje: 'Aún falta un lugar por contar.' }
      : { estado: 'CONFIRMAR', sistema: 34, contado: 32, revision: 25 };
    case 'tienda_gemelo': return gemelo();
    case 'crear_solicitud_traslado': return 42;
    case 'tienda_conteo_registrar': return { resultado: 'AJUSTE', sistema: 34, contado: 30, kardex_id: 9 };
    case 'gemelo_almacenes': return { sucursal_id: 1, por_ubicar: { ubicacion_id: 58, cajas: 0 }, almacenes: [] };
    default: return null;
  }
}

vi.mock('./supabaseClient', () => ({
  supabase: {
    rpc: (nombre, args) => { db.rpcs.push({ nombre, args }); return Promise.resolve({ data: responder(nombre, args), error: null }); },
    from: (tabla) => ({ select: () => ({ eq: (_c, id) => ({ maybeSingle: () => Promise.resolve({ data: tabla === 'solicitud_traslado' ? { numero: `TR-00${id}` } : null }) }) }) }),
  },
}));
vi.mock('./lib/useAuth', () => ({ useUsuarioActual: () => ({ id: 'u1', nombre: 'Rita', rol: db.rol }) }));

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
const fichas = (nombre) => [...document.querySelectorAll('.gemelo-ficha')].filter((b) => b.getAttribute('aria-label').startsWith(nombre));
const rect = (left, top, width, height) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });
const panel = () => document.querySelector('aside[aria-label="Detalle"]');

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  db.rpcs = []; db.huecoResma = true; db.conteosSugeridos = false; db.planoDisponible = false; db.puedeContarExhibicion = null;
  db.ranuraCompartida = false;
  db.muebleSinPlano = false;
  window.localStorage.setItem('gemelo.sucursal', 'tienda');
  window.happyDOM.setViewport({ width: 1400, height: 900 });
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; window.localStorage.clear(); vi.restoreAllMocks(); });

describe('Gemelo de la Tienda', () => {
  it.each(['escritorio', 'tablet', 'celular'])('carga el conteo solo al elegirlo en %s y permite volver', async (modo) => {
    vi.spyOn(window, 'matchMedia').mockImplementation(q => ({
      matches: modo === 'celular' ? q === '(max-width: 767px)' : modo === 'tablet' ? q === '(max-width: 1279px)' : false,
      addEventListener() {}, removeEventListener() {},
    }));
    await montar();
    expect(document.querySelector('[aria-label="Conteo por mueble"]')).toBeNull();
    expect(llamadas('tienda_conteo_lugares')).toHaveLength(0);
    await pulsar('Conteo');
    await esperar(100);
    expect(document.querySelector('[aria-label="Conteo por mueble"]')).toBeTruthy();
    expect(llamadas('tienda_conteo_lugares')).toHaveLength(1);
    expect(boton('Registrar conteo')).toBeTruthy();
    expect(boton('Anular conteo')).toBeTruthy();
    await pulsar('Volver a Tienda');
    expect(document.querySelector('[aria-label="Conteo por mueble"]')).toBeNull();
  });

  it('abre la sugerencia elegida desde el plano, relee el lugar y actualiza el resumen al volver', async () => {
    db.conteosSugeridos = true;
    await montar('reponedor');
    const resumen = document.querySelector('section[aria-label="Para contar hoy"]');
    expect(resumen.textContent).toContain('C1-0-1 · Sin conteo');
    expect(llamadas('tienda_conteo_lugares')).toHaveLength(0);
    expect(llamadas('tienda_conteo_hoy')).toHaveLength(1);
    const detalle = [...resumen.querySelectorAll('button')].find(b => b.textContent.includes('C1-0-1'));
    await pulsar(detalle);
    await esperar(100);
    expect(document.body.textContent).toContain('Conteo 1 de 1 · RESMA CARTA · C1-0-1');
    expect(llamadas('tienda_conteo_lugares')).toHaveLength(1);
    expect(llamadas('tienda_conteo_lugar_registrar')).toHaveLength(0);
    await pulsar('Volver a Tienda');
    expect(llamadas('tienda_conteo_hoy')).toHaveLength(2);
  });

  it('inicia la secuencia desde el plano, conserva el total y espera la decisión de ajuste', async () => {
    db.conteosSugeridos = true;
    await montar('reponedor');
    await pulsar('Iniciar conteo (2)');
    await esperar(100);
    expect(document.body.textContent).toContain('Conteo 1 de 2 · RESMA CARTA · C1-0-1');
    expect(document.body.textContent).toContain('0 de 3 lugares');
    expect(boton('Siguiente lugar').disabled).toBe(true);
    await escribir(document.querySelector('input[type="number"]'), '32');
    await pulsar('Registrar conteo');
    expect(llamadas('tienda_conteo_lugar_registrar')[0].args).toEqual({ p_asignacion: 2, p_cantidad: 32 });
    expect(boton('Siguiente lugar').disabled).toBe(true);
    await pulsar('No actualizar');
    await pulsar('Siguiente lugar');
    expect(document.body.textContent).toContain('Conteo 2 de 2 · RESMA CARTA · A-1-1');
    expect(boton('Finalizar conteo').disabled).toBe(true);
  });

  it.each(['gerente', 'almacenero', 'reponedor'])('conserva permisos de conteo para %s', async rol => {
    await montar(rol);
    await pulsar('Conteo');
    await esperar(100);
    expect(Boolean(boton('Registrar conteo'))).toBe(rol === 'reponedor');
    expect(Boolean(boton('Anular conteo'))).toBe(rol !== 'reponedor');
  });

  it('el selector de sucursal cambia de vista y se recuerda', async () => {
    window.localStorage.setItem('gemelo.sucursal', 'almacen');
    await montar();
    expect(document.body.textContent).toContain('Gemelo digital · Almacén');
    expect(boton('Almacén Central').getAttribute('aria-pressed')).toBe('true');
    await pulsar('Tienda');
    expect(document.body.textContent).toContain('Gemelo digital · Tienda');
    expect(document.body.textContent).toContain('Mapa de exhibición · el stock de tienda es uno solo');
    expect(window.localStorage.getItem('gemelo.sucursal')).toBe('tienda');
    expect(llamadas('tienda_gemelo')).toHaveLength(1);
  });

  it('muestra productos sin exhibición con saldo negativo en escritorio', async () => {
    await montar();
    const lista = document.querySelector('section[aria-label="Sin ubicación en tienda"]');
    expect(lista.textContent).toContain('SALDO NEGATIVO');
    expect(lista.textContent).toContain('-3');
    expect(lista.textContent).toContain('Saldo negativo');
  });

  it('en celular permite contar Tienda sin controles de estructura', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q === '(max-width: 767px)', addEventListener() {}, removeEventListener() {} }));
    await montar();
    expect(document.querySelector('.gd-escena')).toBeTruthy();
    expect(llamadas('tienda_gemelo')).toHaveLength(1);
    await pulsar('Modo celular');
    expect(document.body.textContent).toContain('Contar stock de Tienda');
    expect(llamadas('tienda_gemelo')).toHaveLength(2);
  });

  it('en 360 px registra un conteo desde la lista con el saldo esperado', async () => {
    window.happyDOM.setViewport({ width: 360, height: 800 });
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q === '(max-width: 767px)', addEventListener() {}, removeEventListener() {} }));
    await montar();
    expect([...document.querySelectorAll('button')].some(b => b.textContent.includes('RESMA CARTA'))).toBe(false);
    await pulsar('Modo celular');
    await escribir(document.querySelector('section input'), 'resma');
    const fila = [...document.querySelectorAll('button')].find(b => b.textContent.includes('RESMA CARTA'));
    await pulsar(fila);
    const dialogo = document.querySelector('dialog');
    await escribir(dialogo.querySelector('input'), '30');
    await pulsar(boton('Registrar conteo', dialogo));
    expect(llamadas('tienda_conteo_registrar')[0].args).toEqual({ p_producto_id: 1, p_contado_base: 30, p_saldo_esperado: 34 });
    expect(document.body.textContent).toContain('Conteo guardado');
    expect(document.body.textContent).not.toContain('Modo edición');
  });
  it('resume exhibidos, para reponer y sin ubicación, con los huecos primero', async () => {
    await montar();
    const resumen = document.querySelector('[aria-label="Resumen de la tienda"]').textContent;
    expect(resumen).toContain('3 exhibidos');
    expect(resumen).toContain('2 para reponer');
    expect(resumen).toContain('2 sin ubicación');
    expect(boton('Huecos (1)')).toBeTruthy();
    const filas = [...document.querySelectorAll('section[aria-label="Para reponer"] li')].map((li) => li.textContent);
    expect(filas[0]).toContain('C2-2-3');
    expect(filas[0]).toContain('Se acaba · marcó Vico');
    expect(filas[1]).toContain('Bajo el mínimo (2)');
    expect(document.querySelector('section[aria-label="Sin ubicación en tienda"]').textContent).toContain('GOMA');
  });

  it('cada ficha lleva el total de la tienda, en rojo bajo el mínimo y naranja con hueco; códigos por cara', async () => {
    await montar();
    await pulsar('Abrir Pared izquierda');
    const [enA] = fichas('RESMA CARTA');
    expect(enA.querySelector('.gemelo-ficha-total').textContent).toBe('34 u');
    expect(enA.classList.contains('is-bajo')).toBe(true);
    expect(enA.classList.contains('is-hueco')).toBe(false);
    expect(fichas('COLORES 12')[0].classList.contains('is-bajo')).toBe(false);
    expect(boton('Ranura A-0-2')).toBeTruthy();
    expect(document.body.textContent).toContain('Abajo');

    await pulsar('Volver al plano');
    await pulsar('Abrir Góndola central');
    expect(document.body.textContent).toContain('Cara 1 · hacia la entrada');
    await pulsar('Cara 2');
    expect(document.querySelector('.gemelo-girar')).toBeTruthy();
    expect(document.body.textContent).toContain('Cara 2 · hacia la pared');
    const [enC] = fichas('RESMA CARTA');
    expect(enC.querySelector('.gemelo-ficha-total').textContent).toBe('34 u');
    expect(enC.classList.contains('is-hueco')).toBe(true);
    expect(enC.textContent).toContain('Se acaba');
    expect(boton('Ranura C2-2-3')).toBeTruthy();
  });

  it('recupera la lista de la ranura con el saldo de tienda y su unidad base', async () => {
    await montar();
    await pulsar('Abrir Pared izquierda');
    await pulsar('Ranura A-0-1');
    const fila = () => [...panel().querySelectorAll('button')].find(b => b.textContent.includes('COLORES 12'));
    expect(fila().textContent).toContain('12 paq');
    await pulsar(fila());
    const volver = boton('Volver a la ranura A-0-1', panel());
    expect(document.activeElement).toBe(volver);
    await pulsar(volver);
    expect(panel().textContent).toContain('Saldo total en tienda por producto');
    expect(document.activeElement).toBe(fila());
    await pulsar(boton('Cerrar panel', panel()));
    expect(document.activeElement).toBe(boton('Ranura A-0-1'));
  });

  it('abre la segunda cara desde el código escrito y conserva su etiqueta al elegir un producto', async () => {
    await montar();
    await pulsar('Escanear código en tienda');
    const campo = contenedor.querySelector('input[name="codigo"]');
    campo.value = 'c2-2-3';
    await act(async () => campo.form.requestSubmit());
    expect(panel().textContent).toContain('Productos aquí');
    expect(boton('Ranura C2-2-3')).toBeTruthy();
    await pulsar([...panel().querySelectorAll('button')].find(b => b.textContent.includes('RESMA CARTA')));
    await pulsar('Imprimir etiqueta QR de C2-2-3');
    expect([...document.querySelectorAll('.ge-qr')].map(q => q.dataset.valor)).toEqual(['GEMELO:T:23']);
  });

  it('permite alternar la vista compacta sin perder tarjetas ni la cara activa', async () => {
    await montar();
    await pulsar('Abrir Góndola central');
    await pulsar('Cara 2');
    const mueble = document.querySelector('section[aria-label="Mueble C"]');
    const antes = fichas('RESMA CARTA')[0];
    await act(async () => document.querySelector('[aria-label="Capas"]').click());
    await pulsar('Vista compacta');
    expect(mueble.classList.contains('is-compacto')).toBe(true);
    expect(boton('Vista compacta').getAttribute('aria-pressed')).toBe('true');
    expect(fichas('RESMA CARTA')[0]).toBe(antes);
    expect(boton('Ranura C2-2-3')).toBeTruthy();
    await act(async () => document.querySelector('[aria-label="Capas"]').click());
    await pulsar('Vista compacta');
    expect(mueble.classList.contains('is-compacto')).toBe(false);
  });

  it('muestra la foto de un producto de una ranura saturada al buscar su SKU', async () => {
    db.ranuraCompartida = true;
    await montar();
    await pulsar('Abrir Pared izquierda');
    const ranura = contenedor.querySelector('[data-ranura-gemelo="2"]');
    expect(ranura.textContent).toContain('+5');
    expect(fichas('PAPEL 5')).toHaveLength(0);
    await escribir(contenedor.querySelector('input[aria-label="¿Dónde está…?"]'), 'SKU-28');
    const tarjeta = fichas('PAPEL 5')[0];
    expect(tarjeta.classList.contains('is-hallada')).toBe(true);
    expect(tarjeta.querySelector('img').getAttribute('src')).toBe('/test/miniatura.png');
    await act(async () => tarjeta.querySelector('img').dispatchEvent(new Event('error')));
    expect(tarjeta.querySelector('img').getAttribute('src')).toBe('/test/foto.png');
    await act(async () => tarjeta.querySelector('img').dispatchEvent(new Event('error')));
    expect(tarjeta.querySelector('.gemelo-ficha-imagen svg')).toBeTruthy();
    expect(ranura.textContent).toContain('+5');
    await pulsar(tarjeta);
    expect(panel().textContent).toContain('PAPEL 5');
  });

  it('al abrir un mueble el zoom sale desde su bloque del plano', async () => {
    await montar();
    document.querySelector('.gemelo-plano').getBoundingClientRect = rect(0, 0, 1000, 540);
    const bloque = boton('Abrir Góndola central');
    bloque.getBoundingClientRect = rect(400, 162, 240, 86);
    await pulsar(bloque);
    expect(document.querySelector('section[aria-label="Mueble C"]').style.transformOrigin).toBe('52.0% 38.0%');
  });

  it('el panel del producto muestra hueco, en camino y dónde se exhibe', async () => {
    await montar('reponedor');
    await pulsar('Abrir Góndola central');
    await pulsar('Cara 2');
    await pulsar(fichas('RESMA CARTA')[0]);
    const texto = panel().textContent;
    expect(texto).toContain('Stock en tienda');
    expect(texto).toContain('Bajo el mínimo');
    expect(texto).toContain('Se está acabando aquí · lo marcó Vico');
    expect(texto).toContain('traslado TR-0007');
    expect(texto).toContain('En almacén: 65 unidades');
    expect([...panel().querySelectorAll('button.gemelo-numero')].map((b) => b.textContent)).toEqual(['A-0-2', 'C2-2-3']);
    expect(document.querySelector('[role="dialog"][aria-label="RESMA CARTA en C2-2-3"]')).toBeNull();
  });

  it('abre la referencia con hueco y luego una ranura bloqueada en la misma cara', async () => {
    await montar('reponedor');
    await pulsar(panel().querySelector('.gd-avisos > button'));
    const hueco = panel().querySelector('ul[aria-label="Huecos"] button');
    expect(hueco.textContent).toContain('C2-2-3');
    await pulsar(hueco);
    expect(panel().textContent).toContain('RESMA CARTA');
    expect(panel().textContent).toContain('Se está acabando aquí · lo marcó Vico');
    expect(boton('Cara 2').getAttribute('aria-pressed')).toBe('true');
    await pulsar(boton('Cerrar panel', panel()));
    await pulsar(panel().querySelector('.gd-bloqueos > button'));
    const bloqueada = panel().querySelector('ul[aria-label="Ranuras bloqueadas"] button');
    expect(bloqueada.textContent).toContain('C2-0-1');
    await pulsar(bloqueada);
    expect(panel().textContent).toContain('Bloqueada · Rota');
    expect(boton('Cara 2').getAttribute('aria-pressed')).toBe('true');
  });

  it('el vendedor marca huecos pero no los quita ni cambia lo exhibido', async () => {
    db.huecoResma = false;
    await montar('vendedor');
    await pulsar('Abrir Pared izquierda');
    await pulsar(fichas('RESMA CARTA')[0]);
    expect(boton('Pedir reposición al almacén', panel())).toBeUndefined();
    expect(boton('Mover', panel())).toBeUndefined();
    await pulsar(boton('Se está acabando aquí', panel()));
    expect(llamadas('tienda_marcar_hueco')[0].args).toEqual({ p_producto_id: 1, p_ranura_id: 2 });
    expect(boton('Modo edición')).toBeUndefined();
  });

  it('el reponedor quita el aviso y saca un producto sin tocar el stock', async () => {
    await montar('reponedor');
    await pulsar('Abrir Góndola central');
    await pulsar('Cara 2');
    await pulsar(fichas('RESMA CARTA')[0]);
    await pulsar(boton('Ya lo repuse · quitar aviso', panel()));
    expect(llamadas('tienda_quitar_hueco')[0].args).toEqual({ p_producto_id: 1, p_ranura_id: 23 });

    await pulsar(boton('Quitar', panel()));
    await pulsar(boton('Quitar de aquí', document.querySelector('dialog')));
    expect(llamadas('tienda_quitar_exhibicion')[0].args).toEqual({ p_producto_id: 1, p_ranura_id: 23 });
    expect(document.body.textContent).toContain('Ya no se exhibe aquí · el stock de tienda no cambia');
  });

  it('pide la reposición con la solicitud de traslado normal y la cantidad sugerida', async () => {
    await montar('reponedor');
    await pulsar('Abrir Pared izquierda');
    await pulsar(fichas('RESMA CARTA')[0]);
    await pulsar(boton('Pedir reposición al almacén', panel()));
    const dialogo = document.querySelector('dialog');
    const input = dialogo.querySelector('input[type="number"]');
    expect(input.value).toBe('46'); // 2 × 40 − 34
    expect(input.max).toBe('65');
    expect(dialogo.textContent).toContain('doble del mínimo (80)');
    await escribir(input, '70');
    expect(boton('Solicitar traslado', dialogo).disabled).toBe(true);
    await escribir(input, '50');
    await pulsar(boton('Solicitar traslado', dialogo));
    expect(llamadas('crear_solicitud_traslado')[0].args).toEqual({
      p_motivo: 'REPOSICION', p_lineas: [{ producto_id: 1, cantidad_base: 50 }], p_usuario: 'Rita',
      p_sucursal_origen_id: 1, p_sucursal_destino_id: 2, p_nota: 'Reposición pedida desde el gemelo de la tienda',
    });
    await esperar();
    expect(document.body.textContent).toContain('Solicitud de traslado TR-0042 enviada al almacén');
  });

  it('cuenta la exhibición elegida y mantiene la cobertura del producto en toda Tienda', async () => {
    db.puedeContarExhibicion = true;
    await montar('reponedor');
    await pulsar('Abrir Pared izquierda');
    await pulsar(fichas('RESMA CARTA')[0]);
    await pulsar(boton('Contar esta exhibición', panel()));
    const conteo = () => document.querySelector('[aria-label="Conteo por mueble"]');
    await vi.waitFor(() => expect(conteo()?.textContent).toContain('Conteo 1 de 1 · RESMA CARTA · A-0-2'));
    expect(llamadas('tienda_conteo_lugares')[0].args).toEqual({ p_producto: 1 });
    expect(conteo().querySelectorAll('input[type="number"]')).toHaveLength(1);
    expect(conteo().textContent).toContain('Suma parcial · 1 de 2 lugares');
    await escribir(conteo().querySelector('input[type="number"]'), '0');
    await pulsar(boton('Registrar conteo', conteo()));
    expect(llamadas('tienda_conteo_lugar_registrar')[0].args).toEqual({ p_asignacion: 31, p_cantidad: 0 });
    expect(llamadas('tienda_conteo_mueble_revisar')[0].args).toEqual({ p_producto: 1, p_revision: null });
    expect(llamadas('tienda_conteo_registrar')).toHaveLength(0);
    await pulsar('Volver a Tienda');
    expect(panel().textContent).toContain('RESMA CARTA');
    expect(panel().textContent).toContain('A-0-2');
    await pulsar('Actividad de la sesión');
    const actividad = document.querySelector('dialog[aria-label="Actividad de la sesión"]');
    expect(actividad.textContent).toContain('Conteo en A-0-2 · RESMA CARTA · 0');
  });

  it('explica si el lugar seleccionado está fuera de la asignación de conteo', async () => {
    db.puedeContarExhibicion = false;
    await montar('reponedor');
    await pulsar('Abrir Pared izquierda');
    await pulsar(fichas('RESMA CARTA')[0]);
    await pulsar(boton('Contar esta exhibición', panel()));
    await vi.waitFor(() => expect(document.body.textContent).toContain('Este lugar está fuera de tu asignación de conteo.'));
    expect(boton('Registrar conteo')).toBeUndefined();
  });

  it('el conteo directo del total manda lo contado y el saldo que se vio', async () => {
    await montar('reponedor');
    await pulsar('Abrir Pared izquierda');
    await pulsar(fichas('RESMA CARTA')[0]);
    await pulsar(boton('Contar total de Tienda', panel()));
    const dialogo = document.querySelector('dialog');
    await escribir(dialogo.querySelector('input'), '30');
    await pulsar(boton('Registrar conteo', dialogo));
    expect(llamadas('tienda_conteo_registrar')[0].args).toEqual({ p_producto_id: 1, p_contado_base: 30, p_saldo_esperado: 34 });
    expect(document.body.textContent).toContain('ajuste de −4 en el Kardex');
  });

  it('confirma el destino antes de exhibir un producto sin ubicación', async () => {
    await montar('reponedor');
    const fila = [...document.querySelectorAll('section[aria-label="Sin ubicación en tienda"] li')].find((li) => li.textContent.includes('GOMA'));
    await pulsar(boton('Exhibir', fila));
    expect(document.body.textContent).toContain('Exhibiendo GOMA — abre un mueble y toca la ranura donde va.');
    await pulsar('Abrir Góndola central');
    await pulsar('Ranura C1-0-1');
    const confirmar = document.querySelector('dialog[aria-label="Confirmar destino"]');
    expect(confirmar.textContent).toContain('GOMA · Sin ubicación → Tienda · C1-0-1');
    expect(llamadas('tienda_exhibir')).toHaveLength(0);
    await pulsar(boton('Exhibir aquí', confirmar));
    expect(llamadas('tienda_exhibir')[0].args).toEqual({ p_producto_id: 5, p_ranura_id: 11 });
  });

  it('rechaza un destino donde el producto ya está exhibido y permite cambiar la elección', async () => {
    await montar('reponedor');
    await pulsar('Abrir Pared izquierda');
    await pulsar(fichas('RESMA CARTA')[0]);
    await pulsar(boton('Mover', panel()));
    await pulsar('Volver al plano');
    await pulsar('Abrir Góndola central');
    await pulsar('Cara 2');
    await pulsar('Ranura C2-2-3');
    expect(document.body.textContent).toContain('El producto ya se exhibe en C2-2-3.');
    expect(llamadas('tienda_mover_exhibicion')).toHaveLength(0);
    await pulsar('Cara 1');
    await pulsar('Ranura C1-0-1');
    const dialogo = () => document.querySelector('dialog[aria-label="Confirmar destino"]');
    expect(dialogo().textContent).toContain('RESMA CARTA · A-0-2 → Tienda · C1-0-1');
    await pulsar(boton('Elegir otra ranura', dialogo()));
    expect(llamadas('tienda_mover_exhibicion')).toHaveLength(0);
    await pulsar('Ranura C1-0-1');
    await pulsar(boton('Mover exhibición', dialogo()));
    expect(llamadas('tienda_mover_exhibicion').map(r => r.args)).toEqual([
      { p_producto_id: 1, p_desde: 2, p_hasta: 11 },
    ]);
  });

  it('revisa el producto que se quiso añadir desde una ranura', async () => {
    await montar('reponedor');
    await pulsar('Abrir Góndola central');
    await pulsar('Ranura C1-0-1');
    await pulsar(boton('Exhibir producto aquí', panel()));
    const dialogo = () => document.querySelector('dialog[open]');
    const goma = () => [...dialogo().querySelectorAll('button')].find(b => b.textContent.includes('GOMA'));
    await pulsar(goma());
    expect(dialogo().textContent).toContain('GOMA → Tienda · C1-0-1');
    await pulsar(boton('Elegir otro producto', dialogo()));
    expect(llamadas('tienda_exhibir')).toHaveLength(0);
    await pulsar(goma());
    await pulsar(boton('Exhibir aquí', dialogo()));
    expect(llamadas('tienda_exhibir').map(r => r.args)).toEqual([{ p_producto_id: 5, p_ranura_id: 11 }]);
  });

  it('busca «¿Dónde está…?» y resalta el mueble', async () => {
    await montar('vendedor');
    await escribir(document.querySelector('input[aria-label="¿Dónde está…?"]'), 'colores');
    expect(boton('Abrir Pared izquierda').classList.contains('is-hallado')).toBe(true);
    expect(boton('Abrir Góndola central').classList.contains('is-atenuado')).toBe(true);
    const resultado = [...document.querySelectorAll('header li button')].find((b) => b.textContent.includes('COLORES 12'));
    expect(resultado.textContent).toContain('A-0-1');
    expect(resultado.textContent).toContain('Total en tienda: 12 paquetes');
  });

  it('busca por SKU y abre la segunda exhibición mostrando el saldo del producto una vez', async () => {
    await montar('vendedor');
    const input = document.querySelector('input[aria-label="¿Dónde está…?"]');
    await act(async () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })));
    expect(document.activeElement).toBe(input);
    await escribir(input, 'sku-1');
    const lugares = document.querySelector('ul[aria-label="Exhibiciones de RESMA CARTA"]');
    expect(lugares.parentElement.textContent.match(/Total en tienda: 34/g)).toHaveLength(1);
    const [primera, segunda] = lugares.querySelectorAll('button');
    expect(primera.textContent).toContain('A-0-2');
    expect(segunda.textContent).toContain('C2-2-3');
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(document.activeElement).toBe(primera);
    await pulsar(segunda);
    expect(lugares.isConnected).toBe(false);
    expect(panel().textContent).toContain('C2-2-3');
    expect(panel().textContent).toContain('RESMA CARTA');
  });

  it('abre por código una ranura que no tiene productos y cierra los resultados', async () => {
    await montar('vendedor');
    const input = document.querySelector('input[aria-label="¿Dónde está…?"]');
    await escribir(input, 'c1-0-1');
    await pulsar('Abrir ranura C1-0-1');
    expect(boton('Abrir ranura C1-0-1')).toBeUndefined();
    expect(panel().textContent).toContain('C1-0-1');
  });

  it('el catálogo visual crea el tipo de mueble seleccionado', async () => {
    await montar('admin');
    await pulsar('+ Mueble');
    const dialogo = document.querySelector('dialog');
    await pulsar(boton('Góndola', dialogo));
    expect(boton('Góndola', dialogo).getAttribute('aria-pressed')).toBe('true');
    await pulsar(boton('Crear mueble', dialogo));
    expect(llamadas('tienda_mueble_crear')[0].args).toMatchObject({ p_tipo: 'gondola', p_caras: 1, p_plano: null });
  });

  it('ubica un mueble pendiente desde la vista isométrica de Tienda', async () => {
    db.muebleSinPlano = true;
    db.planoDisponible = true;
    await montar();
    await pulsar('Lista de muebles');
    await pulsar('Abrir Pared izquierda');
    await pulsar('Ubicar en el plano');
    const editor = document.querySelector('dialog[aria-label="Editar plano"][open]');
    expect(editor.textContent).toContain('Mueble A');
    await pulsar(boton('Buscar espacio libre', editor));
    await pulsar(boton('Guardar plano', editor));
    expect(llamadas('gemelo_iso_guardar')[0].args).toMatchObject({
      p_zona_id: 90, p_revision: 0,
      p_muebles: expect.arrayContaining([expect.objectContaining({ id: 10, off: false, type: 'pared' })]),
    });
    expect(llamadas('tienda_mueble_plano')).toHaveLength(0);
  });

  it('ubica un mueble pendiente en el plano histórico desde la distribución histórica', async () => {
    db.muebleSinPlano = true;
    await montar();
    await pulsar('Modo edición');
    const editor = document.querySelector('dialog[aria-label="Editar plano"][open]');
    await pulsar(boton('Administrar estructura', editor));
    await pulsar('Distribución histórica (%)');
    await pulsar('Ubicar Pared izquierda en la distribución histórica');
    expect(llamadas('tienda_mueble_plano')[0].args).toMatchObject({
      p_mueble_id: 10,
      p_plano: { x: expect.any(Number), y: expect.any(Number), w: expect.any(Number), h: expect.any(Number) },
    });
    expect(llamadas('gemelo_iso_guardar')).toHaveLength(0);
  });

  it('Modo edición abre las propiedades del mueble visible en el isométrico', async () => {
    db.planoDisponible = true;
    await montar('admin');
    await pulsar('Abrir Góndola central');
    await pulsar('Modo edición');
    const editor = document.querySelector('dialog[aria-label="Editar plano"][open]');
    expect(editor.textContent).toContain('Duplicar vacío');
    expect(editor.textContent).toContain('Mueble C');
    await pulsar('Salir de edición');
    expect(document.querySelector('dialog[aria-label="Editar plano"][open]')).toBeNull();
    expect(document.querySelector('section[aria-label="Mueble C"]')).toBeTruthy();
  });

  it('mantiene la distribución histórica cuando no se pudo leer la geometría', async () => {
    await montar('admin');
    await pulsar('Modo edición');
    const editor = document.querySelector('dialog[aria-label="Editar plano"][open]');
    expect(editor.textContent).toContain('No se pudo leer la distribución');
    await pulsar(boton('Administrar estructura', editor));
    await pulsar('Distribución histórica (%)');
    document.querySelector('dialog .gemelo-plano').getBoundingClientRect = rect(0, 0, 1000, 500);
    const bloque = boton('Mover Góndola central');
    const evento = (tipo, x, y) => new PointerEvent(tipo, { bubbles: true, clientX: x, clientY: y, pointerId: 1 });
    await act(async () => { bloque.dispatchEvent(evento('pointerdown', 500, 200)); });
    await act(async () => { bloque.dispatchEvent(evento('pointermove', 613, 241)); });
    await act(async () => { bloque.dispatchEvent(evento('pointerup', 613, 241)); });
    await esperar();
    expect(llamadas('tienda_mueble_plano')[0].args).toEqual({ p_mueble_id: 20, p_plano: { x: 52, y: 38, w: 24, h: 16 } });
  });
});
