// Migración 2026-12-06_etiqueta_interna.sql sobre un esquema mínimo en PGlite.
// node db/tests/etiqueta-interna.integration.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const db = await PGlite.create({ extensions: { pg_trgm } });
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema extensions;
  create extension pg_trgm with schema extensions;
  create table public.producto (
    id bigint primary key, nombre varchar not null, marca varchar, tipo text not null default 'producto',
    activo boolean not null default true, imagen_miniatura_url text
  );
  create table public.ubicacion (id bigint primary key, excluye_disponible boolean not null default false);
  create table public.stock_actual (producto_id bigint, ubicacion_id bigint, cantidad_base numeric);
  insert into public.producto (id, nombre, tipo) values
    (1, 'MOCHILA ESCOLAR 16 PULGADAS PRINCESA', 'producto'),
    (2, 'MOCHILA ESCOLAR 16 PULGADAS UNICORNIO', 'producto'),
    (3, 'Rayuela', 'libro');
  insert into public.ubicacion values (1, false), (2, true);
  insert into public.stock_actual values (1, 1, 12), (1, 2, 99);
`);
await db.exec(readFileSync(new URL("../migrations/2026-12-06_etiqueta_interna.sql", import.meta.url), "utf8"));

const fila = async (id) => (await db.query("select etiqueta_interna, temporada from producto where id = $1", [id])).rows[0];
const falla = (sql) => assert.rejects(db.query(sql), /producto_/);

assert.deepEqual(await fila(3), { etiqueta_interna: "continuo", temporada: null }, "backfill de libros");
assert.deepEqual(await fila(1), { etiqueta_interna: null, temporada: null });

await falla("update producto set etiqueta_interna = 'temporada' where id = 1");
await falla("update producto set temporada = 'Navidad' where id = 1");
await falla("update producto set etiqueta_interna = 'otra' where id = 1");
await falla("update producto set etiqueta_interna = 'temporada', temporada = ' Escolar ' where id = 1");
await db.query("update producto set etiqueta_interna = 'temporada', temporada = 'Escolar' where id = 1");

await db.query("update producto set etiqueta_interna = 'importado' where id = 3");
assert.equal((await fila(3)).etiqueta_interna, "continuo", "un libro no cambia de etiqueta");
await db.query("insert into producto (id, nombre, tipo, etiqueta_interna, temporada) values (4, 'Ficciones', 'libro', 'temporada', 'X')");
assert.deepEqual(await fila(4), { etiqueta_interna: "continuo", temporada: null });
await db.query("update producto set tipo = 'libro' where id = 1");
assert.deepEqual(await fila(1), { etiqueta_interna: "continuo", temporada: null }, "producto → libro");
await db.query("update producto set tipo = 'producto', etiqueta_interna = 'temporada', temporada = 'Escolar' where id = 1");

assert.deepEqual((await db.query("select temporada, productos::int from temporadas_en_uso()")).rows, [{ temporada: "Escolar", productos: 1 }]);

const parecidos = (await db.query(
  "select id::int, stock_total::int, etiqueta_interna, similitud from productos_parecidos('mochila escolar 16 pulgadas princesa', 'producto')",
)).rows;
assert.deepEqual(parecidos.map((p) => p.id), [1, 2]);
assert.equal(parecidos[0].stock_total, 12, "no suma ubicaciones excluidas");
assert.ok(parecidos.every((p) => p.similitud >= 0.3));
assert.equal((await db.query("select * from productos_parecidos('mochila escolar 16 pulgadas', 'producto', 1)")).rows.length, 1);
assert.equal((await db.query("select * from productos_parecidos('mochila escolar', 'libro')")).rows.length, 0);

const anon = (await db.query(`select
  has_function_privilege('anon', 'public.temporadas_en_uso()', 'execute') as a,
  has_function_privilege('anon', 'public.productos_parecidos(text,text,bigint,integer)', 'execute') as b`)).rows[0];
assert.deepEqual(anon, { a: false, b: false });

console.log("OK etiqueta interna");
await db.close();
