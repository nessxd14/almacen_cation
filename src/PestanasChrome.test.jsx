// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PestanasChrome, { PanelPestana } from './PestanasChrome';
import { usePestanas } from './lib/usePestanas';

const IDS = ['uno', 'dos', 'tres'];

function Demo() {
  const tabs = usePestanas(IDS);
  const panel = { activa: tabs.activa, direccion: tabs.direccion };
  return (
    <>
      <PestanasChrome activa={tabs.activa} onCambiar={tabs.cambiar}
        pestanas={IDS.map(id => ({ id, label: id, labelCompleto: `Pestaña ${id}`, error: tabs.error?.pestana === id }))} />
      <PanelPestana id="uno" {...panel}><input id="campo-uno" /></PanelPestana>
      <PanelPestana id="dos" {...panel}>dos</PanelPestana>
      <PanelPestana id="tres" {...panel}><input id="campo-tres" /></PanelPestana>
      <button type="button" id="fallar" onClick={() => tabs.marcarError('tres', 'campo-tres')}>fallar</button>
    </>
  );
}

let contenedor, root;
const tab = (i) => contenedor.querySelectorAll('[role="tab"]')[i];
const seleccionada = () => [...contenedor.querySelectorAll('[role="tab"]')].findIndex(t => t.getAttribute('aria-selected') === 'true');
const panelVisible = () => contenedor.querySelector('[role="tabpanel"]:not([hidden])');
async function tecla(key) {
  await act(async () => { tab(seleccionada()).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
}
const montar = () => act(async () => { root.render(<Demo />); });

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  contenedor = document.createElement('div'); document.body.append(contenedor); root = createRoot(contenedor);
});
afterEach(async () => { await act(async () => root.unmount()); contenedor.remove(); vi.unstubAllGlobals(); });

describe('PestanasChrome', () => {
  it('flechas, Home y End mueven la selección y el foco', async () => {
    await montar();
    expect(seleccionada()).toBe(0);
    await tecla('ArrowRight');
    expect(seleccionada()).toBe(1);
    expect(document.activeElement).toBe(tab(1));
    await tecla('End');
    expect(seleccionada()).toBe(2);
    await tecla('ArrowRight');
    expect(seleccionada()).toBe(0);
    await tecla('ArrowLeft');
    expect(seleccionada()).toBe(2);
    await tecla('Home');
    expect(seleccionada()).toBe(0);
  });

  it('enlaza pestaña y panel, y entra por el lado correcto', async () => {
    await montar();
    expect(tab(0).getAttribute('aria-controls')).toBe(panelVisible().id);
    expect(tab(0).title).toBe('Pestaña uno');
    await act(async () => { tab(2).click(); });
    expect(panelVisible().className).toContain('pc-desde-derecha');
    await act(async () => { tab(0).click(); });
    expect(panelVisible().className).toContain('pc-desde-izquierda');
  });

  it('los paneles ocultos conservan lo escrito', async () => {
    await montar();
    contenedor.querySelector('#campo-uno').value = 'hola';
    await act(async () => { tab(1).click(); });
    await act(async () => { tab(0).click(); });
    expect(contenedor.querySelector('#campo-uno').value).toBe('hola');
  });

  it('un error salta a su pestaña, la marca y enfoca el campo', async () => {
    await montar();
    await act(async () => { contenedor.querySelector('#fallar').click(); });
    expect(seleccionada()).toBe(2);
    expect(tab(2).querySelector('[aria-label="Hay un error"]')).not.toBeNull();
    expect(document.activeElement.id).toBe('campo-tres');
  });

  it('con movimiento reducido marca la clase sin transiciones', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    await montar();
    expect(contenedor.querySelector('.pc-banda').classList.contains('pc-sin-movimiento')).toBe(true);
  });
});
