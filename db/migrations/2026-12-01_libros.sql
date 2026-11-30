-- Libros: tipo de artículo + categoría de libro + datos propios.
-- NO se corre desde el repo: Ness la aplica con el ritual de migraciones.
-- Nota: producto.precio_municipal es GENERATED (= precio_corporativo), por eso
-- queda NULL automáticamente cuando precio_corporativo es NULL.
create table if not exists libro_categoria (
  id smallint generated always as identity primary key,
  nombre text not null unique,
  orden smallint not null default 0,
  activo boolean not null default true
);
insert into libro_categoria (nombre, orden) values
  ('Libros de colorear', 10),
  ('Colorear para adultos', 20),
  ('Escolares', 30),
  ('Secundaria', 40),
  ('Universitario', 50),
  ('Novelas', 60),
  ('Didácticos', 70)
on conflict (nombre) do nothing;

alter table libro_categoria enable row level security;
create policy libro_categoria_select on libro_categoria for select to authenticated using (true);
-- Sin políticas de escritura: las categorías las administra Ness por SQL.

alter table producto
  add column if not exists tipo text not null default 'producto',
  add column if not exists libro_categoria_id smallint references libro_categoria(id),
  add column if not exists libro_autor text,
  add column if not exists libro_edicion text;

alter table producto add constraint producto_tipo_valido check (tipo in ('producto', 'libro'));

-- Un libro: categoría obligatoria y SIN precios de canal (solo retail).
-- Un producto: sin datos de libro.
alter table producto add constraint producto_libro_coherente check (
  (tipo = 'producto' and libro_categoria_id is null and libro_autor is null and libro_edicion is null)
  or
  (tipo = 'libro' and libro_categoria_id is not null
     and precio_mayoreo is null and precio_institucion is null
     and precio_corporativo is null and precio_municipal is null)
);

create index if not exists producto_libro_categoria_idx on producto (libro_categoria_id) where tipo = 'libro';
