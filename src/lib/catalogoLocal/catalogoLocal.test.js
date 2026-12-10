import { describe, expect, it, vi } from 'vitest';
import { crearCatalogoLocal, crearAlmacenMemoria, instalarDisparadores, DESACTUALIZADO_MS, GATE_FOCO_MS, INTERVALO_MS } from './index.js';

const snapshot = (version, extra = {}) => ({
  schema: 1, version,
  productos: [{ id: 1, nombre: 'Lápiz', activo: true }, { id: 2, nombre: 'Goma', activo: true }],
  presentaciones: [{ id: 10, producto_id: 1, nombre: 'Unidad', es_base: true, activo: true, precio_retail: 2 }],
  identificadores: [{ id: 100, presentacion_id: 10, valor: '7790001', tipo: 'barra', activo: true }],
  ubicaciones: [{ id: 5, codigo_zona: 'A', sucursal_id: 1, activo: true }],
  familias: [], sucursales: [{ id: 1, nombre: 'Almacén', tipo: 'almacen', activo: true }],
  ...extra,
});

const delta = (desde, version, extra = {}) => ({
  schema: 1, version, reset: false, desde,
  productos: [], presentaciones: [], identificadores: [], ubicaciones: [], familias: [], sucursales: [], borrados: [],
  ...extra,
});

function servidor({ version = 10, snap = snapshot(version), deltas = {} } = {}) {
  const s = { version, llamadas: [] };
  s.rpc = vi.fn(async (nombre, args) => {
    s.llamadas.push(nombre);
    if (s.falla) throw new Error('sin red');
    if (nombre === 'catalogo_version') return s.version;
    if (nombre === 'catalogo_snapshot') return { ...snap, version: s.version };
    if (nombre === 'catalogo_delta') return deltas[args.p_desde] ?? { schema: 1, version: s.version, reset: true };
    throw new Error(`rpc inesperada ${nombre}`);
  });
  return s;
}

async function catalogoSincronizado(opciones = {}) {
  const srv = servidor(opciones);
  const almacen = crearAlmacenMemoria();
  const cat = crearCatalogoLocal({ rpc: srv.rpc, almacen, ahora: opciones.ahora });
  await cat.init();
  srv.llamadas.length = 0;
  return { srv, almacen, cat };
}

describe('catalogoLocal sync', () => {
  it('first start with no local data takes one snapshot and stores the version with the rows', async () => {
    const srv = servidor();
    const almacen = crearAlmacenMemoria();
    const cat = crearCatalogoLocal({ rpc: srv.rpc, almacen });
    expect(await cat.init()).toBe(true);
    expect(srv.llamadas).toEqual(['catalogo_version', 'catalogo_snapshot']);
    expect(cat.getVista().version).toBe(10);
    expect(cat.getVista().productos.get(1).nombre).toBe('Lápiz');
    const guardado = await almacen.leer();
    expect(guardado.meta).toMatchObject({ schema: 1, version: 10 });
    expect(guardado.datos.productos).toHaveLength(2);
  });

  it('equal version: only catalogo_version, data untouched', async () => {
    const { srv, cat } = await catalogoSincronizado();
    const antes = cat.getVista();
    expect(await cat.sync()).toBe('igual');
    expect(srv.llamadas).toEqual(['catalogo_version']);
    expect(cat.getVista()).toBe(antes);
  });

  it('higher version: one delta with upserts by id', async () => {
    const { srv, cat } = await catalogoSincronizado({
      deltas: { 10: delta(10, 12, { productos: [{ id: 2, nombre: 'Goma blanca', activo: true }, { id: 3, nombre: 'Regla', activo: true }] }) },
    });
    srv.version = 12;
    const ubicacionesAntes = cat.getVista().ubicaciones;
    expect(await cat.sync()).toBe('delta');
    expect(srv.llamadas).toEqual(['catalogo_version', 'catalogo_delta']);
    const v = cat.getVista();
    expect(v.version).toBe(12);
    expect(v.productos.get(2).nombre).toBe('Goma blanca');
    expect(v.productos.get(3).nombre).toBe('Regla');
    expect(v.productos.size).toBe(3);
    expect(v.ubicaciones).toBe(ubicacionesAntes); // unchanged tables keep identity
  });

  it('borrados delete rows locally and in storage', async () => {
    const { srv, cat, almacen } = await catalogoSincronizado({
      deltas: { 10: delta(10, 11, { borrados: [{ t: 'identificador', id: 100 }, { t: 'ubicacion', id: 5 }, { t: 'desconocida', id: 1 }] }) },
    });
    srv.version = 11;
    await cat.sync();
    expect(cat.getVista().identificadores.size).toBe(0);
    expect(cat.getVista().ubicaciones.has(5)).toBe(false);
    const guardado = await almacen.leer();
    expect(guardado.datos.identificadores).toEqual([]);
    expect(guardado.meta.version).toBe(11);
  });

  it('a deactivated row arrives as an upsert with activo false', async () => {
    const { srv, cat } = await catalogoSincronizado({
      deltas: { 10: delta(10, 11, { identificadores: [{ id: 100, presentacion_id: 10, valor: '7790001', tipo: 'barra', activo: false }] }) },
    });
    srv.version = 11;
    await cat.sync();
    expect(cat.getVista().identificadores.get(100).activo).toBe(false);
  });

  it('delta with reset:true drops local data and takes a snapshot', async () => {
    const { srv, cat } = await catalogoSincronizado({
      snap: snapshot(10),
      deltas: { 10: { schema: 1, version: 20, reset: true } },
    });
    srv.version = 20;
    expect(await cat.sync()).toBe('snapshot');
    expect(srv.llamadas).toEqual(['catalogo_version', 'catalogo_delta', 'catalogo_snapshot']);
    expect(cat.getVista().version).toBe(20);
  });

  it('lower server version (restored database) takes a snapshot', async () => {
    const { srv, cat } = await catalogoSincronizado();
    srv.version = 3;
    expect(await cat.sync()).toBe('snapshot');
    expect(srv.llamadas).toEqual(['catalogo_version', 'catalogo_snapshot']);
    expect(cat.getVista().version).toBe(3);
  });

  it('failure keeps serving local data and the next sync retries', async () => {
    const { srv, cat } = await catalogoSincronizado();
    const antes = cat.getVista();
    srv.falla = true;
    expect(await cat.sync()).toBe('error');
    expect(cat.getVista()).toBe(antes);
    expect(cat.getEstado().error.message).toBe('sin red');
    srv.falla = false;
    expect(await cat.sync()).toBe('igual');
    expect(cat.getEstado().error).toBeNull();
  });

  it('a failed storage write does not advance the version in memory', async () => {
    const { srv, cat, almacen } = await catalogoSincronizado({ deltas: { 10: delta(10, 11, { productos: [{ id: 9, nombre: 'X' }] }) } });
    srv.version = 11;
    almacen.aplicar = vi.fn().mockRejectedValue(new Error('cuota llena'));
    expect(await cat.sync()).toBe('error');
    expect(cat.getVista().version).toBe(10);
    expect(cat.getVista().productos.has(9)).toBe(false);
  });

  it('is single-flight and repeats once when notified during a sync', async () => {
    const { srv, cat } = await catalogoSincronizado();
    const a = cat.sync();
    const b = cat.sync();
    const c = cat.notifyCatalogChanged();
    expect(b).toBe(a);
    expect(c).toBe(a);
    await a;
    // One run plus one repeat for the calls that arrived while in flight.
    expect(srv.llamadas).toEqual(['catalogo_version', 'catalogo_version']);
  });

  it('init is local-first: serves stored data before the network answers', async () => {
    const almacen = crearAlmacenMemoria();
    const s1 = servidor();
    await crearCatalogoLocal({ rpc: s1.rpc, almacen }).init();
    let soltar;
    const lento = vi.fn(() => new Promise(r => { soltar = r; }));
    const cat = crearCatalogoLocal({ rpc: lento, almacen });
    expect(await cat.init()).toBe(true);
    expect(cat.getVista().productos.size).toBe(2);
    soltar(10);
  });

  it('a stored schema different from the client takes a snapshot', async () => {
    const almacen = crearAlmacenMemoria();
    await almacen.reemplazar({ productos: [{ id: 99 }] }, { schema: 0, version: 10, updatedAt: 0 });
    const srv = servidor();
    const cat = crearCatalogoLocal({ rpc: srv.rpc, almacen });
    await cat.init();
    expect(srv.llamadas).toEqual(['catalogo_version', 'catalogo_snapshot']);
    expect(cat.getVista().productos.has(99)).toBe(false);
  });

  it('reports outdated only when the last success is older than 30 minutes', async () => {
    let t = 1_000_000;
    const { srv, cat } = await catalogoSincronizado({ ahora: () => t });
    expect(cat.desactualizado()).toBe(false);
    srv.falla = true;
    t += DESACTUALIZADO_MS - 1;
    await cat.sync();
    expect(cat.desactualizado()).toBe(false);
    t += 2;
    expect(cat.desactualizado()).toBe(true);
  });

  it('notifies other tabs and reloads from storage on their message', async () => {
    const mensajes = [];
    const canal = { postMessage: m => mensajes.push(m), close() {} };
    const almacen = crearAlmacenMemoria();
    const srv = servidor({ deltas: { 10: delta(10, 11, { productos: [{ id: 7, nombre: 'Nuevo' }] }) } });
    const cat = crearCatalogoLocal({ rpc: srv.rpc, almacen, canal });
    await cat.init();
    srv.version = 11;
    await cat.sync();
    expect(mensajes.at(-1)).toEqual({ tipo: 'actualizado', version: 11 });

    // Second tab sharing the same storage, still at version 10 in memory.
    const canal2 = { postMessage() {}, close() {} };
    const otra = crearCatalogoLocal({ rpc: vi.fn(), almacen, canal: canal2 });
    await almacen.aplicar({ cambios: {}, borrados: [] }, { schema: 1, version: 10, updatedAt: 0 });
    await otra.init().catch(() => {});
    await almacen.aplicar({ cambios: { productos: [{ id: 7, nombre: 'Nuevo' }] }, borrados: [] }, { schema: 1, version: 11, updatedAt: 0 });
    const avisado = new Promise(r => otra.suscribir(r));
    canal2.onmessage({ data: { tipo: 'actualizado', version: 11 } });
    await avisado;
    expect(otra.getVista().version).toBe(11);
    expect(otra.getVista().productos.get(7).nombre).toBe('Nuevo');
  });
});

describe('instalarDisparadores', () => {
  it('gates focus syncs at 15 s and polls every 5 minutes only while visible', () => {
    const escuchas = {};
    let intervalo;
    const ventana = {
      addEventListener: (e, fn) => { escuchas[e] = fn; }, removeEventListener: vi.fn(),
      setInterval: (fn, ms) => { intervalo = { fn, ms }; return 1; }, clearInterval: vi.fn(),
    };
    const documento = { visibilityState: 'visible', addEventListener: (e, fn) => { escuchas[e] = fn; }, removeEventListener: vi.fn() };
    const catalogo = { syncSiCorresponde: vi.fn(() => Promise.resolve()) };
    const quitar = instalarDisparadores(catalogo, { ventana, documento });
    escuchas.focus();
    expect(catalogo.syncSiCorresponde).toHaveBeenLastCalledWith(GATE_FOCO_MS);
    expect(intervalo.ms).toBe(INTERVALO_MS);
    documento.visibilityState = 'hidden';
    intervalo.fn();
    escuchas.visibilitychange();
    expect(catalogo.syncSiCorresponde).toHaveBeenCalledTimes(1);
    quitar();
    expect(ventana.clearInterval).toHaveBeenCalledWith(1);
  });
});
