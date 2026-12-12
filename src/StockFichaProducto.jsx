import ConteoMuebles from './ConteoMuebles';
import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import { fetchAll } from './lib/fetchAll';
import { agruparStockFicha } from './lib/stockFicha';
const fmt = n => new Intl.NumberFormat('es-BO', { maximumFractionDigits: 4 }).format(n);
export function DesgloseStockFicha({ stock, sucursales, unidad, presentaciones = [], productoId }) {
  const grupos = agruparStockFicha(stock, sucursales);
  const cantidad = n => <span className={n < 0 ? 'font-semibold text-red-700' : 'font-semibold text-slate-900'}>{fmt(n)} {unidad}{n < 0 && ' · Saldo negativo'}</span>;
  const conversiones = n => presentaciones.filter(p => !p.es_base && p.activo !== false && Number(p.factor_unidad_base) > 0).map(p => <span key={p.id} className="block text-xs text-slate-500">≈ {fmt(n / p.factor_unidad_base)} {p.nombre}</span>);
  return <section className="mb-5 space-y-3" aria-label="Desglose de existencias">
    <div className="rounded-xl bg-slate-100 p-4"><p className="text-xs uppercase text-slate-500">Total general</p>{cantidad(grupos.reduce((n, g) => n + g.total, 0))}{conversiones(grupos.reduce((n, g) => n + g.total, 0))}</div>
    <div className="grid gap-3 sm:grid-cols-2">{grupos.map(g => <section key={g.id} className="min-w-0 rounded-xl border border-slate-200 p-4">
      <h3 className="text-sm font-bold uppercase text-slate-700">{g.gemelo_modo === 'exhibicion' ? 'Tienda' : g.tipo === 'virtual' ? g.nombre : `Almacén · ${g.nombre}`}</h3>
      <div className="mt-1 border-b border-slate-200 pb-3">{g.gemelo_modo === 'exhibicion' && <p>Total Tienda · sistema</p>}{cantidad(g.total)}</div>{conversiones(g.total)}
      <ul className="mt-3 space-y-2 text-sm">{g.filas.map((f, i) => <li key={i} className="flex flex-wrap justify-between gap-x-3 border-t border-slate-100 pt-2"><span className="break-words text-slate-600">{f.nombre}</span>{cantidad(f.cantidad)}</li>)}</ul>
      {!g.filas.some(f => f.cantidad !== 0) && <p className="mt-2 text-sm text-slate-500">Sin stock</p>}
      {g.gemelo_modo === 'exhibicion' && <ConteoMuebles key={productoId} productoId={productoId} mostrarSistema={false} />}
    </section>)}</div>
  </section>;
}
export default function StockFichaProducto({ productoId, unidad, presentaciones, sucursalId }) {
  const [datos, setDatos] = useState(null);
  useEffect(() => {
    let activo = true;
    setDatos(null);
    Promise.all([
      fetchAll(() => { let q = supabase.from('stock_actual').select('ubicacion_id, cantidad_base, ubicacion:ubicacion_id!inner(codigo_zona, estante, nivel, compartimiento, sucursal_id, activo, excluye_disponible)').eq('producto_id', productoId); if (sucursalId != null) q = q.eq('ubicacion.sucursal_id', sucursalId); return q.order('ubicacion_id'); }),
      supabase.from('sucursal').select('id, nombre, tipo, gemelo_modo').then(r => { if (r.error) throw r.error; return (r.data || []).filter(s => sucursalId == null || String(s.id) === String(sucursalId)); }),
    ]).then(([stock, sucursales]) => { if (activo) setDatos({ stock, sucursales }); }).catch(() => { if (activo) setDatos({ error: true }); });
    return () => { activo = false; };
  }, [productoId, sucursalId]);
  if (!datos) return <p role="status">Cargando existencias…</p>;
  if (datos.error) return <p role="alert">No se pudieron consultar las existencias.</p>;
  return <DesgloseStockFicha {...datos} unidad={unidad} presentaciones={presentaciones} productoId={productoId} />;
}
