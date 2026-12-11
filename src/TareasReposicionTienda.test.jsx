// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { AppNavContext } from './lib/appNavContext';
import { sugerenciaReposicionTarea } from './lib/tienda';
import './operaciones-movil.css';

const qa = vi.hoisted(() => ({ calls: [], role: 'reponedor', task: null }));
const mobileCss = readFileSync('src/operaciones-movil.css', 'utf8');
vi.mock('./supabaseClient', () => ({ supabase: { rpc: vi.fn(async (name, args) => {
  qa.calls.push({ name, args });
  if (name === 'tienda_tareas_listar') return { data: { tareas: qa.task ? [qa.task] : [], reposiciones_abiertas: [], indicadores: {} }, error: null };
  if (name === 'tienda_tarea_tomar') { qa.task = { ...qa.task, estado: 'TOMADA', tomada_por: 'r1', segundos_para_liberar: 900 }; return { data: null, error: null }; }
  if (name === 'tienda_tarea_actividad') return { data: null, error: null };
  if (name === 'tienda_tarea_contar') {
    const result = Number(args.p_cantidad) <= Number(qa.task.stock_tienda) ? 'confirmado' : 'diferencia';
    qa.task = { ...qa.task, estado: result === 'confirmado' ? 'CONFIRMADO' : 'DIFERENCIA', cantidad_contada: args.p_cantidad, stock_sistema: qa.task.stock_tienda };
    return { data: result, error: null };
  }
  if (name === 'tienda_tarea_pedir_reposicion') { qa.task = { ...qa.task, estado: 'PEDIDA', solicitud_traslado_id: 77 }; return { data: 77, error: null }; }
  return { data: null, error: null };
}) } }));
vi.mock('./lib/useSucursal', () => ({ useSucursal: () => ({ sucursalActivaId: 2, setSucursalActiva: vi.fn(), puedeElegir: true }) }));
import TareasReposicionTienda from './TareasReposicionTienda';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
const tarea = estado => ({ id: 5, producto_id: 4, nombre: 'Caja colores', sku: 'COL-4', unidad_base: 'unidad', estado,
  creada_en: new Date().toISOString(), tomada_por: estado === 'TOMADA' ? 'r1' : null, tomada_por_nombre: 'Rita',
  stock_tienda: 3, umbral: 10, minimo: 10, umbral_origen: 'por presentación: Caja x10', presentacion_nombre: 'Caja x10', presentacion_factor: 10,
  stock_almacen: 100, cantidad_contada: null, stock_sistema: null, reportada_en: null, lugar: 'A-0-1', edad_segundos: 60,
  ultima_actividad_en: new Date().toISOString(), segundos_para_liberar: 900 });
async function render(rol = 'reponedor') {
  await act(async () => root.render(<AppNavContext.Provider value={{ irAConteo: vi.fn() }}><div className="om-app"><TareasReposicionTienda usuario={{ id: 'r1', rol }} /></div></AppNavContext.Provider>));
}
const button = text => [...container.querySelectorAll('button')].find(b => b.textContent.includes(text));
beforeEach(() => {
  qa.calls = []; qa.task = tarea('DISPONIBLE');
  container = document.createElement('div'); container.style.width = '360px'; document.body.append(container); root = createRoot(container); window.innerWidth = 360;
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('Tareas de reposición en móvil', () => {
  it('toma, cuenta y crea el traslado sugerido en unidades base', async () => {
    await render();
    expect(container.textContent).toContain('Umbral: 10 (por presentación: Caja x10)');
    expect(mobileCss).toContain('overflow-wrap:anywhere');
    expect(mobileCss).toContain('.om-tareas .om-pedido{min-width:0;max-width:100%');
    expect(mobileCss).toContain('.om-tareas button{min-height:44px');
    await act(async () => button('Tomar').click());
    expect(container.textContent).toContain('Se libera en');
    const input = container.querySelector('input[type="number"]');
    await act(async () => { input.value = '0'; input.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => button('Enviar conteo').click());
    expect(container.textContent).toContain('Conteo confirmado');
    expect(container.textContent).toContain('Cantidad a pedir');
    expect(container.querySelector('input[type="number"]').value).toBe('20');
    await act(async () => button('Pedir reposición').click());
    expect(qa.calls.find(c => c.name === 'tienda_tarea_pedir_reposicion').args).toEqual({ p_tarea_id: 5, p_cantidad_base: 20 });
  });

  it('una diferencia no ofrece reposición y oculta el panel supervisor al reponedor', async () => {
    qa.task = tarea('TOMADA'); qa.task.tomada_por = 'r1';
    await render();
    const input = container.querySelector('input[type="number"]');
    await act(async () => { input.value = '5'; input.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => button('Enviar conteo').click());
    expect(qa.calls.find(c => c.name === 'tienda_tarea_contar').args.p_cantidad).toBe(5);
    expect(container.textContent).not.toContain('Pedir reposición');
    expect(container.textContent).not.toContain('Indicadores de tienda');
  });

  it('muestra la liberación manual en la bandeja de supervisión', async () => {
    qa.task = tarea('TOMADA'); qa.task.tomada_por = 'r1';
    await render('admin');
    expect(container.textContent).toContain('Tareas tomadas');
    expect(container.textContent).toContain('Liberar tarea');
  });

  it('respeta segundos del servidor, cuenta cada 30 s y no renueva por abrir la pantalla', async () => {
    vi.useFakeTimers();
    qa.task = { ...tarea('TOMADA'), segundos_para_liberar: 570 };
    await render();
    expect(container.textContent).toContain('Se libera en 10 min');
    expect(qa.calls.some(c => c.name === 'tienda_tarea_actividad')).toBe(false);
    await act(async () => vi.advanceTimersByTimeAsync(30000));
    expect(container.textContent).toContain('Se libera en 9 min');
    // Simula volver de una pestaña suspendida entre dos ticks del reloj local.
    vi.setSystemTime(Date.now() + 45000);
    qa.task = { ...qa.task, segundos_para_liberar: 120 };
    await act(async () => button('Actualizar').click());
    expect(container.textContent).toContain('Se libera en 2 min');
    const input = container.querySelector('input[type="number"]');
    await act(async () => input.dispatchEvent(new FocusEvent('focusin', { bubbles: true })));
    expect(qa.calls.filter(c => c.name === 'tienda_tarea_actividad')).toHaveLength(1);
    expect(container.textContent).toContain('Se libera en 15 min');
  });

  it('con cero segundos espera confirmación del servidor sin reiniciar a 15 minutos', async () => {
    vi.useFakeTimers();
    qa.task = { ...tarea('TOMADA'), segundos_para_liberar: 0 };
    await render();
    expect(container.textContent).toContain('Plazo de inactividad agotado.');
    expect(container.textContent).not.toContain('Se libera en 15 min');
  });

  it.each(['DISPONIBLE', 'TOMADA'])('avisa si una tarea propia se libera y pasa a %s', async estado => {
    vi.useFakeTimers();
    qa.task = { ...tarea('TOMADA'), segundos_para_liberar: 30 };
    await render();
    qa.task = { ...qa.task, estado, tomada_por: estado === 'TOMADA' ? 'r2' : null };
    await act(async () => vi.advanceTimersByTimeAsync(60000));
    expect(container.querySelector('[role="status"]').textContent).toContain('Tu tarea se liberó.');
    expect(container.textContent).not.toContain('Cantidad contada');
    expect(container.textContent).not.toContain('Se libera en');
  });
});

it('redondea sugerencias a presentación completa y limita al almacén', () => {
  expect(sugerenciaReposicionTarea({ umbral: 5, contado: 0, almacen: 99, factor: 1 })).toBe(10);
  expect(sugerenciaReposicionTarea({ umbral: 15, contado: 3, almacen: 37, factor: 10 })).toBe(30);
  expect(sugerenciaReposicionTarea({ umbral: 10, contado: 0, almacen: 9, factor: 10 })).toBe(0);
});
