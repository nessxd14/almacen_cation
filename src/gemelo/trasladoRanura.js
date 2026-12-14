export function prepararTraslado({ productoId, origen, destino, saldo, cantidad, soloAsignar }) {
  const args = { p_producto_id: productoId, p_origen: origen, p_destino: destino, p_saldo_esperado: saldo };
  return soloAsignar || cantidad !== saldo
    ? { rpc: "gemelo_mover_parcial", args: { ...args, p_cantidad_base: cantidad } }
    : { rpc: "gemelo_mover", args };
}
