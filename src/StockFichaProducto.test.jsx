// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi } from 'vitest';
import { DesgloseStockFicha } from './StockFichaProducto';
import { agruparStockFicha, codigoExhibicion, leerExhibicionProducto } from './lib/stockFicha';
vi.mock('./supabaseClient', () => ({ supabase: { rpc: vi.fn(async () => ({ data: [] })) } }));
const sucursales = [{ id: 1, nombre: 'Central', tipo: 'fisica' }, { id: 2, nombre: 'Tienda', gemelo_modo: 'exhibicion', tipo: 'fisica' }, { id: 3, nombre: 'Virtual', tipo: 'virtual' }];
const fila = (sid, n, extra = {}) => ({ cantidad_base: n, ubicacion: { sucursal_id: sid, codigo_zona: 'SALÓN', activo: true, ...extra } });
const stock = [fila(1, 8), fila(2, 10), fila(2, -3, { excluye_disponible: true }), fila(2, 99, { activo: false }), fila(3, 4)];
async function render(exhibicion, filas = stock) {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const el = document.createElement('div'), root = createRoot(el);
  await act(async () => root.render(<DesgloseStockFicha stock={filas} sucursales={sucursales} unidad="ud" exhibicion={exhibicion} presentaciones={[{ id: 7, nombre: 'Caja', factor_unidad_base: 2 }]} />));
  const texto = el.textContent;
  await act(async () => root.unmount());
  return texto;
}
describe('detalle de stock', () => {
  it('suma con signo todas las ubicaciones activas de Tienda y conserva virtuales', () => {
    expect(agruparStockFicha(stock, sucursales).map(g => g.total)).toEqual([7, 8, 4]);
  });
  it('separa el total del sistema del bloque de lugares sin duplicaciones', async () => {
    const texto = await render({ lugares: [] });
    for (const t of ['19 ud', '7 ud', '-3 ud', 'Saldo negativo', 'Virtual', 'Caja', 'D\u00f3nde est\u00e1 en la Tienda']) expect(texto).toContain(t);
    expect(texto.match(/Total Tienda/g)).toHaveLength(1);
    expect(texto).not.toContain('Exhibido en');
    expect(texto).not.toContain('no representa cantidades');
    expect(texto).toContain('Este producto no est\u00e1 ubicado en ning\u00fan mueble');
  });
  it('conserva el estado sin stock', async () => {
    expect(await render(null, [])).toContain('Sin stock');
  });
  it('replica códigos de una y dos caras', () => {
    expect(codigoExhibicion({ letra: 'B', caras: 1 }, { cara: 1, nivel: 5, ranura: 1 })).toBe('B-5-1');
    expect(codigoExhibicion({ letra: 'B', caras: 2 }, { cara: 2, nivel: 0, ranura: 8 })).toBe('B2-0-8');
  });
  it('propaga el error de lectura sin convertirlo en exhibición vacía', async () => {
    const q = { select: () => q, eq: () => q, order: () => q, range: async () => ({ error: new Error('RLS') }) };
    await expect(leerExhibicionProducto({ from: () => q }, 1)).rejects.toThrow('RLS');
  });
});
