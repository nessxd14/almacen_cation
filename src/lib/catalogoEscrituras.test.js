import { describe, expect, it, vi } from 'vitest';
import { alEscribirCatalogo, esEscrituraCatalogo, fetchConAvisoCatalogo } from './catalogoEscrituras';

const URL_BASE = 'https://x.supabase.co/rest/v1';

describe('esEscrituraCatalogo', () => {
  it.each([
    [`${URL_BASE}/producto?id=eq.3`, 'PATCH', true],
    [`${URL_BASE}/presentacion`, 'POST', true],
    [`${URL_BASE}/identificador?id=eq.1`, 'DELETE', true],
    [`${URL_BASE}/ubicacion?id=in.(1,2)`, 'PATCH', true],
    [`${URL_BASE}/rpc/homologacion_guardar`, 'POST', true],
    [`${URL_BASE}/rpc/promover_huerfano`, 'POST', true],
    [`${URL_BASE}/producto?select=id`, 'GET', false],
    [`${URL_BASE}/producto_sucursal`, 'PATCH', false],
    [`${URL_BASE}/rpc/catalogo_version`, 'POST', false],
    [`${URL_BASE}/rpc/registrar_entrada`, 'POST', false],
    ['https://x.supabase.co/storage/v1/object/producto', 'POST', false],
  ])('%s %s -> %s', (url, metodo, esperado) => {
    expect(esEscrituraCatalogo(url, metodo)).toBe(esperado);
  });
});

describe('fetchConAvisoCatalogo', () => {
  it('notifies only after a successful catalog write', async () => {
    const oyente = vi.fn();
    alEscribirCatalogo(oyente);
    const ok = fetchConAvisoCatalogo(async () => ({ ok: true }));
    const falla = fetchConAvisoCatalogo(async () => ({ ok: false }));
    await ok(`${URL_BASE}/producto?id=eq.1`, { method: 'PATCH' });
    await falla(`${URL_BASE}/producto?id=eq.1`, { method: 'PATCH' });
    await ok(`${URL_BASE}/producto?select=id`, { method: 'GET' });
    expect(oyente).toHaveBeenCalledTimes(1);
    alEscribirCatalogo(null);
  });
});
