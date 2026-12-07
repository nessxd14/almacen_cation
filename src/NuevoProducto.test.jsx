// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NuevoProducto from './NuevoProducto';

const sim = vi.hoisted(() => ({ rol: 'admin', inserts: [], errorFoto: null, subidas: [], parecidos: [], errorParecidos: null }));

vi.mock('./supabaseClient', () => {
  const from = (tabla) => {
    let insertado = null;
    const q = {
      select: () => q, eq: () => q, in: () => q, order: () => q, delete: () => q,
      insert: (datos) => { insertado = datos; sim.inserts.push({ tabla, datos }); return q; },
      single: () => q,
      then: (ok, mal) => {
        let data = [];
        if (insertado && !Array.isArray(insertado)) data = { id: tabla === 'producto' ? 77 : 5 };
        else if (insertado) data = null;
        else if (tabla === 'libro_categoria') data = [{ id: 3, nombre: 'Escolares' }, { id: 6, nombre: 'Novelas' }];
        return Promise.resolve({ data, error: null }).then(ok, mal);
      },
    };
    return q;
  };
  const rpc = async (nombre) => (nombre === 'productos_parecidos'
    ? { data: sim.parecidos, error: sim.errorParecidos }
    : { data: null, error: null });
  return { supabase: { from, rpc } };
});
vi.mock('./lib/useAuth', () => ({ useUsuarioActual: () => ({ id: 'qa', nombre: 'QA', rol: sim.rol }) }));
vi.mock('./lib/useSucursal', () => ({ useSucursal: () => ({ sucursales: [{ id: 1, tipo: 'fisica', nombre: 'Almacén Central' }, { id: 2, tipo: 'fisica', nombre: 'Tienda' }], nombreSucursal: () => '' }) }));
vi.mock('./lib/operaciones', () => ({
  ejecutarOperacion: vi.fn(async () => ({ error: null })),
  asegurarAsignacion: vi.fn(async () => {}),
  labelUbicacion: (u) => `U${u.id}`,
}));
vi.mock('./lib/imagenProducto', () => ({
  tipoImagenValido: () => true,
  subirImagenProducto: vi.fn(async (id, file) => {
    sim.subidas.push([id, file.name]);
    if (sim.errorFoto) throw new Error(sim.errorFoto);
    return 'https://x/foto.jpg';
  }),
}));
vi.mock('./CatalogDialog', () => ({
  default: ({ children, onClose }) => <div data-testid="dialogo" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>{children}</div>,
}));
vi.mock('./EscanerCodigo', () => ({ default: () => null }));
vi.mock('./ImagenProducto', () => ({ default: () => null, VisorImagen: () => null }));

let contenedor, root;
const q = (sel) => contenedor.querySelector(sel);
const boton = (texto) => [...contenedor.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(texto));
async function click(el) { await act(async () => { el.click(); }); }
async function escribir(el, valor) {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(valor));
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
}
async function montar(props = {}) {
  await act(async () => { root.render(<NuevoProducto onClose={props.onClose || (() => {})} onCreado={props.onCreado || (() => {})} />); });
}
async function elegirLibro() { await escribir(q('#tipo-articulo'), 'libro'); }
async function elegirFoto() {
  const input = q('input[type="file"]');
  Object.defineProperty(input, 'files', { value: [new File(['x'], 'portada.jpg', { type: 'image/jpeg' })], configurable: true });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.URL.createObjectURL = () => 'blob:x';
  globalThis.URL.revokeObjectURL = () => {};
  sim.rol = 'admin'; sim.inserts = []; sim.errorFoto = null; sim.subidas = []; sim.parecidos = []; sim.errorParecidos = null;
  contenedor = document.createElement('div'); document.body.append(contenedor); root = createRoot(contenedor);
});
afterEach(async () => { await act(async () => root.unmount()); contenedor.remove(); });

describe('alta de libro', () => {
  it('exige categoría y no la pide al producto', async () => {
    await montar();
    await elegirLibro();
    expect(contenedor.textContent).toContain('Nuevo libro');
    await escribir(q('#np-nombre'), 'Rayuela');
    await click(boton('Crear libro'));
    expect(contenedor.textContent).toContain('Elegí una categoría');
    expect(sim.inserts).toHaveLength(0);
  });

  it('crea un libro sin ISBN ni precios de canal y muestra el éxito', async () => {
    await montar();
    await elegirLibro();
    await escribir(q('#np-nombre'), 'Rayuela');
    await escribir(q('#np-categoria'), 6);
    await escribir(q('#np-marca'), 'Alfaguara');
    await click(boton('Crear libro'));
    const prod = sim.inserts.find(i => i.tabla === 'producto').datos;
    expect(prod).toMatchObject({ tipo: 'libro', libro_categoria_id: 6, marca: 'Alfaguara', unidad_base: 'unidad' });
    for (const k of ['precio_mayoreo', 'precio_institucion', 'precio_corporativo', 'precio_municipal']) expect(prod).not.toHaveProperty(k);
    expect(sim.inserts.some(i => i.tabla === 'identificador')).toBe(false);
    expect(contenedor.textContent).toContain('Libro agregado con éxito');
    expect(contenedor.textContent).toContain('Novelas · Alfaguara');
  });

  it('la foto que falla no deshace el libro: éxito + aviso ámbar', async () => {
    sim.errorFoto = 'bucket lleno';
    await montar();
    await elegirLibro();
    await escribir(q('#np-nombre'), 'Rayuela');
    await escribir(q('#np-categoria'), 6);
    await elegirFoto();
    await click(boton('Crear libro'));
    expect(sim.subidas).toEqual([[77, 'portada.jpg']]);
    expect(contenedor.textContent).toContain('Libro agregado con éxito');
    expect(contenedor.textContent).toContain('El libro se creó, pero la foto no se subió: bucket lleno. Podés subirla desde Editar.');
  });
});

describe('ventana de éxito', () => {
  async function crearProducto(props) {
    await montar(props);
    await escribir(q('#np-nombre'), 'Resma');
    await click(boton('Crear producto'));
  }

  it('producto: título, badge y "Agregar nuevo libro" reinicia el formulario como libro', async () => {
    await crearProducto();
    expect(contenedor.textContent).toContain('Producto agregado con éxito');
    await click(boton('Agregar nuevo libro'));
    expect(contenedor.textContent).not.toContain('agregado con éxito');
    expect(contenedor.textContent).toContain('Nuevo libro');
    expect(q('#np-nombre').value).toBe('');
  });

  it('"Agregar nuevo producto" reinicia como producto', async () => {
    await crearProducto();
    await click(boton('Agregar nuevo producto'));
    expect(contenedor.textContent).toContain('Nuevo producto');
    expect(q('#np-nombre').value).toBe('');
  });

  it('Cancelar, X y Escape cierran todo y refrescan el catálogo', async () => {
    for (const cerrar of [
      () => click(boton('Cancelar')),
      () => click(q('[aria-label="Cerrar"]')),
      () => act(async () => { q('[data-testid="dialogo"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }),
    ]) {
      const onCreado = vi.fn(); const onClose = vi.fn();
      await act(async () => root.unmount());
      root = createRoot(contenedor);
      await crearProducto({ onCreado, onClose });
      await cerrar();
      expect(onCreado).toHaveBeenCalledWith(77);
    }
  });
});

const pestanas = () => [...contenedor.querySelectorAll('[role="tab"]')];
const pestana = (texto) => pestanas().find(t => t.textContent.startsWith(texto));
const radio = (texto) => [...contenedor.querySelectorAll('[role="radio"]')].find(b => b.textContent.trim().startsWith(texto));
const productoInsertado = () => sim.inserts.find(i => i.tabla === 'producto').datos;
async function salirDelNombre() {
  await act(async () => { q('#np-nombre').dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
  await act(async () => { await new Promise(r => setTimeout(r, 450)); });
}
const mochila = (id, similitud, extra = {}) => ({ id, nombre: `MOCHILA ${id}`, marca: 'Tuki', stock_total: 12, similitud, etiqueta_interna: 'temporada', temporada: 'Escolar', ...extra });

describe('pestañas del alta', () => {
  it('producto tiene 7 y libro 5, sin Etiqueta', async () => {
    await montar();
    expect(pestanas().map(t => t.textContent)).toEqual(['Datos generales1', 'Etiqueta', 'Precios', 'Presentaciones', 'Ficha técnica', 'SIN', 'Historial']); // 1 = sugerencia pendiente
    await elegirLibro();
    expect(pestanas()).toHaveLength(5);
    expect(pestana('Etiqueta')).toBeUndefined();
    expect(pestana('Historial de movimientos')).toBeDefined();
  });

  it('Temporada exige «¿Qué temporada?»: salta a la pestaña y enfoca el campo', async () => {
    await montar();
    await escribir(q('#np-nombre'), 'Mochila');
    await click(pestana('Etiqueta'));
    await click(radio('Temporada'));
    await click(pestana('Datos generales'));
    await click(boton('Crear producto'));
    expect(sim.inserts).toHaveLength(0);
    expect(pestana('Etiqueta').getAttribute('aria-selected')).toBe('true');
    expect(pestana('Etiqueta').querySelector('[aria-label="Hay un error"]')).not.toBeNull();
    expect(document.activeElement.id).toBe('np-temporada');

    await escribir(q('#np-temporada'), '  Escolar ');
    await click(boton('Crear producto'));
    expect(productoInsertado()).toMatchObject({ etiqueta_interna: 'temporada', temporada: 'Escolar' });
  });

  it('pasar de producto a libro descarta la etiqueta', async () => {
    await montar();
    await escribir(q('#np-nombre'), 'Rayuela');
    await click(radio('Importado'));
    await elegirLibro();
    await escribir(q('#np-categoria'), 6);
    await click(boton('Crear libro'));
    expect(productoInsertado()).not.toHaveProperty('etiqueta_interna');
    expect(productoInsertado()).not.toHaveProperty('temporada');
  });

  it('parecidos: aviso de duplicado y etiqueta sugerida con «Usar todas»', async () => {
    sim.parecidos = [mochila(1, 0.7), mochila(2, 0.6), mochila(3, 0.5), mochila(4, 0.4, { etiqueta_interna: 'importado', temporada: null })];
    await montar();
    expect(contenedor.textContent).toContain('1 sugerencia sin revisar');
    await escribir(q('#np-nombre'), 'Mochila escolar');
    await salirDelNombre();
    expect(contenedor.textContent).toContain('Parecido a uno que ya existe: MOCHILA 1 · Tuki · 12 en stock');
    expect(contenedor.textContent).toContain('Los 3 productos más parecidos son Temporada · Escolar.');
    expect(contenedor.textContent).toContain('2 sugerencias sin revisar');
    await click(boton('No es el mismo'));
    expect(contenedor.textContent).not.toContain('Parecido a uno que ya existe');
    await click(boton('Usar todas'));
    expect(contenedor.textContent).not.toContain('sin revisar');
    await click(boton('Crear producto'));
    expect(productoInsertado()).toMatchObject({ unidad_base: 'Unidad', etiqueta_interna: 'temporada', temporada: 'Escolar' });
  });

  it('si la consulta de parecidos falla no bloquea nada', async () => {
    sim.errorParecidos = { message: 'offline' };
    await montar();
    await escribir(q('#np-nombre'), 'Mochila escolar');
    await salirDelNombre();
    expect(contenedor.textContent).toContain('Sin sugerencias por ahora. Podés seguir cargando como siempre.');
    await click(boton('Crear producto'));
    expect(productoInsertado().nombre).toBe('Mochila escolar');
  });
});
