// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../supabaseClient', () => ({ supabase: { rpc: (...args) => mocks.rpc(...args) } }));
import AsignacionesTienda from './AsignacionesTienda';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockImplementation(async name => ({ data: name === 'tienda_asignacion_catalogo' ? { muebles: [{ id: 1, nombre: 'Mueble A', asignados: false }], sectores: [], reponedores: [{ id: 'u1', nombre: 'Rita' }], asignaciones: [] } : [], error: null }));
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

describe('supervisión de asignaciones', () => {
  it('presenta la edición por fecha/turno y marca muebles sin cobertura', async () => {
    await act(async () => root.render(<AsignacionesTienda onCerrar={vi.fn()} />));
    expect(container.textContent).toContain('Sectores y asignaciones');
    expect(container.textContent).toContain('Sin cobertura');
    expect(container.querySelector('input[type="date"]')).toBeTruthy();
    expect(container.querySelector('select[aria-label="Reponedor"]')).toBeTruthy();
    expect(container.textContent).toContain('Copiar plantilla semanal a esta fecha');
  });

  it('crea un sector con los muebles elegidos y vuelve a cargar el catálogo', async () => {
    await act(async () => root.render(<AsignacionesTienda onCerrar={vi.fn()} />));
    const input = container.querySelector('input[aria-label="Nombre del sector"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Escolar');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      container.querySelector('input[type="checkbox"]').click();
    });
    await act(async () => container.querySelector('form').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    ));
    expect(mocks.rpc).toHaveBeenCalledWith('tienda_sector_guardar', {
      p_id: null, p_nombre: 'Escolar', p_muebles: [1],
    });
    expect(input.value).toBe('');
    expect(mocks.rpc.mock.calls.filter(([name]) => name === 'tienda_asignacion_catalogo')).toHaveLength(2);
  });

  it.each(['m:1', 's:2'])('asigna reponedor al destino %s y puede guardar plantilla', async destino => {
    mocks.rpc.mockImplementation(async name => ({ data: name === 'tienda_asignacion_catalogo' ? {
      muebles: [{ id: 1, nombre: 'Mueble A' }], sectores: [{ id: 2, nombre: 'Escolar', muebles: [1] }],
      reponedores: [{ id: 'u1', nombre: 'Rita' }], asignaciones: [],
    } : [] }));
    await act(async () => root.render(<AsignacionesTienda onCerrar={vi.fn()} />));
    const fecha = container.querySelector('input[type="date"]').value;
    await act(async () => {
      for (const [label, value] of [['Reponedor', 'u1'], ['Sector o mueble', destino]]) {
        const select = container.querySelector(`select[aria-label="${label}"]`);
        select.value = value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
      container.querySelectorAll('input[type="checkbox"]')[1].click();
    });
    await act(async () => container.querySelectorAll('form')[1].dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    ));
    const target = { p_sector: destino === 's:2' ? 2 : null, p_mueble: destino === 'm:1' ? 1 : null };
    expect(mocks.rpc).toHaveBeenCalledWith('tienda_asignacion_guardar', {
      p_reponedor: 'u1', p_fecha: fecha, p_turno: 'MANANA', ...target,
    });
    expect(mocks.rpc).toHaveBeenCalledWith('tienda_asignacion_plantilla_guardar', {
      p_dia: new Date(`${fecha}T12:00:00`).getDay(), p_turno: 'MANANA', p_reponedor: 'u1', ...target,
    });
  });

  it('aplica la plantilla al turno elegido y actualiza la cobertura', async () => {
    let aplicado = false;
    mocks.rpc.mockImplementation(async name => {
      if (name === 'tienda_asignacion_plantilla_aplicar') aplicado = true;
      return { data: name === 'tienda_asignacion_catalogo' ? {
        muebles: [{ id: 1, nombre: 'Mueble A', asignados: aplicado ? 'Rita' : null }],
        sectores: [], reponedores: [], asignaciones: [],
      } : [] };
    });
    await act(async () => root.render(<AsignacionesTienda onCerrar={vi.fn()} />));
    expect(container.textContent).toContain('Mueble A · Sin cobertura');
    const fecha = container.querySelector('input[type="date"]').value;
    await act(async () => [...container.querySelectorAll('button')].find(b =>
      b.textContent.includes('Copiar plantilla')
    ).click());
    expect(mocks.rpc).toHaveBeenCalledWith('tienda_asignacion_plantilla_aplicar', {
      p_fecha: fecha, p_turno: 'MANANA',
    });
    expect(container.textContent).toContain('Mueble A · Asignado');
    expect(container.textContent).not.toContain('Sin cobertura');
  });

  it('identifica la cobertura pendiente y permite salir con la flecha', async () => {
    const onCerrar = vi.fn();
    await act(async () => root.render(<AsignacionesTienda onCerrar={onCerrar} />));
    const pendiente = container.querySelector('li.bg-amber-50');
    expect(pendiente.textContent).toContain('Mueble A · Sin cobertura');
    const back = container.querySelector('.om-back[aria-label="Volver a operaciones"]');
    expect(back.querySelector('svg')).toBeTruthy();
    await act(async () => back.click());
    expect(onCerrar).toHaveBeenCalledOnce();
  });
});
