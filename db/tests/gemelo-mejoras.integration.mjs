// Migraciones del gemelo digital (primera y segunda tanda) sobre un esquema mínimo en PGlite.
// node db/tests/gemelo-mejoras.integration.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const ADMIN = "00000000-0000-0000-0000-000000000001";
const ALMACENERO = "00000000-0000-0000-0000-000000000002";
const GERENTE = "00000000-0000-0000-0000-000000000003";
const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), "utf8");

// El esquema base es el mismo de la prueba de la primera tanda.
const base = leer("./gemelo-digital.integration.mjs").replace(/\r\n/g, "\n");
const esquema = base.slice(base.indexOf("await db.exec(`") + "await db.exec(`".length, base.indexOf("`);\nawait db.exec(readFileSync"))
  .replaceAll("${ADMIN}", ADMIN).replaceAll("${ALMACENERO}", ALMACENERO)
  .replaceAll("${GERENTE}", GERENTE).replaceAll("${CAJERO}", "00000000-0000-0000-0000-000000000004");

const db = await PGlite.create();
await db.exec(esquema);
await db.exec(`
  create table cliente (id bigint primary key, nombre text);
  create table pedido (id bigint primary key, numero text, referencia text, estado text, cliente_id bigint,
    creado_en timestamptz default now());
  create table pedido_linea (id bigint generated always as identity primary key, pedido_id bigint, producto_id bigint,
    cantidad_base numeric, cantidad_despachada numeric, estado text);
  create table venta (id bigint primary key, numero text, estado text, cliente_id bigint, creado_en timestamptz default now());
  create table venta_linea (id bigint generated always as identity primary key, venta_id bigint, producto_id bigint,
    cantidad numeric, kardex_transaccion_id bigint);
`);
await db.exec(leer("../migrations/2026-12-08_gemelo_digital.sql"));
const migracion = leer("../migrations/2026-12-08_gemelo_mejoras.sql");
await db.exec(migracion);

const como = (id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
const uno = async (sql, params) => Object.values((await db.query(sql, params)).rows[0])[0];
const saldo = async (producto, ubicacion) => Number(await uno(
  "select coalesce((select cantidad_base from stock_actual where producto_id = $1 and ubicacion_id = $2), 0)", [producto, ubicacion]));
const kardex = async () => Number(await uno("select count(*) from kardex_transacciones"));
const falla = (sql, params, patron) => assert.rejects(db.query(sql, params), patron);
const ranura = (mueble, nivel, n) => uno(
  "select id::int from ubicacion where mueble_id = $1 and mueble_nivel = $2 and mueble_ranura = $3", [mueble, nivel, n]);
const cajaDe = async (zona, ubicacion, producto) => (await uno("select gemelo_zona($1)", [zona])).muebles
  .flatMap((m) => m.niveles).flatMap((n) => n.ranuras).find((r) => r.ubicacion_id === ubicacion)
  .cajas.find((c) => c.producto_id === producto);

await como(ADMIN);
const hueco = await uno("select id::int from almacen_zona where codigo = 'HUECO'");
const mueble = Number(await uno("select gemelo_mueble_crear($1, null, 4, 3)", [hueco]));
const a = await ranura(mueble, 3, 2);
const b = await ranura(mueble, 2, 1);
const c = await ranura(mueble, 1, 1);
await db.query("select gemelo_colocar(1, $1, 10)", [a]);

// ── Bloqueo ──
await como(ALMACENERO);
await falla("select gemelo_ranura_bloquear($1, 'Rota')", [b], /Solo un administrador puede bloquear/);
await como(ADMIN);
await falla("select gemelo_ranura_bloquear($1, 'Otra')", [b], /Motivo de bloqueo inválido/);
await db.query("select gemelo_ranura_bloquear($1, 'Rota')", [b]);
await falla("select gemelo_colocar(1, $1, 1)", [b], /Ranura bloqueada: Rota/);
await falla("select gemelo_colocar(1, $1, 0)", [b], /Ranura bloqueada: Rota/);
await falla("select gemelo_mover(1, $1, $2)", [a, b], /Ranura bloqueada: Rota/);
assert.equal(await saldo(1, a), 10);
// Una ranura bloqueada sí se puede vaciar.
await db.query("select gemelo_ranura_bloquear($1, 'En limpieza')", [a]);
await db.query("select gemelo_mover(1, $1, $2, 10)", [a, c]);
assert.equal(await saldo(1, c), 10);
await db.query("select gemelo_ranura_desbloquear($1)", [a]);
await db.query("select gemelo_ranura_desbloquear($1)", [b]);
await db.query("select gemelo_ranura_desbloquear($1)", [b]);
assert.equal(Number(await uno("select count(*) from gemelo_evento where ubicacion_id = $1 and tipo = 'DESBLOQUEO'", [b])), 1);
await db.query("select gemelo_mover(1, $1, $2, 10)", [c, a]);

// ── Cambios simultáneos: si el saldo no es el que se veía, no se toca nada ──
let k = await kardex();
const cambio = (error) => /^GEMELO_CAMBIO/.test(error.message) && error.code === "P0001";
await assert.rejects(db.query("select gemelo_mover(1, $1, $2, 9)", [a, b]), cambio);
await assert.rejects(db.query("select gemelo_quitar(1, $1, 9)", [a]), cambio);
await assert.rejects(db.query("select gemelo_conteo_registrar(1, $1, 9, 9)", [a]), cambio);
await assert.rejects(db.query("select gemelo_mover(1, $1, $2, 0)", [b, a]), cambio); // la caja ya no está
assert.equal(await kardex(), k);
assert.equal(await saldo(1, a), 10);
assert.equal(Number(await uno("select count(*) from gemelo_conteo")), 0);

// ── Principal ──
await db.query("select gemelo_colocar(1, $1, 0)", [b]);
await db.query("select gemelo_marcar_principal(1, $1)", [b]);
assert.deepEqual((await db.query("select ubicacion_id::int from producto_ubicacion where producto_id = 1 and es_principal")).rows,
  [{ ubicacion_id: b }]);
let caja = await cajaDe(hueco, b, 1);
assert.deepEqual([caja.es_principal, caja.lugares], [true, 2]);
assert.equal((await uno("select gemelo_producto(1)")).lugares.find((l) => l.ubicacion_id === b).es_principal, true);
await como(GERENTE);
await falla("select gemelo_marcar_principal(1, $1)", [a], /Solo un administrador o un almacenero/);

// ── Último conteo y «Para contar hoy» ──
await como(ALMACENERO);
assert.equal((await cajaDe(hueco, a, 1)).ultimo_conteo_en, null);
await db.query("select gemelo_colocar(2, $1, 0)", [c]);
let hoy = await uno("select gemelo_contar_hoy($1)", [hueco]);
assert.equal(hoy.atrasadas, 3);
// Nunca contadas: primero la que más se movió en 30 días.
assert.equal(hoy.cajas[0].ubicacion_id, a);
await db.query("select gemelo_conteo_registrar(1, $1, 10, 10)", [a]);
await db.exec(`insert into conteo_fisico_inicial (sesion_id, ubicacion_id, presentacion_id, cantidad, factor_a_base_snap, contador, capturado_en)
  values (1, ${b}, 11, 0, 1, 'Beto', now() - interval '45 days')`);
hoy = await uno("select gemelo_contar_hoy($1, 3)", [hueco]);
assert.deepEqual(hoy.cajas.map((x) => x.ubicacion_id), [c, b, a], "nunca contada, la de hace 45 días, la de hoy");
assert.equal(hoy.atrasadas, 2);
assert.equal((await uno("select gemelo_contar_hoy(null, 1)")).cajas.length, 1);
assert.ok((await cajaDe(hueco, b, 1)).ultimo_conteo_en);

assert.deepEqual(await uno("select gemelo_ranura_ver($1)", [a]),
  { ubicacion_id: a, zona_id: hueco, zona: "HUECO", mueble_id: mueble, codigo: "A-3-2" });
await falla("select gemelo_ranura_ver(58)", [], /Esa ranura ya no existe/);
assert.equal(hoy.cajas[0].mueble_id, mueble);

// ── Avance ──
const avance = await uno("select gemelo_avance()");
assert.deepEqual([avance.unidades_ranuras, avance.unidades_por_ubicar, avance.porcentaje], [10, 30, 25]);

// ── Historial ──
await db.query("select gemelo_conteo_registrar(1, $1, 7, 10)", [a]);
await db.query("select gemelo_mover(1, $1, $2, 7)", [a, c]);
const textos = (await uno("select gemelo_historial_ranura($1)", [a])).map((f) => f.texto);
assert.deepEqual(textos.slice(0, 3), [
  "Sacó RESMA CARTA hacia HUECO · A-1-1",
  "Ajuste por conteo · RESMA CARTA: 10 → 7",
  "Conteo correcto · RESMA CARTA",
]);
assert.ok(textos.includes("Colocó RESMA CARTA desde Por ubicar"));
assert.ok(textos.includes("Bloqueó la ranura · En limpieza"));
assert.ok(textos.includes("Desbloqueó la ranura"));
const deB = (await uno("select gemelo_historial_ranura($1)", [b])).map((f) => f.texto);
assert.ok(deB.includes("Asignó RESMA CARTA a la ranura"));
assert.ok(deB.includes("Marcó ubicación principal · RESMA CARTA"));
assert.equal((await uno("select gemelo_historial_ranura($1, 2)", [a])).length, 2);
assert.equal((await uno("select gemelo_historial_ranura($1)", [a]))[0].usuario, "Beto");
await db.query("select gemelo_quitar(2, $1, 0)", [c]);
assert.equal((await uno("select gemelo_historial_ranura($1)", [c]))[0].texto, "Quitó CUADERNO 100% de la ranura");

// Un saldo negativo se mueve con los signos al revés: el texto no se invierte.
await db.exec(`insert into kardex_transacciones (producto_id, ubicacion_id, cantidad, tipo_movimiento) values (2, ${a}, -4, 'SALIDA')`);
await db.query("select gemelo_mover(2, $1, $2)", [a, b]);
assert.equal((await uno("select gemelo_historial_ranura($1)", [a]))[0].texto, "Sacó CUADERNO 100% hacia HUECO · A-2-1");
assert.equal((await uno("select gemelo_historial_ranura($1)", [b]))[0].texto, "Colocó CUADERNO 100% desde HUECO · A-3-2");

// ── Pedidos y ventas directas ──
await db.exec(`
  insert into cliente values (1, 'Colegio Sur');
  insert into producto (id, nombre, sku_interno) values (3, 'TIZA', 'TIZ-1');
  insert into pedido values (7, 'PED-2026-00007', null, 'ABIERTO', 1), (8, 'PED-2026-00008', 'Feria', 'COMPLETADO', 1);
  insert into pedido_linea (pedido_id, producto_id, cantidad_base, cantidad_despachada, estado) values
    (7, 1, 12, 2, 'POR_DESPACHAR'), (7, 3, 5, 0, 'PENDIENTE'), (7, 2, 4, 4, 'DESPACHADA'),
    (7, null, 1, 0, 'PENDIENTE'), (7, 2, 3, 0, 'POR_COMPRAR'), (8, 1, 1, 0, 'POR_DESPACHAR');
  insert into venta values (9, 'VTD-2026-00009', 'ABIERTA', 1), (10, 'VTA-2026-00010', 'ABIERTA', 1);
  insert into venta_linea (venta_id, producto_id, cantidad, kardex_transaccion_id) values
    (9, 1, 2, null), (9, 3, 1, 55), (10, 1, 1, null);
`);
const abiertos = await uno("select gemelo_pedidos_abiertos()");
assert.deepEqual(abiertos.map((p) => [p.tipo, p.numero, p.lineas]).sort(), [["pedido", "PED-2026-00007", 2], ["vtd", "VTD-2026-00009", 1]]);
assert.equal((await uno("select gemelo_pedidos_abiertos('00009')")).length, 1);
const pedido = await uno("select gemelo_ubicar_pedido('pedido', 7)");
assert.deepEqual([pedido.numero, pedido.cliente], ["PED-2026-00007", "Colegio Sur"]);
// La principal (A-2-1) está sin stock: se saca de la que más tiene.
assert.deepEqual(pedido.lineas.map((l) => [l.n, l.producto_id, l.cantidad_pendiente_base, l.codigo, l.cantidad_en_ranura, l.otras_ubicaciones]),
  [[1, 1, 10, "A-1-1", 7, 1], [2, 3, 5, null, null, 0]]);
await db.query("select gemelo_colocar(1, $1, 1)", [b]);
assert.equal((await uno("select gemelo_ubicar_pedido('pedido', 7)")).lineas[0].codigo, "A-2-1", "la principal con stock manda");
assert.equal((await uno("select gemelo_ubicar_pedido('vtd', 9)")).lineas.length, 1);
await falla("select gemelo_ubicar_pedido('otro', 7)", [], /Tipo de documento inválido/);

// anon no ejecuta ninguna función del gemelo y no hay sobrecargas.
assert.deepEqual((await db.query(`select p.oid::regprocedure::text f from pg_proc p
  where (p.proname like 'gemelo\\_%' or p.pronamespace = 'gemelo'::regnamespace)
    and has_function_privilege('anon', p.oid, 'execute')`)).rows, []);
assert.deepEqual((await db.query(`select proname from pg_proc where proname like 'gemelo\\_%'
  group by proname having count(*) > 1`)).rows, []);

// El ensayo comentado de la migración corre y termina en excepción.
const ensayo = migracion.slice(migracion.indexOf("do $ensayo2$"), migracion.lastIndexOf("$ensayo2$;") + "$ensayo2$;".length);
await como(ADMIN);
await db.exec("insert into kardex_transacciones (producto_id, ubicacion_id, cantidad, tipo_movimiento) values (1, 58, 10, 'ENTRADA')");
await assert.rejects(db.exec(ensayo), (error) => {
  console.log(error.message);
  return /^ENSAYO2: colocar «Ranura bloqueada: Rota»; mover «Ranura bloqueada: Rota»; esperado distinto «GEMELO_CAMBIO.*kardex (\d+) -> \1 .*principales 1 /.test(error.message);
});

const parcialRuta = "20261214120000_gemelo_mover_parcial";
const parcialSQL = leer("../../supabase/migrations/" + parcialRuta + ".sql");
const parcialEnsayo = leer("../../supabase/ensayos/" + parcialRuta + "_ENSAYO.sql");
assert.ok(parcialEnsayo.replaceAll("\r","").includes(parcialSQL.trim().replaceAll("\r","")));
await assert.rejects(db.exec(parcialEnsayo), /ENSAYO OK · origen y destino asignados · sin movimientos de kardex/);
await db.exec("rollback");
assert.equal(await uno("select to_regprocedure('gemelo_mover_parcial(bigint,bigint,bigint,numeric,numeric)')"),null);
await db.exec(parcialSQL);
const [parcialPermisos] = (await db.query(leer("../../supabase/tests/" + parcialRuta + "_VERIFICAR.sql"))).rows;
assert.ok(parcialPermisos.prosecdef && !parcialPermisos.anon && parcialPermisos.autenticado && parcialPermisos.servicio);
const moverParcial = "select gemelo_mover_parcial(1,$1,$2,$3,$4)";
const cuentaKardex = () => uno("select count(*) from kardex_transacciones");
const saldoRanura = id => uno("select gemelo.saldo(1,$1)::float8",[id]);
assert.equal(await saldoRanura(c),7);
await como(GERENTE);
await falla(moverParcial,[c,a,2,7],/acceso|Solo|permiso/i);
await como(ADMIN);
await falla(moverParcial,[c,a,2,8],/GEMELO_CAMBIO/);
await falla(moverParcial,[c,a,7,7],/menor que el saldo/);
await falla(moverParcial,[c,a,2,null],/Saldo de origen requerido/);
await db.query("select gemelo_ranura_bloquear($1,'Rota')",[a]);
await falla(moverParcial,[c,a,2,7],/Ranura bloqueada/);
await db.query("select gemelo_ranura_desbloquear($1)",[a]);
await db.query("select gemelo_marcar_principal(1,$1)",[c]);
const antesParcial=Number(await cuentaKardex());
await db.query(moverParcial,[c,a,2.5,7]);
assert.deepEqual([await saldoRanura(c),await saldoRanura(a)],[4.5,2.5]);
assert.equal(Number(await cuentaKardex()),antesParcial+2);
assert.equal(await uno("select es_principal from producto_ubicacion where producto_id=1 and ubicacion_id=$1",[c]),true);
await db.query(moverParcial,[c,b,0,4.5]);
assert.equal(await saldoRanura(c),4.5);
assert.equal(Number(await cuentaKardex()),antesParcial+2);
console.log("Traslado parcial OK · saldo, principal, permisos, bloqueo, revisión y solo asignación");

console.log("OK gemelo mejoras");
await db.close();
