import assert from "node:assert/strict";

// Reutiliza la base desechable con las migraciones de ambos gemelos y sus roles.
export async function probarIsometrico({ db, leer, uno, falla, como, ADMIN, GERENTE, REPONEDOR, stock, kardex, zonaTienda, a, c }) {
  const nombre = "20261212230000_gemelo_isometrico";
  const ensayo = leer("../../supabase/ensayos/" + nombre + "_ENSAYO.sql");
  const sql = leer("../../supabase/migrations/" + nombre + ".sql");
  assert.ok(ensayo.replaceAll("\r", "").includes(sql.trim().replaceAll("\r", "")));
  await assert.rejects(db.exec(ensayo), /ENSAYO OK.*revisión 1, muebles 2/);
  await db.exec("rollback");
  assert.equal(await uno("select to_regclass('gemelo.iso_plano')"), null);
  await db.exec(sql);
  const permisos = await db.query(leer("../../supabase/tests/" + nombre + "_VERIFICAR.sql"));
  assert.equal(permisos.rows.length, 2);
  assert.ok(permisos.rows.every(p => p.prosecdef && !p.anon && p.autenticado && p.servicio && p.tablas_privadas));
  await assert.rejects(db.exec(sql), /Revisar funciones ya existentes/);

  const zona = Number(await uno("select id from almacen_zona where codigo = 'HUECO'"));
  const rack = Number(await uno("select gemelo_mueble_crear($1,null,2,2)", [zona]));
  const original = () => uno("select jsonb_agg(to_jsonb(m) order by id) from mueble m");
  const antes = [await original(), await stock(), await kardex()];
  const piso = { w: 12, d: 10, tiles: { "0,0": "entry" } };
  const leerPlano = id => uno("select gemelo_iso_leer($1)", [id]);
  const guardar = "select gemelo_iso_guardar($1,$2,$3,$4)";
  const figura = { id: a, x: 1, y: 0, w: 4, d: 2, h: 200, type: "pared", turn: false, off: false };
  const otra = { ...figura, id: c, x: 6, type: "gondola", turn: true };
  const datos = (figuras, revision = 1, superficie = piso) => [zonaTienda, revision, JSON.stringify(superficie), JSON.stringify(figuras)];
  const ambas = [figura, otra];
  assert.deepEqual(await leerPlano(zonaTienda), { revision: 0, superficie: null, muebles: [] });
  assert.equal(Number(await uno(guardar, datos(ambas, 0))), 1);
  await falla(guardar, datos(ambas, 0), /GEMELO_ISO_CAMBIO/);
  await falla(guardar, datos([figura]), /lista de muebles/);
  await falla(guardar, datos([figura, figura]), /lista de muebles/);
  await falla(guardar, datos([figura, { ...otra, id: rack }]), /lista de muebles/);
  await falla(guardar, datos([figura, { ...otra, x: 4 }]), /otra figura/);
  await falla(guardar, datos([figura, { ...otra, y: 7 }]), /fuera de la superficie/);
  await falla(guardar, datos([{ ...figura, x: 0 }, otra]), /celda reservada/);
  await falla(guardar, datos([{ ...figura, stock: 2 }, otra]), /Figura inválida/);
  await falla(guardar, datos(ambas, 1, { ...piso, tiles: { "12,0": "post" } }), /Celda/);
  await como(REPONEDOR);
  assert.deepEqual(await leerPlano(zonaTienda), { revision: 1, superficie: piso, muebles: ambas });
  await falla(guardar, datos(ambas), /administrador/);
  await falla("select gemelo_iso_leer($1)", [zona], /acceso|sucursal/);
  await como(ADMIN);
  const retirada = { ...figura, id: rack, x: 0, off: true, type: "rack" };
  const params = datos([retirada], 0);
  params[0] = zona;
  await uno(guardar, params);
  await como(GERENTE);
  assert.deepEqual((await leerPlano(zona)).muebles, [retirada]);
  await falla(guardar, params, /administrador/);
  await como(ADMIN);
  assert.equal(Number(await uno(guardar, datos(ambas))), 2);
  assert.deepEqual([await original(), await stock(), await kardex()], antes);
  await db.exec("begin");
  try {
    await db.query("update almacen_zona set estado = 'borrado_pendiente' where id = $1", [zona]);
    params[1] = 1;
    await falla(guardar, params, /borrado pendiente/);
  } finally {
    await db.exec("rollback");
  }
  await db.exec("begin");
  try {
    await db.query("select gemelo_mueble_eliminar($1)", [rack]);
    assert.deepEqual((await leerPlano(zona)).muebles, []);
    assert.equal((await leerPlano(zonaTienda)).muebles.length, 2);
  } finally {
    await db.exec("rollback");
  }
  console.log("Isométrico OK · ensayo revertido, permisos, geometría, revisiones y aislamiento");

  const busqueda = "20261213000100_gemelo_buscar_ranura";
  const sqlRanura = leer("../../supabase/migrations/" + busqueda + ".sql");
  const ensayoRanura = leer("../../supabase/ensayos/" + busqueda + "_ENSAYO.sql");
  assert.ok(ensayoRanura.replaceAll("\r", "").includes(sqlRanura.trim().replaceAll("\r", "")));
  await assert.rejects(db.exec(ensayoRanura), /ENSAYO OK · código A-0-1 · 1 coincidencias/);
  await db.exec("rollback");
  assert.equal(await uno("select to_regprocedure('public.gemelo_buscar_ranura(text)')"), null);
  await db.exec(sqlRanura);
  const [{ anon, autenticado, servicio, prosecdef }] =
    (await db.query(leer("../../supabase/tests/" + busqueda + "_VERIFICAR.sql"))).rows;
  assert.deepEqual({ anon, autenticado, servicio, prosecdef }, { anon: false, autenticado: true, servicio: true, prosecdef: true });
  const garaje = Number(await uno("select id from almacen_zona where codigo = 'GARAJE'"));
  const buscar = codigo => uno("select gemelo_buscar_ranura($1)", [codigo]);
  await db.query("select gemelo_mueble_crear($1,null,1,1)", [garaje]);
  const coincidencias = await buscar(" a-0-1 ");
  assert.deepEqual(coincidencias.map(r => r.zona), ["HUECO", "GARAJE"]);
  assert.ok(coincidencias.every(r => Number.isInteger(r.ubicacion_id) && Object.keys(r).length === 5));
  assert.deepEqual(await buscar("A-0-99999"), []);
  assert.deepEqual(await buscar("A-0-3"), []);
  await como(REPONEDOR);
  await falla("select gemelo_buscar_ranura($1)", ["A-0-1"], /acceso|sucursal/);
  await como(GERENTE);
  assert.deepEqual(await buscar("A-0-1"), coincidencias);
  await como(ADMIN);
  console.log("Búsqueda OK · ranuras vacías, códigos repetidos, zona y permisos");

  const altas = "20261213220500_gemelo_iso_altas";
  const sqlAltas = leer("../../supabase/migrations/" + altas + ".sql");
  const ensayoAltas = leer("../../supabase/ensayos/" + altas + "_ENSAYO.sql");
  assert.ok(ensayoAltas.replaceAll("\r", "").includes(sqlAltas.trim().replaceAll("\r", "")));
  await assert.rejects(db.exec(ensayoAltas), /ENSAYO OK · revisión 1, altas 1/);
  await db.exec("rollback");
  assert.equal(await uno("select to_regprocedure('public.gemelo_iso_guardar_estructura(bigint,bigint,jsonb,jsonb,jsonb,jsonb)')"), null);
  await db.exec(sqlAltas);
  const [permisoAltas] = (await db.query(leer("../../supabase/tests/" + altas + "_VERIFICAR.sql"))).rows;
  assert.ok(permisoAltas.prosecdef && !permisoAltas.anon && permisoAltas.autenticado && permisoAltas.servicio);

  const copiaOrientacion = "20261214120500_gemelo_copia_orientacion";
  const orientacionSql = leer("../../supabase/migrations/" + copiaOrientacion + ".sql");
  const orientacionEnsayo = leer("../../supabase/ensayos/" + copiaOrientacion + "_ENSAYO.sql");
  assert.ok(orientacionEnsayo.replaceAll("\r","").includes(orientacionSql.trim().replaceAll("\r","")));
  await assert.rejects(db.exec(orientacionEnsayo), /ENSAYO OK · dos orientaciones conservadas/);
  await db.exec("rollback");
  const verOrientacion = () => db.query(leer("../../supabase/tests/" + copiaOrientacion + "_VERIFICAR.sql"));
  assert.equal((await verOrientacion()).rows[0].copia_orientacion,false);
  await db.exec(orientacionSql);
  const [orientacion] = (await verOrientacion()).rows;
  assert.ok(orientacion.copia_orientacion && !orientacion.anon && orientacion.autenticado);

  const guardarAltas = "select gemelo_iso_guardar_estructura($1,$2,$3,$4,$5,$6)";
  async function rechazaAlta(params, mensaje) {
    await db.exec("savepoint alta");
    try { await falla(guardarAltas, params, mensaje); }
    finally { await db.exec("rollback to alta; release alta"); }
  }
  await db.exec("begin");
  try {
    function nuevaAlta(ref, ranuras, pendiente) {
      const { id: _id, ...geometria } = pendiente;
      return { origen: ref, nombre: "Copia para ensayo", ranuras, figura: geometria };
    }
    const altaAlmacen = nuevaAlta(rack, [[1,0,1],[1,0,2],[1,1,1],[1,1,2]], retirada);
    const argsAlmacen = [zona, 1, ...datos([retirada]).slice(2), JSON.stringify([altaAlmacen]), '[]'];
    const { muebles: almacenNuevo, revision: revisionAlmacen } = await uno(guardarAltas, argsAlmacen);
    assert.equal(revisionAlmacen, 2);
    const [copiaAlmacen] = almacenNuevo.filter(m => m.id !== rack);
    assert.equal(Number(await uno("select count(*) from ubicacion where mueble_id = $1 and activo", [copiaAlmacen.id])), 4);
    assert.deepEqual(await stock(), antes[1]);
    assert.equal(await kardex(), antes[2]);

    const formaTienda = (id) => uno(`select jsonb_agg(jsonb_build_array(cara,nivel,ranura)
      order by cara,nivel,ranura) from exhibicion_ranura where mueble_id = $1`, [id]);
    await db.query("select tienda_ranura_agregar($1,2,0)", [c]);
    await db.query("select tienda_mueble_editar($1,'Góndola central','gondola','Entrada','Caja')", [c]);
    const exhibida = Number(await uno("select id from exhibicion_ranura where mueble_id=$1 order by id limit 1", [c]));
    await db.query("select tienda_exhibir(1,$1)", [exhibida]);
    const reservada = Number(await uno("select id from exhibicion_ranura where mueble_id=$1 order by id desc limit 1", [c]));
    await db.query("select tienda_ranura_bloquear($1,'Reservada')", [reservada]);
    const plantillaTienda = await formaTienda(c);
    const altaTienda = nuevaAlta(c, plantillaTienda, { ...otra, x: 9 });
    const antesCopia = await original();
    const argumentos = altasPendientes => [...datos(ambas, 2), JSON.stringify(altasPendientes), '[]'];
    await rechazaAlta(argumentos([{ ...altaTienda, figura: { ...altaTienda.figura, x: 6 } }]), /sobre otra figura/);
    await rechazaAlta(argumentos([{ ...altaTienda, ranuras: [[1,0,1]] }]), /cambió la estructura/);
    await rechazaAlta(argumentos([{ ...altaTienda, origen: rack }]), /no se encontró el mueble original/);
    await rechazaAlta(argumentos([{ ...altaTienda, nota1: 42 }]), /Orientación inválida/);
    await como(GERENTE);
    await rechazaAlta(argumentos([altaTienda]), /administrador/);
    await como(ADMIN);
    assert.deepEqual(await original(), antesCopia);
    assert.equal((await leerPlano(zonaTienda)).revision, 2);
    const { muebles: tiendaNueva, revision: revisionTienda } = await uno(guardarAltas, argumentos([altaTienda]));
    assert.equal(revisionTienda, 3);
    const [copiaTienda] = tiendaNueva.filter(m => m.id !== a && m.id !== c);
    assert.deepEqual(await formaTienda(copiaTienda.id), plantillaTienda);
    assert.deepEqual((await db.query("select cara1_nota,cara2_nota from mueble where id=$1",[copiaTienda.id])).rows[0],
      { cara1_nota:"Entrada",cara2_nota:"Caja" });
    assert.equal(Number(await uno("select count(*) from exhibicion_producto e join exhibicion_ranura r on r.id=e.ranura_id where r.mueble_id=$1", [copiaTienda.id])), 0);
    assert.equal(Number(await uno("select count(*) from exhibicion_ranura where mueble_id=$1 and bloqueo_motivo is not null", [copiaTienda.id])), 0);
    assert.equal(Number(await uno("select count(*) from exhibicion_producto where ranura_id=$1", [exhibida])), 1);
    assert.equal(await uno("select bloqueo_motivo from exhibicion_ranura where id=$1", [reservada]), "Reservada");
    assert.equal(await uno("select plano_x from mueble where id=$1", [copiaTienda.id]), null);
    await rechazaAlta(argumentos([altaTienda]), /la revisión del plano cambió/);
    assert.equal((await leerPlano(zonaTienda)).muebles.length, 3);

    const ubicar = (muebles, bajas) => [...datos(muebles, 3), "[]", JSON.stringify(bajas)];
    const primera = Number(await uno("select id from exhibicion_ranura where mueble_id=$1 order by id limit 1", [copiaTienda.id]));
    await db.query("select tienda_ranura_bloquear($1,'Reservada')", [primera]);
    await rechazaAlta(ubicar(ambas, [copiaTienda.id]), /Desbloquea las ranuras/);
    await db.query("select tienda_ranura_desbloquear($1)", [primera]);
    await db.query("select tienda_exhibir(1,$1)", [primera]);
    await rechazaAlta(ubicar(ambas, [copiaTienda.id]), /Quita los productos/);
    await db.query("select tienda_quitar_exhibicion(1,$1)", [primera]);
    await rechazaAlta(ubicar([figura, { ...otra, x: 4 }], [copiaTienda.id]), /sobre otra figura/);
    assert.deepEqual(await formaTienda(copiaTienda.id), plantillaTienda);
    const retirado = await uno(guardarAltas, ubicar(ambas, [copiaTienda.id]));
    assert.equal(retirado.eliminados, 1);
    assert.equal(retirado.revision, 4);
    assert.equal(await formaTienda(copiaTienda.id), null);
    assert.equal((await leerPlano(zonaTienda)).muebles.length, 2);
    const ranurasPorCara = [[1, 0, 1], [1, 1, 1], [1, 1, 2], [2, 0, 1], [2, 0, 2], [2, 0, 3]];
    const nuevaConNotas = await uno(guardarAltas, [...datos(ambas, 4), JSON.stringify([{
      ...altaTienda, origen: null, ranuras: ranurasPorCara, nota1: "Pasillo", nota2: "Vitrina",
    }]), "[]"]);
    const nuevoId = nuevaConNotas.muebles.at(-1).id;
    assert.deepEqual(await formaTienda(nuevoId), ranurasPorCara);
    assert.deepEqual((await db.query("select cara1_nota,cara2_nota from mueble where id=$1",[nuevoId])).rows[0],
      { cara1_nota:"Pasillo",cara2_nota:"Vitrina" });
  } finally {
    await db.exec("rollback");
  }
  console.log("Altas OK · transacción, copia exacta, aprobaciones y sin stock");

  const ajustes = "20261213222000_gemelo_iso_ajustes";
  const sqlAjustes = leer("../../supabase/migrations/" + ajustes + ".sql");
  const ensayoAjustes = leer("../../supabase/ensayos/" + ajustes + "_ENSAYO.sql");
  assert.ok(ensayoAjustes.replaceAll("\r", "").includes(sqlAjustes.trim().replaceAll("\r", "")));
  await assert.rejects(db.exec(ensayoAjustes), /ENSAYO OK · revisión 1, niveles 2, ranura original preservada/);
  await db.exec("rollback");
  assert.equal(await uno("select to_regprocedure('public.gemelo_iso_guardar_distribucion(bigint,bigint,jsonb,jsonb,jsonb,jsonb,jsonb)')"), null);
  await db.exec(sqlAjustes);
  const [permisoAjustes] = (await db.query(leer("../../supabase/tests/" + ajustes + "_VERIFICAR.sql"))).rows;
  assert.ok(permisoAjustes.prosecdef && !permisoAjustes.anon && permisoAjustes.autenticado && permisoAjustes.servicio);
  const guardarDistribucion = "select gemelo_iso_guardar_distribucion($1,$2,$3,$4,$5,$6,$7)";
  async function rechazaDistribucion(params, mensaje) {
    await db.exec("savepoint distribucion");
    try { await falla(guardarDistribucion, params, mensaje); }
    finally { await db.exec("rollback to distribucion; release distribucion"); }
  }
  const preparar = (zona, revision, figuras, cambios) => [
    zona, revision, JSON.stringify(piso), JSON.stringify(figuras), "[]", "[]", JSON.stringify(cambios),
  ];
  await db.exec("begin");
  try {
    const antesAlmacen = { caras: 1, nombre: null, nota1: null, nota2: null, ranuras: [[1,0,1],[1,0,2],[1,1,1],[1,1,2]] };
    const despuesAlmacen = { ...antesAlmacen, nombre: "Rack ampliado", ranuras: [[1,0,1],[1,0,2],[1,0,3],[1,1,1]] };
    const cambiosAlmacen = [{ id: rack, antes: antesAlmacen, despues: despuesAlmacen }];
    const originalAlmacen = await uno("select id from ubicacion where mueble_id=$1 and mueble_nivel=0 and mueble_ranura=1", [rack]);
    const ultimoAlmacen = await uno("select id from ubicacion where mueble_id=$1 and mueble_nivel=1 and mueble_ranura=2", [rack]);
    await db.query("select gemelo_ranura_bloquear($1,'Reservada')", [ultimoAlmacen]);
    await rechazaDistribucion(preparar(zona, 1, [retirada], cambiosAlmacen), /Desbloquea/);
    await db.query("select gemelo_ranura_desbloquear($1)", [ultimoAlmacen]);
    await rechazaDistribucion(preparar(zona, 1, [{ ...retirada, x: 30, off: false }], cambiosAlmacen), /fuera de la superficie/);
    assert.equal(await uno("select nombre from mueble where id=$1", [rack]), null);
    assert.equal((await uno(guardarDistribucion, preparar(zona, 1, [retirada], cambiosAlmacen))).revision, 2);
    assert.equal(await uno("select id from ubicacion where mueble_id=$1 and mueble_nivel=0 and mueble_ranura=1", [rack]), originalAlmacen);
    await rechazaDistribucion(preparar(zona, 2, [retirada], cambiosAlmacen), /otra persona cambió la estructura/);

    const antesTienda = await uno(`select jsonb_build_object('caras',m.caras,'nombre',m.nombre,'nota1',m.cara1_nota,'nota2',m.cara2_nota,
      'ranuras',(select jsonb_agg(jsonb_build_array(cara,nivel,ranura) order by cara,nivel,ranura) from exhibicion_ranura where mueble_id=m.id))
      from mueble m where id=$1`, [a]);
    const despuesTienda = { ...antesTienda, caras: 2, nota1: "Hacia el pasillo", nota2: "Hacia caja", ranuras: [
      ...antesTienda.ranuras, [2,0,1], [2,0,2], [2,1,1],
    ] };
    const cambiosTienda = [{ id: a, antes: antesTienda, despues: despuesTienda }];
    const lugar = await uno("select id from exhibicion_ranura where mueble_id=$1 and cara=1 and nivel=0 and ranura=1", [a]);
    await db.query("select tienda_exhibir(1,$1)", [lugar]);
    await rechazaDistribucion(preparar(zonaTienda, 2, ambas, cambiosTienda), /Vacía y desbloquea el mueble/);
    const quitarConProducto = { ...antesTienda, ranuras: [[1,0,1]] };
    // Ocupa también la última ranura del nivel inferior. El ajuste la eliminaría.
    const ultima = await uno("select id from exhibicion_ranura where mueble_id=$1 and cara=1 and nivel=0 and ranura=3", [a]);
    await db.query("select tienda_exhibir(1,$1)", [ultima]);
    await rechazaDistribucion(preparar(zonaTienda, 2, ambas, [{ id: a, antes: antesTienda, despues: quitarConProducto }]), /Quita los productos/);
    await db.query("select tienda_quitar_exhibicion(1,$1)", [lugar]);
    await db.query("select tienda_quitar_exhibicion(1,$1)", [ultima]);
    await como(GERENTE);
    await rechazaDistribucion(preparar(zonaTienda, 2, ambas, cambiosTienda), /administrador/);
    await como(ADMIN);
    const resultado = await uno(guardarDistribucion, preparar(zonaTienda, 2, ambas, cambiosTienda));
    assert.equal(resultado.revision, 3);
    assert.equal(await uno("select id from exhibicion_ranura where mueble_id=$1 and cara=1 and nivel=0 and ranura=1", [a]), lugar);
    assert.equal(await uno("select cara2_nota from mueble where id=$1", [a]), "Hacia caja");
    assert.equal(Number(await uno("select count(*) from exhibicion_ranura where mueble_id=$1 and cara=2", [a])), 3);
    assert.equal(await kardex(), antes[2]);
    assert.equal(await stock(), antes[1]);
  } finally {
    await db.exec("rollback");
  }
  console.log("Ajustes OK · niveles, segunda cara, orientación, ubicaciones intactas y reversión");
}
