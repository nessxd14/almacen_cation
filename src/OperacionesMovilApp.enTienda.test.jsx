// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./lib/useAuth', () => ({ useAuth: () => ({ usuario: { id: 'u1', nombre: 'Rita', rol: 'reponedor', sucursalId: 2 }, signOut: vi.fn() }) }));
vi.mock('./lib/useSucursal', () => ({ useSucursal: () => ({ sucursales: [{ id: 2, nombre: 'Tienda', tipo: 'fisica' }], sucursalActivaId: 2, puedeElegir: false, cargando: false, error: '', reintentarSucursales: vi.fn() }) }));
vi.mock('./lib/trasladosPiso', () => ({ horaCorta: () => '', listarTrasladosPiso: async () => ({ traslados: [], sucursalId: 2 }), seccionesTrasladosPiso: () => ({ listo: [], todavia: [] }), MENSAJE_NO_TRASLADO: 'QR inválido' }));
vi.mock('./supabaseClient', () => ({ supabase: { rpc: async name => ({ data: name === 'tienda_gemelo' ? { muebles: [] } : [], error: null }) } }));
import OperacionesMovilApp from './OperacionesMovilApp';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
beforeEach(() => { container = document.createElement('div'); container.style.width = '360px'; document.body.append(container); root = createRoot(container); window.innerWidth = 360; });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

describe('/operaciones · En tienda', () => {
  it('permite al reponedor abrir la sección desde un teléfono', async () => {
    await act(async () => root.render(<MemoryRouter initialEntries={['/operaciones']}><OperacionesMovilApp /></MemoryRouter>));
    expect(container.textContent).toContain('Retirar material');
    const acceso = [...container.querySelectorAll('button')].find(b => b.textContent.includes('En tienda'));
    expect(acceso).toBeTruthy();
    await act(async () => acceso.click());
    expect(container.textContent).toContain('Encontré un producto aquí');
    expect(container.querySelector('.om-en-tienda')).toBeTruthy();
    expect(container.querySelectorAll('button[aria-label="Volver a operaciones"]')).toHaveLength(1);
    expect(container.querySelector('.om-en-tienda h1').textContent).toBe('En tienda');
  });
});
