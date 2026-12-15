// Caché breve y limitada a la instancia del gemelo: incluye saldos que cambian.
export function crearCacheProducto(leer, { vigencia = 15000, limite = 30, ahora = Date.now } = {}) {
  const entradas = new Map();
  function limpiar() { entradas.clear(); }
  function obtener(id) {
    const anterior = entradas.get(id);
    if (anterior && (anterior.pendiente || ahora() - anterior.fecha < vigencia)) return anterior.promesa;
    entradas.delete(id);
    const entrada = { pendiente: true, fecha: 0, promesa: null };
    entrada.promesa = Promise.resolve().then(() => leer(id)).then(dato => {
      entrada.pendiente = false;
      entrada.fecha = ahora();
      return dato;
    }).catch(error => {
      if (entradas.get(id) === entrada) entradas.delete(id);
      throw error;
    });
    entradas.set(id, entrada);
    while (entradas.size > limite) entradas.delete(entradas.keys().next().value);
    return entrada.promesa;
  }
  return { obtener, limpiar };
}
