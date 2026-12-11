// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpcs: [], pending: [], history: [], totalPending: 0, porValidar: [], totalPorValidar: 0, search: null, failReport: false }));
vi.mock('./supabaseClient', () => {
  return { supabase: { rpc: vi.fn(async (name, args) => {
  mocks.rpcs.push({ name, args });
  if (name === 'tienda_gemelo') return { data: { muebles: [{ id: 10, letra: 'A', nombre: 'Estante A', caras: 1, lados: [{ cara: 1, niveles: [{ nivel: 0, ranuras: [{ id: 100, ranura: 1, codigo: 'A-0-1', productos: [] }] }] }] }] }, error: null };
  if (name === 'tienda_reportes_pendientes') return { data: { pendientes: mocks.pending, total_pendientes: mocks.totalPending || mocks.pending.length, historial: mocks.history }, error: null };
  if (name === 'tienda_por_validar') return { data: { items: mocks.porValidar, total: mocks.totalPorValidar || mocks.porValidar.length }, error: null };
  if (name === 'tienda_buscar_productos') return { data: mocks.search ? mocks.search() : Array.from({ length: 20 }, (_, i) => ({ id: i + 1, nombre: `Producto ${i + 1}`, sku: `SKU-${i + 1}`, estado_tienda: i === 1 ? 'exhibido' : i === 2 ? 'reporte_pendiente' : 'libre', lugares: ['A-0-1'] })), error: null };
  if (name === 'tienda_reportar_encontrado' && mocks.failReport) return { data: null, error: { message: 'Ya existe un reporte pendiente para ese producto.' } };
  if (name === 'tienda_resolver_reporte') { mocks.pending = []; return { data: null, error: null }; }
  return { data: null, error: null };
  }) } };
});
import EnTienda from './EnTienda';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
const usuario = rol => ({ id: 'user-1', nombre: 'Equipo', rol });
async function render(rol = 'reponedor') {
  await act(async () => root.render(<EnTienda usuario={usuario(rol)} />));
}
async function buscar() {
  const input = container.querySelector('input[placeholder="Escribe al menos 2 caracteres"]');
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'co'); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); });
  await act(async () => new Promise(resolve => setTimeout(resolve, 220)));
}
beforeEach(() => { mocks.rpcs = []; mocks.pending = []; mocks.history = []; mocks.porValidar = []; mocks.totalPorValidar = 0; mocks.totalPending = 0; mocks.search = null; mocks.failReport = false; container = document.createElement('div'); container.style.width = '360px'; document.body.append(container); root = createRoot(container); window.innerWidth = 360; });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

describe('En tienda móvil', () => {
  it('muestra el inicio al reponedor y limita la búsqueda a 20 desde dos caracteres', async () => {
    await render();
    expect(container.textContent).toContain('Encontré un producto aquí');
    expect(container.textContent).toContain('Por validar');
    expect(container.textContent).toContain('al menos 2 caracteres');
    expect(container.querySelectorAll('button').length).toBeLessThan(35);
    await buscar();
    expect(mocks.rpcs.some(x => x.name === 'tienda_buscar_productos' && x.args.p_texto === 'co')).toBe(true);
    expect(container.querySelectorAll('.om-en-tienda-resultado')).toHaveLength(20);
    expect(container.querySelectorAll('.om-en-tienda-resultado:disabled')).toHaveLength(2);
    expect(container.textContent).toContain('Exhibido · A-0-1');
    expect(container.textContent).toContain('Reporte pendiente');
  });

  it('oculta aprobación al reponedor; el formulario exige lugar y bloquea duplicados', async () => {
    mocks.pending = [{ id: 8, producto_id: 1, producto_nombre: 'Producto pendiente', sku: 'SKU-1', ranura_id: 100, mueble_id: null, lugar: 'A-0-1', estado: 'Pendiente' }];
    await render();
    expect(container.textContent).not.toContain('Aprobar');
    expect(container.textContent).toContain('Producto pendiente');
    await buscar();
    await act(async () => container.querySelector('.om-en-tienda-resultado:not(:disabled)')?.click());
    expect(container.querySelectorAll('.om-en-tienda-resultado')).toHaveLength(0);
    expect(container.textContent).toContain('Cambiar');
    const form = container.querySelector('form');
    await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(container.textContent).toContain('al menos un mueble');
    await act(async () => { const select = container.querySelector('select'); select.value = '10'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    mocks.failReport = true;
    await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(container.textContent).toContain('Ya existe un reporte pendiente');
  });

  it('abre el formulario desde Por validar con el producto preseleccionado', async () => {
    mocks.porValidar = [{ producto_id: 44, nombre: 'Producto PISO', sku: 'PISO-44', cantidad: 3 }];
    mocks.totalPorValidar = 130;
    await render();
    await act(async () => container.querySelector('.om-en-tienda-inconsistencia button').click());
    expect(container.querySelector('.om-en-tienda-form')).toBeTruthy();
    expect(container.querySelector('.om-en-tienda-seleccion').textContent).toContain('Producto PISO');
    expect(container.textContent).toContain('Mostrando 1 de 130');
    expect(container.textContent).toContain('Ver más');
  });

  it('muestra Buscando mientras la búsqueda sigue en vuelo', async () => {
    let termina;
    mocks.search = () => new Promise(resolve => { termina = resolve; });
    await render();
    const buscador = container.querySelector('input[placeholder="Escribe al menos 2 caracteres"]');
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(buscador, 'co'); buscador.dispatchEvent(new Event('input', { bubbles: true })); buscador.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => new Promise(resolve => setTimeout(resolve, 220)));
    expect(container.textContent).toContain('Buscando…');
    await act(async () => termina([]));
    expect(container.textContent).toContain('No encontramos productos.');
  });

  it('muestra un solo botón de volver cuando se proporciona onVolver', async () => {
    await act(async () => root.render(<EnTienda usuario={usuario('reponedor')} onVolver={() => {}} />));
    expect(container.querySelectorAll('button[aria-label="Volver a operaciones"]')).toHaveLength(1);
    expect(container.textContent).toContain('En tienda');
  });

  it.each(['almacenero', 'gerente', 'admin'])('%s puede aprobar y el reporte sale de Por validar', async rol => {
    mocks.pending = [{ id: 8, producto_id: 1, producto_nombre: 'Producto 1', sku: 'SKU-1', ranura_id: 100, mueble_id: null, lugar: 'A-0-1', estado: 'Pendiente' }];
    await render(rol);
    expect(container.textContent).toContain('Aprobar');
    expect(container.textContent).toContain('Rechazar');
    await act(async () => container.querySelector('button.om-primary').click());
    expect(mocks.rpcs.some(x => x.name === 'tienda_resolver_reporte' && x.args.p_accion === 'aprobar')).toBe(true);
    expect(container.textContent).not.toContain('Producto 1');
  });

  it('permite rechazar con motivo opcional', async () => {
    mocks.pending = [{ id: 9, producto_id: 1, producto_nombre: 'Producto pendiente', sku: 'SKU-1', ranura_id: 100, mueble_id: null, lugar: 'A-0-1', estado: 'Pendiente' }];
    await render('gerente');
    const motivo = container.querySelector('input[maxlength="500"]');
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(motivo, 'No corresponde'); motivo.dispatchEvent(new Event('input', { bubbles: true })); motivo.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent.includes('Rechazar')).click());
    const llamada = mocks.rpcs.find(x => x.name === 'tienda_resolver_reporte');
    expect(llamada.args.p_accion).toBe('rechazar');
    expect(llamada.args.p_motivo).toBe('No corresponde');
  });
});
