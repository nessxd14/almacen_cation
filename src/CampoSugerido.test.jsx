// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import CampoSugerido from './CampoSugerido';

function Demo({ inicial = '', estado }) {
  const [valor, setValor] = useState(inicial);
  const [descartada, setDescartada] = useState(false);
  return (
    <CampoSugerido value={valor} estado={estado}
      sugerencia={descartada ? null : { valor: 'MOCHILA ESCOLAR', origen: 'regla' }}
      onAceptar={setValor} onDescartar={() => setDescartada(true)}>
      {(props) => <input value={valor} onChange={e => setValor(e.target.value)} {...props} />}
    </CampoSugerido>
  );
}

let contenedor, root;
const input = () => contenedor.querySelector('input');
const montar = (props) => act(async () => { root.render(<Demo {...props} />); });
async function tecla(key) {
  const evento = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  await act(async () => { input().dispatchEvent(evento); });
  return evento;
}
async function escribir(valor) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input(), valor);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  contenedor = document.createElement('div'); document.body.append(contenedor); root = createRoot(contenedor);
});
afterEach(async () => { await act(async () => root.unmount()); contenedor.remove(); });

describe('CampoSugerido', () => {
  it('campo vacío: valor fantasma, Tab lo acepta una sola vez', async () => {
    await montar();
    expect(input().placeholder).toBe('MOCHILA ESCOLAR');
    expect((await tecla('Tab')).defaultPrevented).toBe(true);
    expect(input().value).toBe('MOCHILA ESCOLAR');
    expect((await tecla('Tab')).defaultPrevented).toBe(false);
  });

  it('con texto: fila «Sugerido» que se acepta con clic', async () => {
    await montar({ inicial: 'mochila' });
    expect(contenedor.textContent).toContain('SugeridoMOCHILA ESCOLARTabusar');
    await act(async () => { contenedor.querySelector('.cs-fila').click(); });
    expect(input().value).toBe('MOCHILA ESCOLAR');
    expect(contenedor.querySelector('.cs-fila')).toBeNull();
  });

  it('escribir descarta y Tab vuelve a moverse normal', async () => {
    await montar({ inicial: 'mochila' });
    await escribir('mochila roja');
    expect(contenedor.querySelector('.cs-fila')).toBeNull();
    expect((await tecla('Tab')).defaultPrevented).toBe(false);
    await escribir('mochila');
    expect(contenedor.querySelector('.cs-fila')).toBeNull();
  });

  it('Esc descarta sin tocar el texto', async () => {
    await montar({ inicial: 'mochila' });
    await tecla('Escape');
    expect(contenedor.querySelector('.cs-fila')).toBeNull();
    expect(input().value).toBe('mochila');
  });

  it('cargando y sin conexión', async () => {
    await montar({ estado: 'cargando' });
    expect(contenedor.textContent).toContain('Buscando…');
    await montar({ estado: 'error' });
    expect(contenedor.textContent).toContain('Sin sugerencias por ahora. Podés seguir cargando como siempre.');
  });
});
