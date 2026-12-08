// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./supabaseClient', () => ({
  supabase: {
    rpc: (nombre) => {
      const data = nombre === 'gemelo_almacenes'
        ? { sucursal_id: 1, por_ubicar: { ubicacion_id: 58, cajas: 3 }, almacenes: [{ id: 1, codigo: 'HUECO', estado: 'activo', muebles: 0, ranuras: 0, ocupadas: 0, cajas: 0, pendientes: 0 }] }
        : nombre === 'gemelo_zona' ? { id: 1, codigo: 'HUECO', estado: 'activo', muebles: [] } : [];
      return Promise.resolve({ data, error: null });
    },
  },
}));
const usuario = { id: 'u1', nombre: 'Ana', rol: 'admin', activo: true };
vi.mock('./lib/useAuth', () => ({
  useAuth: () => ({ cargando: false, usuario, signOut: vi.fn() }),
  useUsuarioActual: () => usuario,
}));
vi.mock('./lib/useSucursal', () => ({
  useSucursal: () => ({ sucursales: [{ id: 1, nombre: 'Central' }], sucursalActivaId: 1, setSucursalActiva: vi.fn(), puedeElegir: true, nombreSucursal: () => 'Central' }),
}));
vi.mock('./InventarioApp', () => ({ default: () => <p>PANTALLA-ESTADO</p> }));
vi.mock('./HistorialApp', () => ({ default: () => <p>PANTALLA-HISTORIAL</p> }));
import App from './App';

const OCULTAR = 'Ocultar el menú lateral de Almacén';
const MOSTRAR = 'Mostrar de nuevo el menú lateral de Almacén';
let root, contenedor;

const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const boton = (texto) => [...document.body.querySelectorAll('button')]
  .find((b) => b.getAttribute('aria-label') === texto || b.textContent.trim() === texto);
async function pulsar(texto) {
  expect(boton(texto), `no se encontró ${texto}`).toBeTruthy();
  await act(async () => { boton(texto).click(); });
  await esperar();
}
async function escape(destino = document.body) {
  await act(async () => { destino.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
}
async function abrirApp() {
  await act(async () => { root.render(<MemoryRouter><App /></MemoryRouter>); });
  await esperar();
}
const abrirGemelo = async () => { await abrirApp(); await pulsar('Gemelo digital'); };

const barraSuperior = () => contenedor.querySelector('.glass-topbar');
const menu = () => contenedor.querySelector('.glass-sidebar');
const sinMenu = () => {
  expect(barraSuperior()).toBeNull();
  expect(contenedor.querySelector('select[aria-label="Sucursal activa"]')).toBeNull();
  expect(menu().hasAttribute('inert')).toBe(true);
  expect(contenedor.querySelector('.glass-app').classList.contains('is-completa')).toBe(true);
};
const conMenu = () => {
  expect(barraSuperior()).toBeTruthy();
  expect(menu().hasAttribute('inert')).toBe(false);
  expect(contenedor.querySelector('.glass-app').classList.contains('is-completa')).toBe(false);
};

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = vi.fn();
  window.localStorage.clear();
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; vi.restoreAllMocks(); });

describe('Gemelo digital en pantalla completa', () => {
  it('oculta menú y barra superior solo en el gemelo', async () => {
    await abrirApp();
    conMenu();
    await pulsar('Gemelo digital');
    sinMenu();
    await pulsar('Historial'); // cambiar de pestaña desmonta el gemelo
    conMenu();
    expect(contenedor.textContent).toContain('PANTALLA-HISTORIAL');
  });

  it('«Salir de pantalla completa» muestra el menú sin salir del gemelo y el botón cambia', async () => {
    await abrirGemelo();
    expect(boton(MOSTRAR).textContent).toBe('Salir de pantalla completa');
    await pulsar(MOSTRAR);
    conMenu();
    expect(contenedor.textContent).toContain('Gemelo digital · Almacén');
    expect(boton(OCULTAR).textContent).toBe('Pantalla completa');
    expect(boton('Almacén')).toBeUndefined();
    expect(window.localStorage.getItem('gemelo.pantallaCompleta')).toBe('0');
    await pulsar(OCULTAR);
    sinMenu();
    expect(window.localStorage.getItem('gemelo.pantallaCompleta')).toBe('1');
  });

  it('Esc sale solo sin diálogo abierto y sin un campo enfocado', async () => {
    await abrirGemelo();
    await escape(contenedor.querySelector('input[aria-label="Buscar producto"]'));
    sinMenu();

    await pulsar('Por ubicar: 3 cajas');
    expect(document.querySelector('dialog[open]')).toBeTruthy();
    await escape();
    sinMenu();
    await pulsar('Cerrar');

    await escape();
    conMenu();
    expect(window.localStorage.getItem('gemelo.pantallaCompleta')).toBe('0');
  });

  it('«← Almacén» vuelve a la pestaña anterior con el menú, sin cambiar la preferencia', async () => {
    await abrirApp();
    await pulsar('Historial');
    await pulsar('Gemelo digital');
    await pulsar('Almacén');
    conMenu();
    expect(contenedor.textContent).toContain('PANTALLA-HISTORIAL');
    await pulsar('Gemelo digital');
    sinMenu();
  });

  it('sin pestaña anterior, «← Almacén» va a Estado', async () => {
    window.history.replaceState(null, '', '/?tab=gemelo');
    await abrirApp();
    await pulsar('Almacén');
    conMenu();
    expect(contenedor.textContent).toContain('PANTALLA-ESTADO');
    window.history.replaceState(null, '', '/');
  });

  it('respeta la preferencia guardada de no ocultar el menú', async () => {
    window.localStorage.setItem('gemelo.pantallaCompleta', '0');
    await abrirGemelo();
    conMenu();
    expect(boton(OCULTAR)).toBeTruthy();
  });

  it('sigue funcionando si localStorage falla', async () => {
    vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); });
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    await abrirGemelo();
    sinMenu();
    await pulsar(MOSTRAR);
    conMenu();
  });
});
