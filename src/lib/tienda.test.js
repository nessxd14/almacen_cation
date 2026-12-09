import { describe, expect, it } from 'vitest';
import {
  estadoMinimo, lugarLibre, moverPlano, notaCara, permisosTienda, qrTienda, sugerenciaReposicion,
} from './tienda';

describe('lib/tienda', () => {
  it('sugiere llegar al doble del mínimo, al menos el mínimo y nunca más de lo que hay en el almacén', () => {
    expect(sugerenciaReposicion({ stock_tienda: 34, minimo: 40, stock_almacen: 65 })).toBe(46);
    expect(sugerenciaReposicion({ stock_tienda: 75, minimo: 40, stock_almacen: 65 })).toBe(40);
    expect(sugerenciaReposicion({ stock_tienda: 0, minimo: 40, stock_almacen: 20 })).toBe(20);
    expect(sugerenciaReposicion({ stock_tienda: 5, minimo: null, stock_almacen: 9 })).toBe(1);
    expect(sugerenciaReposicion({ stock_tienda: 5, minimo: 10, stock_almacen: 0 })).toBe(0);
  });

  it('bajo el mínimo es estrictamente menor; sin mínimo cargado no se pinta', () => {
    expect(estadoMinimo({ stock_tienda: 3, minimo: 4 })).toBe('bajo');
    expect(estadoMinimo({ stock_tienda: 4, minimo: 4 })).toBe('bien');
    expect(estadoMinimo({ stock_tienda: 0, minimo: null })).toBe('sin');
    expect(estadoMinimo({ stock_tienda: 0, minimo: 0 })).toBe('sin');
  });

  it('roles: todos marcan huecos; reponedor y admin operan; solo admin cambia la estructura', () => {
    expect(permisosTienda('vendedor')).toEqual({ leer: true, marcar: true, operar: false, estructura: false });
    expect(permisosTienda('cajero').operar).toBe(false);
    expect(permisosTienda('reponedor')).toEqual({ leer: true, marcar: true, operar: true, estructura: false });
    expect(permisosTienda('gerente')).toEqual({ leer: true, marcar: true, operar: false, estructura: false });
    expect(permisosTienda('admin').estructura).toBe(true);
  });

  it('mover y estirar en el plano encaja de 2 en 2 y no sale del plano', () => {
    expect(moverPlano({ x: 40, y: 30, w: 24, h: 16 }, { dx: 11.3, dy: 8.2 })).toEqual({ x: 52, y: 38, w: 24, h: 16 });
    expect(moverPlano({ x: 90, y: 90, w: 8, h: 8 }, { dx: 20, dy: 20 })).toEqual({ x: 92, y: 92, w: 8, h: 8 });
    expect(moverPlano({ x: 10, y: 10, w: 20, h: 10 }, { dw: -30, dh: 3 })).toEqual({ x: 10, y: 10, w: 4, h: 14 });
  });

  it('un mueble nuevo va al primer lugar libre del plano', () => {
    expect(lugarLibre([])).toEqual({ x: 4, y: 4, w: 20, h: 10 });
    expect(lugarLibre([{ plano: { x: 0, y: 0, w: 50, h: 20 } }])).toEqual({ x: 52, y: 4, w: 20, h: 10 });
  });

  it('textos de cara y QR de la ranura de tienda', () => {
    expect(notaCara({ cara1_nota: null }, 1)).toBe('Cara 1 · hacia la entrada');
    expect(notaCara({ cara2_nota: 'hacia la caja' }, 2)).toBe('Cara 2 · hacia la caja');
    expect(qrTienda(23)).toBe('GEMELO:T:23');
  });
});
