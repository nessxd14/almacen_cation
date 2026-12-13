// La antigüedad de la exhibición se evalúa con su último conteo por lugar.
export function ordenarPendientes(lugares) {
  return lugares.filter(l => l.puede_contar && (!l.conteo_id || l.movimientos_posteriores || l.antiguo))
    .map(l => ({ lugar: l, prioridad: !l.conteo_id ? 0 : l.movimientos_posteriores ? 1 : 2 }))
    .sort((a, b) => a.prioridad - b.prioridad
      || String(a.lugar.contado_en ?? "").localeCompare(String(b.lugar.contado_en ?? ""))
      || a.lugar.codigo.localeCompare(b.lugar.codigo, "es", { numeric: true })
      || a.lugar.asignacion_id - b.lugar.asignacion_id)
    .map(({ lugar }) => lugar);
}

export function resumenConteos(lugares) {
  const contados = lugares.filter(l => l.cantidad != null);
  return { suma: contados.reduce((n, l) => n + Number(l.cantidad), 0), contados: contados.length, total: lugares.length };
}
