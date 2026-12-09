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
  insert into ubicacion (id, codigo_zona, sucursal_id) values (70, 'PISO', 2), (71, 'ESTANTE', 1);
  insert into perfil (id, nombre, rol, sucursal_id) values
    ('${REPONEDOR}', 'Rita', 'reponedor', 2), ('${VENDEDOR}', 'Vico', 'vendedor', 2);
  insert into producto (id, nombre, sku_interno, tipo) values
    (3, 'COLORES 12', 'COL-12', 'producto'), (4, 'LIBRO LECTURA', 'LIB-1', 'libro'), (5, 'GOMA', 'GOM-1', 'producto');
  insert into presentacion values (13, 3, 1, true), (14, 4, 1, true), (15, 5, 1, true);
  create table producto_sucursal (producto_id bigint, sucursal_id bigint, se_vende boolean default true,
    control_stock text, stock_min numeric, punto_reorden numeric, primary key (producto_id, sucursal_id));
  insert into producto_sucursal (producto_id, sucursal_id, stock_min) values (1, 2, 10), (3, 2, 4), (4, 2, 2), (1, 1, 99);
  create table solicitud_traslado (id bigint generated always as identity primary key, motivo text not null,
    estado text not null default 'SOLICITADO', sucursal_origen_id bigint not null, sucursal_destino_id bigint not null,
    referencia text, nota text, solicitado_por varchar, solicitado_en timestamptz not null default now(), numero text);
  create table solicitud_traslado_linea (id bigint generated always as identity primary key, solicitud_id bigint not null,
    producto_id bigint not null, presentacion_id bigint, cantidad_presentacion numeric, cantidad_base numeric not null,
    estado text not null default 'POR_DESPACHAR');
  create function crear_solicitud_traslado(p_motivo text, p_lineas jsonb, p_usuario text default null,
    p_sucursal_origen_id bigint default 1, p_sucursal_destino_id bigint default 2, p_referencia text default null,
    p_nota text default null) returns bigint language plpgsql as $$
  declare v_id bigint; v_linea jsonb;
  begin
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
assert.equal(await uno("select gemelo_modo from sucursal where id = 2"), "exhibicion");
assert.equal(await uno("select gemelo_modo from sucursal where id = 1"), "stock");
await como(ADMIN);
const zonaTienda = Number(await uno("select id from almacen_zona where codigo = 'TIENDA'"));
assert.equal(Number(await uno("select sucursal_id from almacen_zona where id = $1", [zonaTienda])), 2);
assert.ok(!(await uno("select gemelo_almacenes()")).almacenes.some((z) => z.codigo === "TIENDA"),
  "la zona TIENDA no aparece en el gemelo del almacén");

// ── Estructura: solo admin ──
for (const [, quien] of [["reponedor", REPONEDOR], ["vendedor", VENDEDOR], ["gerente", GERENTE]]) {
  await como(quien);
  await falla("select tienda_mueble_crear()", [], /Solo un administrador puede cambiar la estructura/);
}
await como(ADMIN);
await falla("select tienda_mueble_crear(null, null, 'nevera')", [], /Tipo de mueble inválido/);
await falla("select tienda_mueble_crear(null, null, 'gondola', 3)", [], /una o dos caras/);
await falla("select tienda_mueble_crear(null, null, 'estante', 1, 11)", [], /Máximo 10 filas/);
await falla("select tienda_mueble_crear(null, null, 'estante', 1, 2, 9)", [], /Máximo 8 ranuras/);
await falla(`select tienda_mueble_crear(null, null, 'estante', 1, 2, 2, '{"x": 90, "y": 0, "w": 20, "h": 10}')`, [],
  /dentro del plano/);
const a = Number(await uno(`select tienda_mueble_crear(null, 'Pared izquierda', 'pared', 1, 2, 3,
  '{"x": 2, "y": 4, "w": 30, "h": 8}')`));
const c = Number(await uno(`select tienda_mueble_crear('c', 'Góndola central', 'gondola', 2, 3, 3,
  '{"x": 40, "y": 30, "w": 24, "h": 16}')`));
await falla("select tienda_mueble_crear('C')", [], /Ya existe el mueble C/);
assert.equal(await uno("select letra from mueble where id = $1", [a]), "A");
assert.equal(Number(await uno("select count(*) from exhibicion_ranura where mueble_id = $1", [c])), 18);
assert.equal(Number(await uno("select count(*) from ubicacion where mueble_id in ($1, $2)", [a, c])), 0,
  "las ranuras de la tienda no son ubicaciones de stock");

// Códigos: C2-2-3 en dos caras, A-0-2 en una.
const c223 = await ranura(c, 2, 2, 3);
const c101 = await ranura(c, 1, 0, 1);
const a02 = await ranura(a, 1, 0, 2);
const a01 = await ranura(a, 1, 0, 1);
const codigos = (await gemelo()).muebles.flatMap((m) => m.lados).flatMap((l) => l.niveles).flatMap((n) => n.ranuras)
  .map((r) => r.codigo);
assert.ok(codigos.includes("C2-2-3") && codigos.includes("C1-0-1") && codigos.includes("A-0-2"));
assert.ok(!codigos.some((x) => x.startsWith("A1")), "un mueble de una cara no lleva número de cara");

// Las RPC del almacén no tocan la tienda.
await falla("select gemelo_nivel_agregar($1)", [c], /no tienen ubicaciones de stock/);
await falla("select gemelo_mueble_crear($1)", [zonaTienda], /no tienen ubicaciones de stock/);
await falla("select gemelo_zona_solicitar_borrado($1)", [zonaTienda], /La zona de la tienda no se borra/);
const hueco = Number(await uno("select id from almacen_zona where codigo = 'HUECO'"));
const deAlmacen = Number(await uno("select gemelo_mueble_crear($1, null, 1, 1)", [hueco]));
await falla("select tienda_nivel_agregar($1, 1)", [deAlmacen], /Ese mueble no es de la tienda/);

// Plano y textos.
await db.query(`select tienda_mueble_plano($1, '{"x": 60, "y": 20, "w": 20.123, "h": 12}')`, [c]);
assert.deepEqual((await gemelo()).muebles.find((m) => m.id === c).plano, { x: 60, y: 20, w: 20.12, h: 12 });
await falla(`select tienda_mueble_plano($1, '{"x": 60, "y": 20, "w": 2, "h": 12}')`, [c], /dentro del plano/);
await db.query("select tienda_mueble_editar($1, 'Góndola central', 'gondola', 'hacia la caja', null)", [c]);
assert.equal(await uno("select cara1_nota from mueble where id = $1", [c]), "hacia la caja");

// ── Exhibir: reponedor y admin; sin stock ni Kardex ──
const k0 = await kardex();
const s0 = await stock();
await como(VENDEDOR);
await falla("select tienda_exhibir(1, $1)", [c223], /Solo un administrador o un reponedor/);
await como(REPONEDOR);
await db.query("select tienda_exhibir(1, $1)", [c223]);
await db.query("select tienda_exhibir(1, $1)", [a02]);
await db.query("select tienda_exhibir(1, $1)", [a02]); // repetir no duplica
await db.query("select tienda_exhibir(4, $1)", [a02]);
await db.query("select tienda_exhibir(5, $1)", [a01]);
assert.equal(Number(await uno("select count(*) from exhibicion_producto where producto_id = 1")), 2);

// El número de cada producto es el total de la tienda, igual en todos sus lugares.
let g = await gemelo();
const resma = productosDe(g).filter((p) => p.id === 1);
assert.deepEqual(resma.map((p) => p.codigo).sort(), ["A-0-2", "C2-2-3"]);
assert.deepEqual(resma.map((p) => Number(p.stock_tienda)), [7, 7]);
assert.equal(Number(resma[0].minimo), 10, "el mínimo es el de producto_sucursal de la tienda");
assert.equal(Number(resma[0].stock_almacen), 65, "Por ubicar (40) + otra ubicación del almacén (25)");
assert.equal(resma[0].sku, "RES-1");

// Sin ubicación: stock > 0 en PISO y ningún lugar. Para reponer: bajo el mínimo con lugar.
assert.deepEqual(g.sin_ubicacion.map((p) => p.id), [3]);
assert.deepEqual(g.para_reponer.map((p) => [p.id, p.motivo]), [[4, "minimo"], [1, "minimo"]], "el más lejos de su mínimo primero");

// ── Huecos ──
await como(CAJERO);
await db.query("select tienda_marcar_hueco(4, $1)", [a02]);
await como(VENDEDOR);
await db.query("select tienda_marcar_hueco(1, $1)", [c223]);
await db.query("select tienda_marcar_hueco(1, $1)", [c223]);
await falla("select tienda_marcar_hueco(3, $1)", [c223], /no se exhibe en esa ranura/);
assert.equal(Number(await uno("select count(*) from exhibicion_hueco where resuelto_en is null")), 2,
  "un solo hueco abierto por ranura y producto");
await falla("select tienda_quitar_hueco(1, $1)", [c223], /Solo un administrador o un reponedor/);
g = await gemelo();
// Huecos primero (el más viejo arriba) y el producto con hueco no se repite como «bajo el mínimo».
assert.deepEqual(g.para_reponer.map((p) => [p.id, p.motivo, p.codigo]), [[4, "hueco", "A-0-2"], [1, "hueco", "C2-2-3"]]);
assert.equal(g.para_reponer[1].por, "Vico");
assert.deepEqual(productosDe(g).find((p) => p.id === 1 && p.codigo === "C2-2-3").hueco.por, "Vico");
assert.equal(productosDe(g).find((p) => p.id === 1 && p.codigo === "A-0-2").hueco, null);

await como(REPONEDOR);
await db.query("select tienda_quitar_hueco(4, $1)", [a02]);
assert.equal(await uno("select resolucion from exhibicion_hueco where producto_id = 4"), "REPUESTO");
// Mover o quitar el lugar resuelve el hueco como QUITADO.
await db.query("select tienda_mover_exhibicion(1, $1, $2)", [c223, c101]);
assert.equal(await uno("select resolucion from exhibicion_hueco where producto_id = 1 and ranura_id = $1", [c223]), "QUITADO");
await falla("select tienda_mover_exhibicion(1, $1, $2)", [c223, c101], /ya no se exhibe ahí/);
await db.query("select tienda_marcar_hueco(1, $1)", [c101]);
await db.query("select tienda_quitar_exhibicion(1, $1)", [c101]);
assert.equal(await uno("select resolucion from exhibicion_hueco where producto_id = 1 and ranura_id = $1", [c101]), "QUITADO");
assert.equal(Number(await uno("select count(*) from exhibicion_hueco where resuelto_en is null")), 0);

// Bloqueo: solo admin; no se exhibe en una ranura bloqueada.
await falla("select tienda_ranura_bloquear($1, 'Rota')", [c223], /Solo un administrador puede bloquear/);
await como(ADMIN);
await falla("select tienda_ranura_bloquear($1, 'Otra')", [c223], /Motivo de bloqueo inválido/);
await db.query("select tienda_ranura_bloquear($1, 'Rota')", [c223]);
await como(REPONEDOR);
await falla("select tienda_exhibir(3, $1)", [c223], /Ranura bloqueada: Rota/);
await falla("select tienda_mover_exhibicion(1, $1, $2)", [a02, c223], /Ranura bloqueada: Rota/);
await como(ADMIN);
await db.query("select tienda_ranura_desbloquear($1)", [c223]);

assert.equal(await kardex(), k0, "exhibir, mover, quitar y huecos no escriben Kardex");
assert.equal(await stock(), s0, "ni cambian stock_actual");

// ── Estructura con productos ──
await como(REPONEDOR);
await db.query("select tienda_exhibir(3, $1)", [await ranura(c, 2, 2, 1)]);
await como(ADMIN);
await falla("select tienda_nivel_quitar($1, 2)", [c], /El nivel superior tiene productos exhibidos/);
await db.query("select tienda_nivel_quitar($1, 1)", [c]);
assert.equal(Number(await uno("select max(nivel) from exhibicion_ranura where mueble_id = $1 and cara = 1", [c])), 1);
await db.query("select tienda_nivel_agregar($1, 1)", [c]);
await falla("select tienda_nivel_agregar($1, 2)", [a], /no tiene la cara 2/);
await db.query("select tienda_ranura_agregar($1, 1, 0)", [a]);
await db.query("select tienda_ranura_quitar($1, 1, 0)", [a]);
await db.query("select tienda_ranura_quitar($1, 1, 1)", [a]);
await db.query("select tienda_ranura_quitar($1, 1, 1)", [a]);
await falla("select tienda_ranura_quitar($1, 1, 1)", [a], /al menos una ranura/);
await falla("select tienda_mueble_eliminar($1)", [c], /Quita los productos exhibidos/);

// ── Conteo en tienda: contra PISO, mismo registro de conteos ──
await como(VENDEDOR);
await falla("select tienda_conteo_registrar(1, 7, 7)", [], /Solo un administrador o un reponedor/);
await como(REPONEDOR);
const k1 = await kardex();
let r = await uno("select tienda_conteo_registrar(1, 7, 7)");
assert.equal(r.resultado, "CORRECTO");
assert.equal(await kardex(), k1, "conteo igual: sin Kardex");
await falla("select tienda_conteo_registrar(1, 5, 6)", [], /TIENDA_CAMBIO/);
r = await uno("select tienda_conteo_registrar(1, 5, 7)");
assert.equal(r.resultado, "AJUSTE");
assert.equal(await kardex(), k1 + 1, "conteo distinto: un AJUSTE");
assert.deepEqual((await db.query(
  "select ubicacion_id::int, cantidad::int, tipo_movimiento from kardex_transacciones order by id desc limit 1")).rows,
[{ ubicacion_id: 70, cantidad: -2, tipo_movimiento: "AJUSTE" }]);
assert.equal(Number(await uno("select count(*) from gemelo_conteo where ubicacion_id = 70")), 2);
g = await gemelo();
assert.ok(productosDe(g).find((p) => p.id === 1).ultimo_conteo_en, "la antigüedad del conteo sale del PISO");

// ── En camino: la solicitud de traslado normal hacia la tienda ──
await db.query(`select crear_solicitud_traslado('REPOSICION', '[{"producto_id": 1, "cantidad_base": 15}]', 'Rita', 1, 2)`);
g = await gemelo();
assert.deepEqual(productosDe(g).find((p) => p.id === 1).en_camino, { numero: "TR-0001", cantidad: 15, solicitud_id: 1 });
await db.query("update solicitud_traslado set estado = 'RECIBIDO'");
assert.equal(productosDe(await gemelo()).find((p) => p.id === 1).en_camino, null);

// ── Mapa liviano para el Seller ──
const v0 = await uno("select tienda_mapa()->>'version'");
await como(VENDEDOR);
const mapa = await uno("select tienda_mapa()");
assert.deepEqual(mapa.lugares["1"].map((l) => l.codigo), ["A-0-2"]);
assert.equal(mapa.lugares["3"][0].descripcion, "Góndola central · Cara 2 · Nivel 2 · Ranura 1");
assert.equal(mapa.muebles.length, 2);
await como(REPONEDOR);
await db.query("select tienda_exhibir(5, $1)", [a02]);
assert.notEqual(await uno("select tienda_mapa()->>'version'"), v0, "la versión cambia con la exhibición");

// Lectura: todos los roles; un rol desconocido no.
for (const quien of [ADMIN, GERENTE, ALMACENERO, CAJERO, REPONEDOR, VENDEDOR]) {
  await como(quien);
  assert.ok((await gemelo()).muebles.length === 2);
}
await como("00000000-0000-0000-0000-000000000099");
await falla("select tienda_gemelo()", [], /No tienes acceso al gemelo de la tienda/);

// Cada función nueva: sin EXECUTE para anon ni public.
const expuestas = (await db.query(`
  select p.oid::regprocedure::text as firma from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname = 'public' and p.proname like 'tienda\\_%') or (n.nspname = 'gemelo' and p.proname like 'tienda\\_%')
`)).rows;
assert.ok(expuestas.length >= 30);
for (const { firma } of expuestas) {
  assert.equal(await uno("select has_function_privilege('anon', $1, 'execute')", [firma]), false, firma);
}

console.log(`gemelo-tienda: OK (${expuestas.length} funciones)`);
