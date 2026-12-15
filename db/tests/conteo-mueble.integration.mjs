// Migración 2026-12-09_gemelo_tienda.sql sobre el esquema mínimo del gemelo en PGlite.
// node db/tests/gemelo-tienda.integration.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const ADMIN = "00000000-0000-0000-0000-000000000001";
const ALMACENERO = "00000000-0000-0000-0000-000000000002";
const GERENTE = "00000000-0000-0000-0000-000000000003";
const CAJERO = "00000000-0000-0000-0000-000000000004";
const REPONEDOR = "00000000-0000-0000-0000-000000000005";
const VENDEDOR = "00000000-0000-0000-0000-000000000006";
const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), "utf8");

// El esquema base es el mismo de la prueba de la primera tanda.
const base = leer("./gemelo-digital.integration.mjs").replace(/\r\n/g, "\n");
const esquema = base.slice(base.indexOf("await db.exec(`") + "await db.exec(`".length, base.indexOf("`);\nawait db.exec(readFileSync"))
  .replaceAll("${ADMIN}", ADMIN).replaceAll("${ALMACENERO}", ALMACENERO)
  .replaceAll("${GERENTE}", GERENTE).replaceAll("${CAJERO}", CAJERO);

const db = await PGlite.create();
await db.exec(esquema);
await db.exec(`create schema inventario_control;
  create table inventario_control.sesion(id bigint primary key, ubicacion_id bigint, sucursal_id bigint, estado text);
  create table inventario_control.producto(sesion_id bigint, producto_id bigint);`);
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
await db.exec(leer("../migrations/2026-12-08_gemelo_mejoras.sql"));

// Tienda con su PISO, mínimos por sucursal y la solicitud de traslado vigente (resumida).
await db.exec(`
  insert into sucursal values (2, 'Tienda');
  alter table sucursal add column activo boolean not null default true;
  alter table sucursal add column tipo text not null default 'fisica';
  create table auth.users (id uuid primary key);
  insert into auth.users (id) values ('${ADMIN}'), ('${ALMACENERO}'), ('${GERENTE}'), ('${REPONEDOR}'), ('${VENDEDOR}');
  insert into ubicacion (id, codigo_zona, sucursal_id) values (70, 'PISO', 2), (71, 'ESTANTE', 1);
  insert into perfil (id, nombre, rol, sucursal_id) values
    ('${REPONEDOR}', 'Rita', 'reponedor', 2), ('${VENDEDOR}', 'Vico', 'vendedor', 2);
  insert into producto (id, nombre, sku_interno, tipo) values
    (3, 'COLORES 12', 'COL-12', 'producto'), (4, 'LIBRO LECTURA', 'LIB-1', 'libro'), (5, 'GOMA', 'GOM-1', 'producto');
  insert into presentacion values (13, 3, 1, true), (14, 4, 1, true), (15, 5, 1, true);
  alter table presentacion add column nombre text;
  create table producto_sucursal (producto_id bigint, sucursal_id bigint, se_vende boolean default true,
    control_stock text, stock_min numeric, punto_reorden numeric, primary key (producto_id, sucursal_id));
  insert into producto_sucursal (producto_id, sucursal_id, stock_min) values (1, 2, 10), (3, 2, 4), (4, 2, 2), (1, 1, 99);
  create table solicitud_traslado (id bigint generated always as identity primary key, motivo text not null,
    estado text not null default 'SOLICITADO', sucursal_origen_id bigint not null, sucursal_destino_id bigint not null,
    referencia text, nota text, solicitado_por varchar, solicitado_en timestamptz not null default now(), numero text);
  create table solicitud_traslado_linea (id bigint generated always as identity primary key, solicitud_id bigint not null,
    producto_id bigint not null, presentacion_id bigint, cantidad_presentacion numeric, cantidad_base numeric not null,
    estado text not null default 'POR_DESPACHAR');
  create function traslado_autorizar(p_sucursal bigint,p_accion text) returns text language sql as $$ select 'fixture' $$;
  create function crear_solicitud_traslado(p_motivo text, p_lineas jsonb, p_usuario text default null,
    p_sucursal_origen_id bigint default 1, p_sucursal_destino_id bigint default 2, p_referencia text default null,
    p_nota text default null) returns bigint language plpgsql as $$
  declare v_id bigint; v_linea jsonb;
  begin
    perform traslado_autorizar(p_sucursal_destino_id,'crear');
    insert into solicitud_traslado (motivo, sucursal_origen_id, sucursal_destino_id, referencia, nota, solicitado_por)
    values (p_motivo, p_sucursal_origen_id, p_sucursal_destino_id, p_referencia, p_nota, p_usuario) returning id into v_id;
    update solicitud_traslado set numero = 'TR-' || lpad(v_id::text, 4, '0') where id = v_id;
    for v_linea in select * from jsonb_array_elements(p_lineas) loop
      insert into solicitud_traslado_linea (solicitud_id, producto_id, cantidad_base)
      values (v_id, (v_linea->>'producto_id')::bigint, (v_linea->>'cantidad_base')::numeric);
    end loop;
    return v_id;
  end $$;
  insert into kardex_transacciones (producto_id, ubicacion_id, cantidad, tipo_movimiento) values
    (1, 70, 7, 'ENTRADA'), (3, 70, 12, 'ENTRADA'), (5, 70, 0.5, 'ENTRADA'), (1, 71, 25, 'ENTRADA');
`);
const migracion = leer("../migrations/2026-12-09_gemelo_tienda.sql");
await db.exec(migracion);
await db.exec(leer("../migrations/2026-12-10_en_tienda_reportes.sql"));
await db.exec(leer("../migrations/2026-12-10_tareas_reposicion_tienda.sql"));
const verificadorAsignacion = leer("../migrations/2026-12-11_VERIFICAR_asignacion_muebles.sql");
const estadoAntesAsignacion = (await db.query(verificadorAsignacion)).rows;
assert.ok(estadoAntesAsignacion.filter(x => x.migracion === "prerrequisito").every(x => x.existe),
  "el verificador debe marcar todos los prerrequisitos como existentes antes de la migración");
assert.ok(estadoAntesAsignacion.filter(x => x.migracion === "asignacion_muebles").every(x => !x.existe),
  `el verificador debe marcar toda la migración nueva como pendiente antes de aplicarla: ${JSON.stringify(estadoAntesAsignacion.filter(x => x.migracion === "asignacion_muebles" && x.existe))}`);
await db.exec(leer("../migrations/2026-12-11_asignacion_muebles_reponedor.sql"));
const estadoDespuesAsignacion = (await db.query(verificadorAsignacion)).rows;
assert.ok(estadoDespuesAsignacion.every(x => x.existe),
  `el verificador debe marcar todo como existente tras la migración: ${JSON.stringify(estadoDespuesAsignacion.filter(x => !x.existe))}`);
await db.exec(leer("../migrations/2026-12-12_restaurar_traslados_reponedor.sql"));

const como = (id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
const uno = async (sql, params) => Object.values((await db.query(sql, params)).rows[0])[0];
const falla = (sql, params, patron) => assert.rejects(db.query(sql, params), patron);
const kardex = async () => Number(await uno("select count(*) from kardex_transacciones"));
const stock = async () => JSON.stringify((await db.query(
  "select producto_id, ubicacion_id, cantidad_base::text from stock_actual order by 1, 2")).rows);
const ranura = (mueble, cara, nivel, n) => uno(
  "select id::int from exhibicion_ranura where mueble_id = $1 and cara = $2 and nivel = $3 and ranura = $4", [mueble, cara, nivel, n]);
const gemelo = () => uno("select tienda_gemelo()");
const productosDe = (g) => g.muebles.flatMap((m) => m.lados).flatMap((l) => l.niveles).flatMap((n) => n.ranuras)
  .flatMap((r) => r.productos.map((p) => ({ ...p, codigo: r.codigo, ranura_id: r.id })));

// ── Semilla y separación del almacén ──

await db.exec(leer('../migrations/2026-12-12_tienda_total_firmado.sql'));
await db.exec(leer('../migrations/2026-12-12_conteo_por_mueble.sql'));
await como(ADMIN);
const m=await uno("select tienda_mueble_crear(null,'Piloto','pared',1,2,3)");
const rs=(await db.query('select id from exhibicion_ranura where mueble_id=$1 order by id',[m])).rows;
await db.query('select tienda_exhibir(1,$1)',[rs[0].id]);
await db.query('select tienda_exhibir(1,$1)',[rs[1].id]);
const ep=await uno('select id from exhibicion_producto where ranura_id=$1',[rs[0].id]);
const antes=await stock(), nk=await kardex();
await como(REPONEDOR);
const cero=await uno('select tienda_conteo_lugar_registrar($1,0)',[ep]);
let ls=await uno('select tienda_conteo_lugares(1)');
assert.equal(ls.filter(l=>l.cantidad!==null).length,1);assert.equal(Number(ls[0].cantidad),0);
const rec=await uno('select tienda_conteo_lugar_registrar($1,8)',[ep]);
ls=await uno('select tienda_conteo_lugares(1)');assert.equal(Number(ls[0].anterior_cantidad),0);
await falla("select tienda_conteo_lugar_anular($1,'error')",[rec],/Solo supervis/);
await como(ADMIN);
await db.query("select tienda_conteo_lugar_anular($1,'error de captura')",[rec]);
assert.equal(Number((await uno('select tienda_conteo_lugares(1)'))[0].cantidad),0);
await db.query('select tienda_mover_exhibicion(1,$1,$2)',[rs[0].id,rs[2].id]);
assert.equal((await uno('select tienda_conteo_lugares(1)')).filter(l=>l.cantidad!==null).length,0);
assert.equal((await uno('select tienda_conteo_lugar_historial(1)')).length,2);
await como(VENDEDOR);await falla('select tienda_conteo_lugar_registrar($1,1)',[ep],/Solo admin/);
assert.equal(await stock(),antes);assert.equal(await kardex(),nk);
await como(ADMIN);
const dest=await uno('select id from exhibicion_producto where ranura_id=$1',[rs[2].id]);
await db.query("insert into tienda_asignacion(reponedor_id,fecha,turno,mueble_id,creado_por) values($1,(now() at time zone 'America/La_Paz')::date,coalesce(tienda_turno_actual(),'MANANA'),$2,$3)",[REPONEDOR,m,ADMIN]);
await como(REPONEDOR);
await db.query('select tienda_conteo_lugar_registrar($1,2)',[dest]);
await db.query("update exhibicion_producto set creado_en=now()-interval '9 days'");
await db.query("update tienda_conteo_lugar set contado_en=now()-interval '8 days' where id=(select max(id) from tienda_conteo_lugar)");
assert.ok((await uno('select tienda_conteo_lugares(1)')).some(l=>l.antiguo));
await db.query("insert into kardex_transacciones(producto_id,ubicacion_id,cantidad,tipo_movimiento) values(1,70,-1,'SALIDA')");
assert.ok((await uno('select tienda_conteo_lugares(1)')).some(l=>l.movimientos_posteriores));
await como(ADMIN);
const otro=await uno("select tienda_mueble_crear(null,'Otro','pared',1,1,1)");
const otraR=await uno('select id from exhibicion_ranura where mueble_id=$1',[otro]);
await db.query('select tienda_exhibir(1,$1)',[otraR]);
const otraE=await uno('select id from exhibicion_producto where ranura_id=$1',[otraR]);
await como(REPONEDOR);
if(await uno('select tienda_turno_actual()')!==null) await falla('select tienda_conteo_lugar_registrar($1,3)',[otraE],/fuera de tu/);
await como(ADMIN);
// El resumen consulta solo los lugares vigentes habilitados para el usuario.
const resumenRuta = "20261213223000_gemelo_tienda_conteo_hoy";
const resumenSql = leer("../../supabase/migrations/" + resumenRuta + ".sql");
const resumenEnsayo = leer("../../supabase/ensayos/" + resumenRuta + "_ENSAYO.sql");
assert.ok(resumenEnsayo.replaceAll("\r","").includes(resumenSql.trim().replaceAll("\r","")));
await assert.rejects(db.exec(resumenEnsayo), /ENSAYO OK · pendientes \d+ · muestra \d+/);
await db.exec("rollback");
assert.equal(await uno("select to_regprocedure('public.tienda_conteo_hoy(integer)')"),null);
await db.exec(resumenSql);
const permisosResumen = (await db.query(leer("../../supabase/tests/" + resumenRuta + "_VERIFICAR.sql"))).rows;
assert.equal(permisosResumen.length, 2);
assert.ok(permisosResumen.every(p=>p.prosecdef && !p.anon && p.autenticado && p.servicio));

// Una sesión tomada ya puede enviarse. Esta regresión corre aunque el reloj esté fuera de turno.
await db.exec("begin");
try {
  const propuestas = await uno("select tienda_conteo_lugares(1)");
  const filas = propuestas.filter(l=>l.mueble_id===m).map(l=>({ asignacion_id:l.asignacion_id,cantidad:0 }));
  assert.equal(filas.length, 2);
  const cicloPrueba = await uno(`insert into tienda_conteo_ciclico(mueble_id,ciclo_fecha,turno,estado,tomado_por,tomado_en,productos)
    values($1,current_date-1,'MANANA','TOMADO',$2,now(),$3) returning id`,[m,ADMIN,JSON.stringify(filas)]);
  const enviar = "select tienda_conteo_ciclico_enviar($1,$2)";
  await db.exec("savepoint intento_ciclo");
  await falla(enviar,[cicloPrueba,JSON.stringify([filas[0],filas[0]])],/Cuenta cada ranura una sola vez/);
  await db.exec("rollback to intento_ciclo; release intento_ciclo");
  const saldoCiclo = await stock(), kardexCiclo = await kardex();
  await db.query(enviar,[cicloPrueba,JSON.stringify(filas)]);
  assert.equal(await uno("select estado from tienda_conteo_ciclico where id=$1",[cicloPrueba]),"COMPLETADO");
  assert.equal(await stock(),saldoCiclo);
  assert.equal(await kardex(),kardexCiclo);
} finally { await db.exec("rollback"); }

const turnoActual=await uno('select tienda_turno_actual()');
if(turnoActual){
 const ciclo=await uno("insert into tienda_conteo_ciclico(mueble_id,ciclo_fecha,turno) values($1,(now() at time zone 'America/La_Paz')::date,$2) returning id",[m,turnoActual]);
 await db.query('select tienda_conteo_ciclico_tomar($1)',[ciclo]);
 const capturas=await uno('select productos from tienda_conteo_ciclico where id=$1',[ciclo]);
 assert.equal(capturas.length,2); assert.equal(new Set(capturas.map(p=>p.asignacion_id)).size,2);
 const tareasAntes=await uno("select count(*) from tarea_reposicion_tienda where estado='DIFERENCIA'");
 await db.query('select tienda_conteo_ciclico_enviar($1,$2)',[ciclo,JSON.stringify(capturas.map(p=>({...p,cantidad:0})))]);
 assert.equal(await uno("select count(*) from tarea_reposicion_tienda where estado='DIFERENCIA'"),tareasAntes);
 await falla('select tienda_conteo_ciclico_enviar($1,$2)',[ciclo,'[]'],/no disponible/);
}
await db.exec(leer('../migrations/2026-12-12b_conteo_mueble_ajuste.sql'));
await db.exec("insert into ubicacion(id,codigo_zona,sucursal_id) values(27,'SALON',2) on conflict(id) do update set sucursal_id=2,activo=true");
// New adjustment contract; database is exclusively an in-memory PGlite instance.
await como(ADMIN);
await db.exec('delete from exhibicion_producto where producto_id=1');
await db.query('select tienda_exhibir(1,$1)',[rs[0].id]);
await db.query('select tienda_exhibir(1,$1)',[rs[1].id]);
const es=(await db.query('select id from exhibicion_producto where producto_id=1 order by id')).rows;
const revisar=(revision=null)=>uno('select tienda_conteo_mueble_revisar(1,$1)',[revision]);
const contar=(i,n)=>uno('select tienda_conteo_lugar_registrar($1,$2)',[es[i].id,n]);
await contar(0,0);
assert.equal((await revisar()).estado,'INCOMPLETO');
const saldoAntes=Number(await uno('select gemelo.tienda_saldo(1)'));
await contar(1,20);
let propuesta=await revisar();assert.equal(propuesta.estado,'CONFIRMAR');
assert.equal(Number(await uno('select gemelo.tienda_saldo(1)')),saldoAntes);
await como(REPONEDOR);
const actualizado=await revisar(propuesta.revision);assert.equal(actualizado.estado,'CONFIRMADO');
assert.equal(Number(await uno('select gemelo.tienda_saldo(1)')),20);
const kDespues=await kardex();
assert.equal((await revisar(propuesta.revision)).estado,'CONFIRMADO');assert.equal(await kardex(),kDespues);
await contar(0,0);await contar(1,20);
assert.equal((await revisar()).estado,'CONFIRMADO'); // matching, automatic
await contar(1,19);propuesta=await revisar();
await db.exec("insert into kardex_transacciones(producto_id,ubicacion_id,cantidad,tipo_movimiento) values(1,70,-1,'SALIDA')");
assert.equal((await revisar(propuesta.revision)).estado,'INCOMPLETO');
assert.equal(Number(await uno('select gemelo.tienda_saldo(1)')),19); // sale remains free
await contar(0,0);await contar(1,0);propuesta=await revisar();
assert.equal(propuesta.contado,0);await revisar(propuesta.revision);
assert.equal(Number(await uno('select gemelo.tienda_saldo(1)')),0);
await db.exec("insert into kardex_transacciones(producto_id,ubicacion_id,cantidad,tipo_movimiento) values(1,70,-4,'SALIDA')");
await contar(0,0);await contar(1,2);propuesta=await revisar();await revisar(propuesta.revision);
assert.equal(Number(await uno('select gemelo.tienda_saldo(1)')),2);
await db.exec("update tienda_conteo_lugar set contado_en=clock_timestamp()-interval '2 days' where id in(select unnest(conteos) from tienda_conteo_mueble_revision order by id desc limit 1)");
await contar(0,0);assert.equal((await revisar()).estado,'INCOMPLETO');
await como(VENDEDOR);await falla('select tienda_conteo_mueble_revisar(1)',[],/Sin permiso/);
await como(ADMIN);
await db.exec(leer('./ENSAYO_conteo_mueble_ajuste.sql'));
console.log('Ajuste PGlite OK: parcial, diferencia guardada, reponedor confirma, doble env?o, coincide, venta intermedia libre, cero, negativo, vigencia, permisos');
console.log('B1 PGlite OK: cero, parcial, recuento, anulación, mover, permisos, stock/kardex');
await db.exec(leer('./ENSAYO_conteo_por_mueble.sql'));

const muebleResumen = await uno("select tienda_mueble_crear(null,'Resumen','pared',1,1,4)");
const lugaresResumen = (await db.query("select id from exhibicion_ranura where mueble_id=$1 order by id",[muebleResumen])).rows;
await db.query("select tienda_exhibir(3,$1)",[lugaresResumen[0].id]);
await db.query("select tienda_exhibir(3,$1)",[lugaresResumen[1].id]);
await db.query("select tienda_exhibir(5,$1)",[lugaresResumen[2].id]);
const resumenInicio = await uno("select tienda_conteo_hoy(20)");
const [sinConteo, conMovimientos, reciente] = await Promise.all(lugaresResumen.slice(0,3).map(l =>
  uno("select id from exhibicion_producto where ranura_id=$1",[l.id])));
await db.query("update exhibicion_producto set creado_en=now()-interval '9 days' where id=$1",[conMovimientos]);
const movido = await uno("select tienda_conteo_lugar_registrar($1,2)",[conMovimientos]);
await uno("select tienda_conteo_lugar_registrar($1,0)",[reciente]);
await db.query("update tienda_conteo_lugar set contado_en=now()-interval '30 minutes' where id=$1",[movido]);
await db.exec("insert into kardex_transacciones(producto_id,ubicacion_id,cantidad,tipo_movimiento) values(3,70,1,'ENTRADA')");
const revisarResumen = () => uno("select tienda_conteo_hoy(20)");
const pendientes = (await revisarResumen()).lugares;
assert.equal(pendientes.find(l=>l.asignacion_id===sinConteo)?.motivo,"sin_conteo");
assert.equal(pendientes.find(l=>l.asignacion_id===conMovimientos)?.motivo,"movimientos");
assert.equal(pendientes.find(l=>l.asignacion_id===reciente),undefined,"un conteo reciente sin movimientos posteriores no se propone");
// Simula antigüedad para un producto sin movimientos de Tienda posteriores.
await db.query("select tienda_exhibir(4,$1)",[lugaresResumen[3].id]);
const libroExhibido=await uno("select id from exhibicion_producto where ranura_id=$1",[lugaresResumen[3].id]);
await db.query("update exhibicion_producto set creado_en=now()-interval '9 days' where id=$1",[libroExhibido]);
const libroContado=await uno("select tienda_conteo_lugar_registrar($1,0)",[libroExhibido]);
await db.query("update tienda_conteo_lugar set contado_en=now()-interval '8 days' where id=$1",[libroContado]);
const resumenCompleto=await revisarResumen();
assert.equal(resumenCompleto.lugares.find(l=>l.asignacion_id===libroExhibido)?.motivo,"antiguo");
assert.equal(resumenCompleto.pendientes,resumenInicio.pendientes);
const limitado=await uno("select tienda_conteo_hoy(1)");
assert.equal(limitado.pendientes,resumenCompleto.pendientes);
assert.deepEqual(limitado.lugares,resumenCompleto.lugares.slice(0,1));
await falla("select tienda_conteo_hoy(21)",[],/admite entre 1 y 20/);
await como(VENDEDOR);
await falla("select tienda_conteo_hoy(3)",[],/Solo admin o reponedor/);
await como(REPONEDOR);
if (await uno("select tienda_turno_actual()")!==null) {
  assert.ok((await revisarResumen()).lugares.every(l=>![sinConteo,conMovimientos,libroExhibido].includes(l.asignacion_id)),
    "los muebles fuera de la asignación no aparecen");
}
console.log("Resumen de conteo OK · permisos, asignación, orden y límite");
await db.close();
