// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CatalogoApp from './CatalogoApp';

const sim = vi.hoisted(() => ({
  productos: [
    { id: 1, nombre: 'Mochila', tipo: 'producto', etiqueta_interna: 'temporada', temporada: 'Escolar', precio_base: 95 },
    { id: 2, nombre: 'Marcador', tipo: 'producto', etiqueta_interna: 'importado', precio_base: 9 },
    { id: 3, nombre: 'Pegamento', tipo: 'producto', etiqueta_interna: null, precio_base: 8 },
    { id: 4, nombre: 'Rayuela', tipo: 'libro', libro_categoria_id: 6, marca: 'Alfaguara', precio_base: 80 },
  ],
  // sucursal 1 = Almacén, 2 = Tienda
  stock: { 1: [[1, 5], [2, 3]], 2: [[1, 5]], 3: [[1, 5]], 4: [[1, 2], [2, 1]] },
}));

vi.mock('./supabaseClient', () => {
  const from = (tabla) => {
    const q = {
      select: () => q, eq: () => q, in: () => q, order: () => q, range: () => q, single: () => q,
      then: (ok, mal) => {
        let data = [];
        if (tabla === 'producto') data = sim.productos.map(p => ({ ...p }));
        if (tabla === 'libro_categoria') data = [{ id: 6, nombre: 'Novelas' }];
        return Promise.resolve({ data, error: null, count: sim.productos.length }).then(ok, mal);
      },
    };
    return q;
  };
  return { supabase: { from, rpc: async () => ({ data: null, error: null }) } };
});
vi.mock('./lib/operaciones', () => ({
  stockPorSucursalBatch: async (ids) => new Map(ids.map(id => [id, new Map(sim.stock[id])])),
  buscarAgrupado: async () => [], ubicacionesParaOperacion: async () => ({ ubicaciones: [] }),
  calcularPick: async () => null, crearPedido: async () => ({}), despacharLinea: async () => ({}),
}));
vi.mock('./lib/fetchAll', () => ({ fetchAll: async () => [] }));
vi.mock('./lib/useSucursal', () => ({
  useSucursal: () => ({ sucursales: [{ id: 1, tipo: 'fisica', nombre: 'Almacén Central' }, { id: 2, tipo: 'fisica', nombre: 'Tienda' }], nombreSucursal: () => '' }),
}));
vi.mock('./EditarProducto', () => ({ default: () => null, CarruselPrecios: () => null }));
vi.mock('./NuevoProducto', () => ({ default: () => null }));
vi.mock('./HistorialApp', () => ({ HistorialMovimientos: () => null }));
vi.mock('./EtiquetasDialog', () => ({ default: () => null }));
vi.mock('./EscanerCodigo', () => ({ default: () => null }));

let contenedor, root;
const tarjetas = () => [...contenedor.querySelectorAll('.catalog-card')];
const nombres = () => tarjetas().map(t => t.querySelector('.catalog-product-name').textContent);
const filtro = (grupo, texto) => [...contenedor.querySelectorAll(`[aria-label="${grupo}"] button`)].find(b => b.textContent.trim().startsWith(texto));
const porEtiqueta = (texto) => filtro('Filtrar por etiqueta', texto);
const porStock = (texto) => filtro('Filtrar por estado de stock', texto);
async function click(el) { await act(async () => { el.click(); }); }

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  contenedor = document.createElement('div'); document.body.append(contenedor); root = createRoot(contenedor);
  await act(async () => { root.render(<CatalogoApp />); });
  await act(async () => { await new Promise(r => setTimeout(r, 350)); });
});
afterEach(async () => { await act(async () => root.unmount()); contenedor.remove(); });

describe('tarjetas del catálogo', () => {
  it('libro y producto tienen las mismas 5 filas', () => {
    const filas = tarjetas().map(t => t.querySelector('.catalog-card-content').children.length);
    expect(filas).toEqual([5, 5, 5, 5]);
  });

  it('meta del libro en una sola línea y nota bajo el precio', () => {
    const libro = tarjetas()[3];
    expect(libro.querySelector('.catalog-card-meta').outerHTML).toMatchInlineSnapshot(`"<p class="catalog-card-meta flex min-w-0 items-center gap-1.5" title="Novelas · Alfaguara"><span class="shrink-0 rounded-full bg-violet-100 px-1.5 text-[10px] font-medium leading-4 text-violet-800">Libro</span><span class="min-w-0 truncate">Novelas · Alfaguara</span></p>"`);
    expect(libro.querySelector('.catalog-card-values .catalog-card-retail').textContent).toBe('Solo retail · con descuento');
  });

  it('chip de cada etiqueta; el libro es stock continuo', () => {
    expect(tarjetas().map(t => t.querySelector('.catalog-card-tag').textContent))
      .toEqual(['Temporada · Escolar', 'Importado', 'Sin etiqueta', 'Stock continuo']);
  });
});

describe('filtro por etiqueta', () => {
  it('cuenta cada etiqueta, también «Sin etiqueta»', () => {
    expect(['Importado', 'Temporada', 'Stock continuo', 'Sin etiqueta'].map(t => porEtiqueta(t).querySelector('.cuenta').textContent))
      .toEqual(['1', '1', '1', '1']);
  });

  it('selección única, se quita al repetir el clic', async () => {
    await click(porEtiqueta('Sin etiqueta'));
    expect(nombres()).toEqual(['Pegamento']);
    await click(porEtiqueta('Importado'));
    expect(nombres()).toEqual(['Marcador']);
    await click(porEtiqueta('Importado'));
    expect(nombres()).toHaveLength(4);
  });

  it('se combina con el filtro de stock y ofrece «Quitar filtros»', async () => {
    await click(porStock('En ambos'));
    expect(nombres()).toEqual(['Mochila', 'Rayuela']);
    expect(porEtiqueta('Importado').querySelector('.cuenta').textContent).toBe('0');
    await click(porEtiqueta('Temporada'));
    expect(nombres()).toEqual(['Mochila']);
    await click(porEtiqueta('Importado'));
    expect(contenedor.textContent).toContain('Ningún producto con esa combinación en esta página.');
    await click([...contenedor.querySelectorAll('button')].find(b => b.textContent === 'Quitar filtros'));
    expect(nombres()).toHaveLength(4);
  });
});
