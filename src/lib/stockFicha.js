import { fetchAll } from './fetchAll';
import { etiquetaUbicacion } from './ubicacionTexto';

export const codigoExhibicion = (m, r) => `${m.letra}${m.caras > 1 ? r.cara : ''}-${r.nivel}-${r.ranura}`;
export function agruparStockFicha(stock, sucursales) {
  const grupos = new Map(sucursales.filter(s => s.tipo !== 'virtual').map(s => [String(s.id), { ...s, filas: [], total: 0 }]));
  for (const fila of stock) {
    const u = fila.ubicacion;
    if (!u) continue;
    const id = String(u.sucursal_id);
    const s = sucursales.find(s => String(s.id) === id) || u.sucursal || { nombre: 'Sucursal sin identificar' };
    const tienda = s.gemelo_modo === 'exhibicion';
    if (tienda ? u.activo === false : u.excluye_disponible === true) continue;
    if (!grupos.has(id)) grupos.set(id, { ...s, id, filas: [], total: 0 });
    const g = grupos.get(id), cantidad = Number(fila.cantidad_base) || 0;
    g.total += cantidad;
    g.filas.push({ ...fila, cantidad, nombre: etiquetaUbicacion(u) });
  }
  return [...grupos.values()].sort((a, b) => Number(b.gemelo_modo === 'exhibicion') - Number(a.gemelo_modo === 'exhibicion'));
}
export async function leerExhibicionProducto(cliente, productoId) {
  const filas = await fetchAll(() => cliente.from('exhibicion_producto').select('id, ranura:ranura_id(id, cara, nivel, ranura, mueble:mueble_id(letra, nombre, caras, zona:zona_id(sucursal_id)))').eq('producto_id', productoId).order('id'));
  return filas.map(({ ranura: r }) => {
    if (!r?.mueble?.zona) throw new Error('Exhibición incompleta');
    return { id: r.id, sucursalId: r.mueble.zona.sucursal_id, codigo: codigoExhibicion(r.mueble, r), nombre: r.mueble.nombre || `Mueble ${r.mueble.letra}` };
  });
}
