// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('./supabaseClient', () => ({ supabase: { rpc: (...args) => mocks.rpc(...args) } }));
import MiMuebleTienda from './MiMuebleTienda';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockImplementation(async name => ({ data: name === 'tienda_mi_mueble' ? { turno: 'MANANA', muebles: [{ mueble_id: 2, nombre: 'Escolar A', productos: [{ producto_id: 8, nombre: 'Cuaderno', sku: 'C8', stock_piso: 3, umbral: 5, estado: 'Bajo', tarea_id: 14, tarea_estado: 'DISPONIBLE' }] }] } : name === 'tienda_reportar_no_hay' ? 14 : [], error: null }));
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

describe('Mi mueble móvil', () => {
  it('muestra mueble, estado y el total único compartido de PISO', async () => {
    await act(async () => root.render(<MiMuebleTienda />));
    expect(container.textContent).toContain('Escolar A');
    expect(container.textContent).toContain('Cuaderno');
    expect(container.textContent).toContain('Total Tienda · sistema: 3');
    expect(container.textContent).toContain('Bajo');
    expect(container.textContent).toContain('Abrir tarea');
  });
  it('el acceso No hay crea o recupera la tarea del producto asignado', async () => {
    await act(async () => root.render(<MiMuebleTienda />));
    await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === 'No hay').click());
    expect(mocks.rpc).toHaveBeenCalledWith('tienda_reportar_no_hay', { p_producto: 8 });
    expect(container.textContent).toContain('Faltante registrado como tarea #14.');
  });

  it('conserva texto y clases de color para cada estado y usa la flecha para volver', async () => {
    const estados = ['OK', 'Bajo', 'Agotado', 'Sin dato', 'Otro'];
    mocks.rpc.mockImplementation(async name => ({
      data: name === 'tienda_mi_mueble' ? {
        muebles: [{ mueble_id: 2, nombre: 'A', productos: estados.map((estado, producto_id) => ({
          producto_id, nombre: `Producto ${producto_id}`, estado,
        })) }],
      } : [],
    }));
    const onVolver = vi.fn();
    await act(async () => root.render(<MiMuebleTienda onVolver={onVolver} />));
    expect([...container.querySelectorAll('.om-badge')].map(chip => chip.textContent)).toEqual(estados);
    expect([...container.querySelectorAll('.om-badge')].map(chip => chip.className)).toEqual([
      'om-badge om-estado-ok', 'om-badge om-estado-bajo', 'om-badge om-estado-agotado',
      'om-badge om-estado-sin-dato', 'om-badge om-estado-sin-dato',
    ]);
    const back = container.querySelector('button[aria-label="Volver a operaciones"]');
    expect(back.classList.contains('om-back')).toBe(true);
    expect(back.querySelector('svg')).toBeTruthy();
    await act(async () => back.click());
    expect(onVolver).toHaveBeenCalledOnce();
  });

  it('abre la tarea registrada desde No hay', async () => {
    let tareaId = null;
    mocks.rpc.mockImplementation(async name => {
      if (name === 'tienda_reportar_no_hay') tareaId = 14;
      return { data: name === 'tienda_mi_mueble' ? {
        muebles: [{ mueble_id: 2, nombre: 'A', productos: [{
          producto_id: 8, nombre: 'Cuaderno', estado: 'Agotado', tarea_id: tareaId,
        }] }],
      } : name === 'tienda_reportar_no_hay' ? tareaId : [] };
    });
    const onAbrirTarea = vi.fn();
    await act(async () => root.render(<MiMuebleTienda onAbrirTarea={onAbrirTarea} />));
    expect(container.textContent).not.toContain('Abrir tarea');
    await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === 'No hay').click());
    expect(mocks.rpc).toHaveBeenCalledWith('tienda_reportar_no_hay', { p_producto: 8 });
    await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === 'Abrir tarea').click());
    expect(onAbrirTarea).toHaveBeenCalledOnce();
  });

  it('toma un conteo, exige todas las capturas y envía cantidades incluyendo cero', async () => {
    let estado = 'PENDIENTE';
    mocks.rpc.mockImplementation(async name => {
      if (name === 'tienda_conteo_ciclico_tomar') estado = 'TOMADO';
      if (name === 'tienda_conteo_ciclico_enviar') estado = 'COMPLETADO';
      return { data: name === 'tienda_mi_mueble' ? { muebles: [] } :
        name === 'tienda_conteo_ciclico_listar' ? [{
          id: 3, nombre: 'Conteo A', estado,
          productos: [{ asignacion_id: 8, producto_id: 8, nombre: 'Cuaderno' }, { asignacion_id: 9, producto_id: 9, nombre: 'Lápiz' }],
        }] : null };
    });
    const button = text => [...container.querySelectorAll('button')].find(b => b.textContent === text);
    await act(async () => root.render(<MiMuebleTienda />));
    await act(async () => button('Tomar conteo').click());
    expect(mocks.rpc).toHaveBeenCalledWith('tienda_conteo_ciclico_tomar', { p_id: 3 });
    expect(button('Enviar conteo').disabled).toBe(true);
    const inputs = container.querySelectorAll('input');
    const capturar = async (input, value) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await capturar(inputs[0], '0');
    expect(button('Enviar conteo').disabled).toBe(true);
    await capturar(inputs[1], '12');
    expect(button('Enviar conteo').disabled).toBe(false);
    await act(async () => button('Enviar conteo').click());
    expect(mocks.rpc).toHaveBeenCalledWith('tienda_conteo_ciclico_enviar', {
      p_id: 3, p_productos: [{ asignacion_id: 8, cantidad: 0 }, { asignacion_id: 9, cantidad: 12 }],
    });
    expect(container.textContent).toContain('Conteo guardado. Revisa el total contado para confirmar diferencias.');
    expect(container.querySelectorAll('input')).toHaveLength(0);
  });

  it('explica cuando no hay asignaciones ni turno actual', async () => {
    mocks.rpc.mockResolvedValue({ data: null });
    await act(async () => root.render(<MiMuebleTienda />));
    expect(container.textContent).toContain('No hay muebles asignados para el turno actual.');
    expect(container.textContent).toContain('Fuera del horario de turno');
    expect(container.textContent).not.toContain('Conteos programados');
  });

  it('explica cuando un mueble no tiene productos exhibidos', async () => {
    mocks.rpc.mockImplementation(async name => ({ data: name === 'tienda_mi_mueble'
      ? { muebles: [{ mueble_id: 1, nombre: 'Vacío', productos: [] }] } : [] }));
    await act(async () => root.render(<MiMuebleTienda />));
    expect(container.textContent).toContain('Este mueble no tiene productos exhibidos.');
    expect(container.querySelectorAll('article')).toHaveLength(0);
  });
});
