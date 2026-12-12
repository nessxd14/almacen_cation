// MigraciÃƒÂ³n 2026-12-09_gemelo_tienda.sql sobre el esquema mÃƒÂ­nimo del gemelo en PGlite.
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

// Tienda con su PISO, mÃƒÂ­nimos por sucursal y la solicitud de traslado vigente (resumida).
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


await db.exec('create table public.tienda_conteo_ciclico(id bigint, mueble_id bigint, tomado_por uuid, estado text, productos jsonb, completado_en timestamptz);');

await db.exec(`insert into ubicacion(id,codigo_zona,sucursal_id) values(27,'SALÃƒâ€œN',2),(63,'OTRA',2),(64,'OTRA',2);
 update ubicacion set activo=false where id=70;
 select set_config('request.jwt.claim.sub','${ADMIN}',false);`);
// Sustituir el ajuste permisivo de la fixture por nÃºcleo y wrapper restringidos.
// El wrapper es el SQL versionado real; se invoca como authenticated para no
// entrar en la excepciÃ³n postgres/service_role del entorno de laboratorio.
const ajusteOriginal = base.match(/  create function registrar_ajuste\([\s\S]*?end \$\$;/)[0];
await db.exec('create schema traslado_qr');
await db.exec(ajusteOriginal.replace('function registrar_ajuste(', 'function traslado_qr.registrar_ajuste(').replace('language plpgsql as', 'language plpgsql set search_path=pg_catalog,public,pg_temp as')
 .replace(/\bbegin\b/, `begin
      if p_objetivo<0 then raise exception 'El objetivo de ajuste no puede ser negativo'; end if;
      perform gemelo.bloquear(p_producto_id,p_ubicacion_id);`));
const wrapper = leer('../../supabase/migrations/20261109215035_proteger_ajustes_kardex.sql')
 .match(/create function public.registrar_ajuste\([\s\S]*?\$ajuste\$;/)[0]
 .replace('create function','create or replace function')
 .replaceAll('p_cantidad_base_objetivo', 'p_objetivo'); // conservar nombre de parÃ¡metro de fixture
await db.exec(wrapper);
const invocar = async (sql, params) => {
 await db.exec('set role authenticated');
 try { return await db.query(sql,params); } finally { await db.exec('reset role'); }
};
await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`);
await assert.rejects(invocar('select registrar_ajuste(1,27,-12,\'prueba\')'),/objetivo.*negativo/);
await db.exec(`select set_config('request.jwt.claim.sub','${REPONEDOR}',false)`);
await assert.rejects(invocar('select registrar_ajuste(1,71,0,\'prueba\')'),/No tienes permiso/);
await assert.rejects(invocar('select registrar_ajuste(1,27,0,\'prueba\')'),/No tienes permiso/);
// Producto negativo para el ensayo ejecutable; se limpia antes de los repartos.
await db.exec("insert into kardex_transacciones(producto_id,ubicacion_id,cantidad,tipo_movimiento) values(1,27,-20,'AJUSTE'),(1,63,8,'ENTRADA'),(1,64,7,'ENTRADA')");
// El ensayo instala el DDL completo y debe abortar al mostrar los valores.
await assert.rejects(db.exec(leer('./2026-12-12_ENSAYO_tienda_total_firmado.sql')), /ENSAYO OK/);
await db.exec('rollback');
assert.equal((await db.query("select to_regclass('public.tienda_conteo_detalle') t")).rows[0].t,null);
const nueva=leer('../migrations/2026-12-12_tienda_total_firmado.sql');
const cuerpo=nueva.match(/create or replace function public.tienda_conteo_registrar[\s\S]*?end \$\$;/)[0];
assert.doesNotMatch(cuerpo,/insert into public\.stock_actual|public\.registrar_ajuste\(/i);
await db.exec(nueva);
await db.exec('delete from stock_actual where producto_id=1 and ubicacion_id in (27,63,64)');
for (const actor of [VENDEDOR,CAJERO]) {
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
 await assert.rejects(invocar('select tienda_conteo_registrar(1,0,0)'),/Solo un administrador o un reponedor/);
}
await db.exec(`select set_config('request.jwt.claim.sub','${REPONEDOR}',false)`);
async function caso(saldos,contado,esperado) {
 await db.exec('begin');
 try {
 await db.exec('delete from stock_actual where producto_id=1');
 for(let i=0;i<3;i++) await db.query('insert into stock_actual(producto_id,ubicacion_id,cantidad_base) values(1,$1,$2)',[[27,63,64][i],saldos[i]]);
 await invocar('select tienda_conteo_registrar(1,$1,$2)',[contado,saldos.reduce((a,b)=>a+b,0)]);
 const r=await db.query('select cantidad_base from stock_actual where producto_id=1 order by ubicacion_id');
 assert.deepEqual(r.rows.map(x=>Number(x.cantidad_base)),esperado);
 assert.equal(Number((await db.query('select count(*) n from tienda_conteo_detalle')).rows[0].n),3);
 const movs=await db.query(`select k.cantidad,d.saldo_final-d.saldo_antes delta,k.fecha_efectiva=current_date fecha,
   k.referencia,k.motivo,k.creado_por from tienda_conteo_detalle d join kardex_transacciones k on k.id=d.kardex_id`);
 for (const m of movs.rows) {
   assert.equal(Number(m.cantidad),Number(m.delta));
   assert.equal(m.fecha,true); assert.equal(m.referencia,'GEMELO TIENDA');
   assert.equal(m.motivo,'Conteo Total Tienda'); assert.equal(m.creado_por,'Rita');
 }
 } finally { await db.exec('rollback'); }
}
await caso([10,8,7],12,[0,5,7]);
await caso([-5,8,7],4,[-5,2,7]);
await caso([-20,8,7],3,[-12,8,7]);
await caso([10,8,7],0,[0,0,0]);
await caso([10,8,7],25,[10,8,7]);
await db.exec(`create function fallo() returns trigger language plpgsql as $$begin if new.ubicacion_id=63 then raise exception 'fallo inducido'; end if; return new; end$$;
create trigger fallo before insert on kardex_transacciones for each row execute function fallo();
insert into stock_actual(producto_id,ubicacion_id,cantidad_base) values(1,27,10),(1,63,8),(1,64,7);`);
const antes=JSON.stringify((await db.query('select * from stock_actual order by producto_id,ubicacion_id')).rows);
await assert.rejects(invocar('select tienda_conteo_registrar(1,12,25)'),/fallo inducido/);
assert.equal(JSON.stringify((await db.query('select * from stock_actual order by producto_id,ubicacion_id')).rows),antes);
assert.equal(Number((await db.query('select count(*) n from tienda_conteo_detalle')).rows[0].n),0);
await db.exec('drop trigger fallo on kardex_transacciones');
// Conteo con fila ausente: conserva detalle sin crear stock cero.
await db.exec('delete from stock_actual where producto_id=1 and ubicacion_id=64');
await invocar('select tienda_conteo_registrar(1,12,18)');
assert.equal(Number((await db.query('select gemelo.tienda_saldo(1) s')).rows[0].s),12);
assert.equal((await db.query('select * from stock_actual where producto_id=1 and ubicacion_id=64')).rows.length,0);
// Un movimiento normal posterior no debe ser rechazado ni alterado por el conteo.
await db.exec("insert into kardex_transacciones(producto_id,ubicacion_id,cantidad,tipo_movimiento) values(1,63,-2,'SALIDA')");
assert.equal(Number((await db.query('select gemelo.tienda_saldo(1) s')).rows[0].s),10);
assert.equal(Number((await db.query("select count(*) n from pg_trigger where tgname='tienda_proteger_conteo'")).rows[0].n),0);
// Stock agregado con signo: sin catÃ¡logo ajeno, ceros ni ubicaciones inactivas.
await db.exec(`insert into stock_actual(producto_id,ubicacion_id,cantidad_base) values(3,27,-3),(4,27,2),(4,63,-2)`);
const g=(await db.query('select tienda_gemelo() g')).rows[0].g;
assert.deepEqual(g.sin_ubicacion.map(p=>p.id).sort((a,b)=>a-b),[1,3]);
assert.equal(Number(g.sin_ubicacion.find(p=>p.id===3).stock_tienda),-3);
assert.ok(!g.sin_ubicacion.some(p=>p.id===5)); // solo tenÃ­a stock en 70, inactiva
console.log('Total Tienda OK: ensayo reponedor/negativo y rollback DDL; 5 repartos con reponedor; permisos restringidos; fallo atÃ³mico; fila ausente sin escritura directa; movimiento posterior; lista agregada');
await db.close();

