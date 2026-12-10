// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AvisoVersionNueva from './AvisoVersionNueva';
import { BRECHA_MINIMA_MS, CADA_MS, leerVersionPublicada } from './hooks/useVersionNueva';
import { marcarTrabajo } from './lib/trabajoEnCurso';

const respuesta = (version) => Promise.resolve({ ok: true, json: () => Promise.resolve({ version }) });
let contenedor, root, pedir, recargar;
const boton = (t) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.includes(t));
const esperar = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
async function montar(version = 'nueva') {
  pedir = vi.fn(() => respuesta(version));
  await act(async () => { root.render(<AvisoVersionNueva opciones={{ actual: 'vieja', activo: true, pedir }} recargar={recargar} />); });
  await esperar();
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  recargar = vi.fn();
  contenedor = document.createElement('div'); document.body.append(contenedor); root = createRoot(contenedor);
});
afterEach(async () => {
  await act(async () => root.unmount());
  contenedor.remove();
  marcarTrabajo('prueba', false);
  vi.useRealTimers();
});

describe('aviso de versión nueva', () => {
  it('con la misma versión no muestra nada', async () => {
    await montar('vieja');
    expect(pedir).toHaveBeenCalledWith('/version.json', { cache: 'no-store' });
    expect(contenedor.textContent).toBe('');
  });

  it('con otra versión muestra la barra y «Actualizar» recarga', async () => {
    await montar();
    expect(contenedor.textContent).toContain('Hay una versión nueva de Almacén.');
    await act(async () => boton('Actualizar').click());
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it('nunca recarga sola y «Actualizar» se bloquea con trabajo en curso', async () => {
    await montar();
    await act(async () => marcarTrabajo('prueba', true));
    expect(boton('Actualizar').disabled).toBe(true);
    expect(contenedor.textContent).toContain('Termina lo que estás haciendo primero');
    await act(async () => marcarTrabajo('prueba', false));
    expect(boton('Actualizar').disabled).toBe(false);
    expect(recargar).not.toHaveBeenCalled();
  });

  it('«Más tarde» la oculta 30 minutos', async () => {
    await montar();
    await act(async () => boton('Más tarde').click());
    expect(contenedor.textContent).toBe('');
    await act(async () => { vi.advanceTimersByTime(29 * 60 * 1000); });
    expect(contenedor.textContent).toBe('');
    await act(async () => { vi.advanceTimersByTime(60 * 1000); });
    expect(contenedor.textContent).toContain('Hay una versión nueva');
  });

  it('revisa cada 5 minutos y al volver a la pestaña, con 15 s de brecha', async () => {
    await montar('vieja');
    expect(pedir).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(CADA_MS); });
    expect(pedir).toHaveBeenCalledTimes(2);
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(pedir).toHaveBeenCalledTimes(2);                // menos de 15 s desde la última
    await act(async () => { vi.advanceTimersByTime(BRECHA_MINIMA_MS); });
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(pedir).toHaveBeenCalledTimes(3);
  });
});

describe('leerVersionPublicada', () => {
  it('ignora errores de red y respuestas que no son la versión', async () => {
    expect(await leerVersionPublicada(() => Promise.reject(new Error('sin red')))).toBeNull();
    expect(await leerVersionPublicada(() => Promise.resolve({ ok: false }))).toBeNull();
    expect(await leerVersionPublicada(() => Promise.resolve({ ok: true, json: () => Promise.reject(new SyntaxError('html')) }))).toBeNull();
    expect(await leerVersionPublicada(() => respuesta('abc1234'))).toBe('abc1234');
  });
});
