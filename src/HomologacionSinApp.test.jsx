// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomologacionSinApp from './HomologacionSinApp';
import App from './App';

const sim = vi.hoisted(() => ({ rol: 'admin', tipo: 'producto', llamadas: [], escrituras: [], lecturas: [], errorRpc: null, filas: null }));

const catalogos = {
  actividades: [
    { codigo: '4761100', descripcion: 'LIBROS' },
    { codigo: '4761300', descripcion: 'MATERIAL DE OFICINA' },
    { codigo: '475990', descripcion: 'USO DOMESTICO' },
  ],
  productos: [
    { actividad: '4761300', codigo: '1003646', descripcion: 'ARTICULOS DE PAPELERIA' },
    { actividad: '475990', codigo: '46410', descripcion: 'PILAS Y BATERIAS' },
  ],
  unidades: [{ codigo: '57', descripcion: 'UNIDAD (BIENES)' }, { codigo: '6', descripcion: 'CAJA' }],
  defaults: { producto: { actividad: '4761300', codigo: '1003646', sector: 1 }, libro: { actividad: '4761100', codigo: null, sector: 8 } },
};
const fila = {
  id: 221, nombre: 'MARCADOR QA', tipo: 'producto', precio_base: 5, imagen_url: 'https://x.invalid/grande.jpg',
  imagen_miniatura_url: 'https://x.invalid/mini.jpg', pendiente: false, actividad_sin: null, codigo_producto_sin: null,
  presentaciones: [{ id: 1, nombre: 'Unidad', factor: 1, precio: null, unidad_medida_sin: '57' }, { id: 2, nombre: 'Pieza rara', factor: 10, precio: null, unidad_medida_sin: null }],
};

vi.mock('./supabaseClient', () => {
  const from = (tabla) => {
    let escritura = null;
    const q = {
      select: () => q, eq: () => q, in: () => q, order: () => q, single: () => q,
      update: (datos) => { escritura = { tabla, datos }; return q; },
      then: (ok, mal) => {
        if (escritura) { sim.escrituras.push(escritura); return Promise.resolve({ data: null, error: null }).then(ok, mal); }
        sim.lecturas.push(tabla);
        const data = tabla === 'producto'
          ? { id: 221, nombre: 'MARCADOR QA', tipo: sim.tipo, precio_base: 5, imagen_url: fila.imagen_url, imagen_miniatura_url: fila.imagen_miniatura_url, actividad_sin: null, codigo_producto_sin: null, homologacion_pendiente: false, homologacion_nota: null }
          : tabla === 'libro_categoria' ? [{ id: 6, nombre: 'Novelas' }]
            : [{ id: 1, nombre: 'Unidad', factor_unidad_base: 1, precio: null, unidad_medida_sin: '57' },
              { id: 2, nombre: 'Pieza rara', factor_unidad_base: 10, precio: null, unidad_medida_sin: null }];
        return Promise.resolve({ data, error: null }).then(ok, mal);
      },
    };
    return q;
  };
  const rpc = (nombre, args) => {
    sim.llamadas.push({ nombre, args });
    const datos = {
      homologacion_catalogos: catalogos,
      homologacion_listado: { total: (sim.filas ?? [fila]).length, filas: sim.filas ?? [fila] },
      homologacion_contadores: { total: 1930, por_defecto: 1690, excepciones: 2, pendientes: 74, libros: 164, presentaciones: 2991, sin_unidad: 0 },
      homologacion_asignar: 1,
      homologacion_guardar: {},
    }[nombre];
    const error = sim.errorRpc?.nombre === nombre ? sim.errorRpc.error : null;
    return Promise.resolve({ data: error ? null : datos, error });
  };
  return { supabase: { from, rpc } };
});
vi.mock('./lib/useAuth', () => {
  const usuario = () => ({ id: 'qa', nombre: 'QA', rol: sim.rol, activo: true });
  return { useUsuarioActual: usuario, useAuth: () => ({ cargando: false, usuario: usuario(), signOut: () => {} }) };
});
vi.mock('./lib/useSucursal', () => ({
  useSucursal: () => ({ sucursales: [], sucursalActivaId: null, setSucursalActiva: () => {}, puedeElegir: false, nombreSucursal: () => '' }),
}));
vi.mock('./InventarioApp', () => ({ default: () => <p>Estado</p> }));
vi.mock('./CatalogDialog', () => ({ default: ({ children, label }) => <div role="dialog" aria-label={label}>{children}</div> }));

let contenedor, root;
const texto = () => contenedor.textContent;
// El listado tiene su propio «Siguiente» (paginado): lo del asistente se busca primero dentro de él.
const boton = (t) => [...contenedor.querySelectorAll('.sin-asistente button'), ...contenedor.querySelectorAll('button')]
  .find((b) => b.textContent.trim().startsWith(t));
const porLabel = (l) => contenedor.querySelector(`[aria-label="${l}"]`);
const click = (el) => act(async () => { el.click(); });
const escribir = (el, valor) => act(async () => {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(valor));
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
});
const esperar = () => act(() => new Promise((r) => setTimeout(r, 10)));
async function montar(ui = <HomologacionSinApp />) {
  await act(async () => { root.render(ui); });
  await esperar(); await esperar();
}
const guardados = () => sim.llamadas.filter((l) => l.nombre === 'homologacion_guardar');

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
  Object.assign(sim, { rol: 'admin', tipo: 'producto', llamadas: [], escrituras: [], lecturas: [], errorRpc: null, filas: null });
  contenedor = document.createElement('div'); document.body.append(contenedor); root = createRoot(contenedor);
});
afterEach(async () => { await act(async () => root.unmount()); contenedor.remove(); });

describe('asistente de homologación', () => {
  it('«Siguiente» solo se habilita con cada paso válido y guarda lo elegido', async () => {
    await montar();
    expect(texto()).toContain('1 · ¿Qué tipo de bien es?');
    await click(boton('Siguiente'));                       // 1: el tipo ya viene del producto
    await click(boton('475990'));                          // 2: otra actividad: falta código
    await click(boton('Siguiente'));
    expect(boton('Siguiente').disabled).toBe(true);        // 3
    await click(boton('46410'));
    expect(boton('Siguiente').disabled).toBe(false);
    await click(boton('Siguiente'));
    expect(boton('Siguiente').disabled).toBe(true);        // 4: una presentación sin unidad
    await escribir(porLabel('Unidad SIN de Pieza rara'), '6');
    expect(texto()).toContain('1 · CAJA · Bs 50,00');
    expect(boton('Siguiente').disabled).toBe(false);
    await click(boton('Siguiente'));
    expect(texto()).toContain('<codigoProductoSin>46410</codigoProductoSin>');
    await click(boton('Guardar homologación'));
    expect(guardados()[0].args).toEqual({
      p_producto_id: 221, p_actividad: '475990', p_codigo: '46410', p_pendiente: false, p_nota: null,
      p_unidades: [{ presentacion_id: 2, unidad: '6' }],
    });
    expect(texto()).toContain('Homologación guardada');
    expect(boton('Declarar el siguiente producto')).toBeDefined();
  });

  it('pasar a libro exige la confirmación (y la categoría)', async () => {
    await montar();
    await click(boton('Libro'));
    expect(boton('Siguiente').disabled).toBe(true);
    await escribir(porLabel('Categoría del libro'), '6');
    expect(boton('Siguiente').disabled).toBe(true);
    expect(texto()).toContain('Confirmo que es un libro impreso');
    await click(contenedor.querySelector('input[type="checkbox"]'));
    expect(boton('Siguiente').disabled).toBe(false);
    await click(boton('Siguiente'));
    expect(boton('4761100')).toBeDefined();                // sector 8: solo la actividad de libros
    expect(boton('4761300')).toBeUndefined();
  });

  it('quien no puede cambiar el tipo en Editar producto lo ve en solo lectura', async () => {
    sim.rol = 'gerente';
    await montar();
    expect(boton('Libro').disabled).toBe(true);
    expect(texto()).toContain('Cambialo desde Editar producto');
  });

  it('«Dejar en blanco» guarda pendiente, y el 42501 se explica', async () => {
    await montar();
    await click(boton('Siguiente'));
    await click(boton('Siguiente'));
    await click(boton('Dejar en blanco (pendiente)'));
    await click(boton('Siguiente'));
    await escribir(porLabel('Unidad SIN de Pieza rara'), '57');
    await click(boton('Siguiente'));
    sim.errorRpc = { nombre: 'homologacion_guardar', error: { code: '42501', message: 'x' } };
    await click(boton('Guardar homologación'));
    expect(guardados()[0].args).toMatchObject({ p_actividad: null, p_codigo: null, p_pendiente: true });
    expect(texto()).toContain('Solo un administrador puede cambiar la homologación SIN.');
    expect(texto()).not.toContain('Homologación guardada');
  });

  it('la foto abre el visor existente con la imagen completa', async () => {
    await montar();
    await click(porLabel('Ampliar imagen de MARCADOR QA'));
    const visor = document.querySelector('.product-image-stage img');
    expect(visor.getAttribute('src')).toBe(fila.imagen_url);
  });
});

describe('prehomologación en lote', () => {
  it('confirma cuántos productos cambian y llama a homologacion_asignar', async () => {
    await montar();
    await click(boton('Prehomologación del catálogo'));
    await esperar();
    expect(texto()).toContain('2.991 de 2.991');
    await click(porLabel('Elegir MARCADOR QA'));
    await click(boton('Marcar pendiente'));
    expect(texto()).toContain('Se va a cambiar 1 producto.');
    expect(sim.llamadas.some((l) => l.nombre === 'homologacion_asignar')).toBe(false);
    await click(boton('Confirmar'));
    expect(sim.llamadas.find((l) => l.nombre === 'homologacion_asignar').args).toEqual({
      p_producto_ids: [221], p_actividad: null, p_codigo: null, p_pendiente: true, p_nota: 'Consulta a Impuestos',
    });
  });
});

// Peticiones a Supabase desde que se limpió el registro (RPC y lecturas de tablas).
const peticiones = () => [...sim.llamadas.map((l) => l.nombre), ...sim.lecturas];
const limpiar = () => { sim.llamadas = []; sim.lecturas = []; };
const tarjeta = (titulo) => [...contenedor.querySelectorAll('p')].find((p) => p.textContent === titulo)?.nextElementSibling.textContent;

describe('sin recargas después de guardar', () => {
  const otra = { ...fila, id: 222, nombre: 'REGLA QA', presentaciones: [{ id: 3, nombre: 'Unidad', factor: 1, precio: null, unidad_medida_sin: '57' }] };

  it('declarar y pasar al siguiente: solo homologacion_guardar', async () => {
    sim.filas = [fila, otra];
    await montar();
    limpiar();
    await click(boton('Siguiente'));
    await click(boton('Siguiente'));
    await click(boton('Dejar en blanco (pendiente)'));
    await click(boton('Siguiente'));
    await escribir(porLabel('Unidad SIN de Pieza rara'), '6');
    await click(boton('Siguiente'));
    await click(boton('Guardar homologación'));
    await esperar();
    expect(peticiones()).toEqual(['homologacion_guardar']);
    // La tarjeta de la lista ya muestra lo guardado.
    const tarjetaLista = contenedor.querySelector('aside button[aria-pressed="true"]');
    expect(tarjetaLista.textContent).toContain('Pendiente');
    expect(tarjetaLista.textContent).toContain('En blanco · consulta a Impuestos');
    expect(tarjetaLista.querySelector('[aria-label="Guardado"]')).not.toBeNull();
    await click(boton('Declarar el siguiente producto'));
    await esperar();
    expect(texto()).toContain('REGLA QA');
    expect(peticiones()).toEqual(['homologacion_guardar']);
    // Volver al guardado lo abre con lo nuevo, sin leerlo de nuevo.
    await click([...contenedor.querySelectorAll('aside button')].find((b) => b.textContent.includes('MARCADOR QA')));
    await esperar();
    expect(contenedor.querySelector('.sin-asistente').textContent).toContain('Pendiente');
    expect(peticiones()).toEqual(['homologacion_guardar']);
  });

  it('un error al guardar no parchea nada', async () => {
    await montar();
    await click(boton('Siguiente'));
    await click(boton('Siguiente'));
    await click(boton('Dejar en blanco (pendiente)'));
    await click(boton('Siguiente'));
    await escribir(porLabel('Unidad SIN de Pieza rara'), '6');
    await click(boton('Siguiente'));
    sim.errorRpc = { nombre: 'homologacion_guardar', error: { message: 'falló' } };
    await click(boton('Guardar homologación'));
    const tarjetaLista = contenedor.querySelector('aside button[aria-pressed="true"]');
    expect(tarjetaLista.textContent).toContain('Por defecto');
    expect(tarjetaLista.querySelector('[aria-label="Guardado"]')).toBeNull();
  });

  it('lote: solo homologacion_asignar, contadores y fila al día', async () => {
    await montar();
    await click(boton('Prehomologación del catálogo'));
    await esperar();
    limpiar();
    await click(porLabel('Elegir MARCADOR QA'));
    await click(boton('Marcar pendiente'));
    await click(boton('Confirmar'));
    await esperar();
    expect(peticiones()).toEqual(['homologacion_asignar']);
    expect(tarjeta('Regla por defecto')).toBe('1.689');
    expect(tarjeta('Pendientes de Impuestos')).toBe('75');
    expect(porLabel('Guardado')).not.toBeNull();
    // Cambiar de pestaña no relee nada.
    await click(boton('Declarar paso a paso'));
    await click(boton('Prehomologación del catálogo'));
    await esperar();
    expect(peticiones()).toEqual(['homologacion_asignar']);
  });

  it('la fila que sale del filtro queda visible, marcada', async () => {
    await montar();
    await click(boton('Prehomologación del catálogo'));
    await esperar();
    await click(boton('Excepciones'));
    await esperar();
    await click(porLabel('Elegir MARCADOR QA'));
    await click(boton('Marcar pendiente'));
    await click(boton('Confirmar'));
    await esperar();
    expect(porLabel('Guardado · sale de este filtro al actualizar')).not.toBeNull();
    expect(porLabel('Elegir MARCADOR QA')).not.toBeNull();
  });

  it('filtro y «Actualizar» sí leen (una petición cada uno)', async () => {
    await montar();
    await click(boton('Prehomologación del catálogo'));
    await esperar();
    limpiar();
    await click(boton('Pendientes'));
    await esperar();
    expect(peticiones()).toEqual(['homologacion_listado']);
    expect(sim.llamadas[0].args.p_filtro).toBe('pendientes');
    limpiar();
    await click(boton('Actualizar'));
    await esperar();
    expect(peticiones().sort()).toEqual(['homologacion_contadores', 'homologacion_listado', 'homologacion_listado']);
  });

  it('la búsqueda espera 400 ms y no repite el mismo texto', async () => {
    await montar();
    limpiar();
    const caja = porLabel('Buscar producto');
    for (const t of ['m', 'ma', 'mar']) await escribir(caja, t);
    await act(() => new Promise((r) => setTimeout(r, 200)));
    expect(peticiones()).toEqual([]);
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(sim.llamadas.map((l) => l.args.p_busqueda)).toEqual(['mar']);
    await escribir(caja, ' mar ');
    await act(() => new Promise((r) => setTimeout(r, 500)));
    expect(peticiones()).toEqual(['homologacion_listado']);
  });
});

describe('navegación', () => {
  const app = <MemoryRouter><App /></MemoryRouter>;
  it('el admin ve «Homologación SIN» después de Revisión', async () => {
    await montar(app);
    const items = [...contenedor.querySelectorAll('.glass-nav-item')].map((b) => b.textContent);
    expect(items.indexOf('Homologación SIN')).toBe(items.indexOf('Revisión') + 1);
  });
  it.each(['almacenero', 'gerente'])('%s no ve la pestaña', async (rol) => {
    sim.rol = rol;
    await montar(app);
    expect(texto()).not.toContain('Homologación SIN');
  });
});
