-- =====================================================================
-- 2026-12-05_homologacion_sin.sql
-- Homologación SIN en Almacén: catálogos SIN espejo, reglas por defecto,
-- columnas SIN en producto/presentación, permisos, auditoría, unidades
-- iniciales, excepciones/pendientes iniciales y RPC para Almacén y siat-service.
--
-- Brief: claude/brief-almacen-homologacion-sin-v2-2026-12-05.md
-- Ensayo: 2026-12-05_homologacion_sin_ENSAYO.sql (BEGIN…ROLLBACK, corrido el 5-dic).
-- Aplicar en el SQL Editor, todo el archivo de una vez.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Esquema sin + catálogos espejo
-- ---------------------------------------------------------------------
create schema if not exists sin;
revoke all on schema sin from public, anon;
grant usage on schema sin to authenticated, service_role;

create table sin.actividad (
  codigo      text primary key,
  descripcion text not null
);

create table sin.producto_servicio (
  codigo_actividad text not null references sin.actividad(codigo),
  codigo_producto  text not null,
  descripcion      text not null,
  primary key (codigo_actividad, codigo_producto)
);

create table sin.unidad_medida (
  codigo      text primary key,
  descripcion text not null
);

-- Semilla mínima para que funcionen las FK y las reglas de hoy.
-- El catálogo completo lo carga después 2026-12-05_homologacion_sin_catalogos.sql
-- (desde los CSV del siat-service) con ON CONFLICT DO UPDATE, que también
-- corrige estas descripciones si difieren del SIN.
insert into sin.unidad_medida (codigo, descripcion) values
  ('57','UNIDAD (BIENES)'), ('6','CAJA'), ('42','PAQUETE'), ('51','RESMA'),
  ('86','TUBO'), ('121','POTE'), ('80','FRASCO'), ('20','HOJA'),
  ('70','ROLLO'), ('130','SET');

insert into sin.actividad (codigo, descripcion) values
  ('4761300','VENTA AL POR MENOR DE MATERIAL DE OFICINA Y ARTICULOS DE LIBRERIA'),
  ('4761100','VENTA AL POR MENOR DE LIBROS'),
  ('475990', '(descripción pendiente de sincronizar con el SIN)');

insert into sin.producto_servicio (codigo_actividad, codigo_producto, descripcion) values
  ('4761300','1003646','ARTICULOS DE PAPELERIA, COMO: CUADERNOS, BOLIGRAFOS, GOMAS, LAPICES, CARTULINAS, MAPAS, ENGRAPADORAS, PERFORADORAS, GRAPAS, TAJADORES'),
  ('475990', '46410',  'PILAS Y BATERIAS PRIMARIAS');

-- ---------------------------------------------------------------------
-- 2. Reglas por defecto (una por tipo de producto)
-- ---------------------------------------------------------------------
create table sin.homologacion_default (
  tipo                text primary key check (tipo in ('producto','libro')),
  actividad           text not null references sin.actividad(codigo),
  codigo_producto_sin text,
  documento_sector    smallint not null check (documento_sector in (1, 8)),
  foreign key (actividad, codigo_producto_sin)
    references sin.producto_servicio(codigo_actividad, codigo_producto)
);

insert into sin.homologacion_default values
  ('producto', '4761300', '1003646', 1),
  ('libro',    '4761100', null,      8);   -- código de libro: a confirmar con Impuestos

-- Lectura para logueados; la escritura de catálogos es de service_role
-- (siat-service). La regla por defecto la cambia un admin.
alter table sin.actividad            enable row level security;
alter table sin.producto_servicio    enable row level security;
alter table sin.unidad_medida        enable row level security;
alter table sin.homologacion_default enable row level security;

create policy sin_actividad_lectura         on sin.actividad            for select to authenticated using (true);
create policy sin_producto_servicio_lectura on sin.producto_servicio    for select to authenticated using (true);
create policy sin_unidad_medida_lectura     on sin.unidad_medida        for select to authenticated using (true);
create policy sin_default_lectura           on sin.homologacion_default for select to authenticated using (true);
create policy sin_default_admin             on sin.homologacion_default for update to authenticated
  using (public.app_es_admin()) with check (public.app_es_admin());

revoke all on all tables in schema sin from public, anon;
grant select on all tables in schema sin to authenticated;
grant update on sin.homologacion_default to authenticated;
grant all on all tables in schema sin to service_role;

-- ---------------------------------------------------------------------
-- 3. Columnas nuevas (todas opcionales: null = regla por defecto)
-- ---------------------------------------------------------------------
alter table public.producto
  add column actividad_sin          text,
  add column codigo_producto_sin    text,
  add column homologacion_pendiente boolean not null default false,
  add column homologacion_nota      text,
  add column homologado_por         uuid,
  add column homologado_en          timestamptz,
  add constraint producto_sin_fk foreign key (actividad_sin, codigo_producto_sin)
    references sin.producto_servicio(codigo_actividad, codigo_producto),
  add constraint producto_sin_par_chk
    check ((actividad_sin is null) = (codigo_producto_sin is null)),
  add constraint producto_sin_pendiente_chk
    check (not (homologacion_pendiente and codigo_producto_sin is not null));

alter table public.presentacion
  add column unidad_medida_sin text references sin.unidad_medida(codigo);

-- ---------------------------------------------------------------------
-- 4. Solo admin cambia campos SIN (mismo criterio que precio_solo_admin:
--    sin JWT = servidor/SQL Editor, se permite)
-- ---------------------------------------------------------------------
create or replace function public.trg_producto_sin_solo_admin()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  v_rol text := coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', 'servidor');
  v_cambio boolean;
begin
  if tg_op = 'INSERT' then
    v_cambio := new.actividad_sin is not null or new.codigo_producto_sin is not null
             or new.homologacion_pendiente or new.homologacion_nota is not null;
  else
    v_cambio := (new.actividad_sin, new.codigo_producto_sin, new.homologacion_pendiente, new.homologacion_nota)
      is distinct from (old.actividad_sin, old.codigo_producto_sin, old.homologacion_pendiente, old.homologacion_nota);
  end if;

  if not v_cambio then
    if tg_op = 'UPDATE' then          -- nadie toca la autoría a mano
      new.homologado_por := old.homologado_por;
      new.homologado_en  := old.homologado_en;
    else
      new.homologado_por := null;
      new.homologado_en  := null;
    end if;
    return new;
  end if;

  if v_rol in ('anon', 'authenticated') and not public.app_es_admin() then
    raise exception 'Solo un administrador puede cambiar la homologación SIN (producto %).', coalesce(new.id, old.id)
      using errcode = '42501';
  end if;
  new.homologado_por := auth.uid();
  new.homologado_en  := now();
  return new;
end $$;

create trigger producto_sin_solo_admin
  before insert or update on public.producto
  for each row execute function public.trg_producto_sin_solo_admin();

create or replace function public.trg_presentacion_sin_solo_admin()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
declare
  v_rol text := coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', 'servidor');
begin
  -- En el alta cualquiera puede dejar la unidad que sugiere la app.
  if tg_op = 'UPDATE'
     and new.unidad_medida_sin is distinct from old.unidad_medida_sin
     and v_rol in ('anon', 'authenticated') and not public.app_es_admin() then
    raise exception 'Solo un administrador puede cambiar la unidad SIN (presentación %).', old.id
      using errcode = '42501';
  end if;
  return new;
end $$;

create trigger presentacion_sin_solo_admin
  before update or insert on public.presentacion
  for each row execute function public.trg_presentacion_sin_solo_admin();

-- ---------------------------------------------------------------------
-- 5. Auditoría
-- ---------------------------------------------------------------------
create table public.producto_homologacion_log (
  id              bigserial primary key,
  producto_id     bigint not null,
  presentacion_id bigint,
  antes           jsonb,
  despues         jsonb,
  usuario         uuid,
  en              timestamptz not null default now()
);
create index producto_homologacion_log_producto_idx on public.producto_homologacion_log (producto_id, en desc);

alter table public.producto_homologacion_log enable row level security;
create policy homologacion_log_lectura_admin on public.producto_homologacion_log
  for select to authenticated using (public.app_es_admin());
revoke all on public.producto_homologacion_log from public, anon;
grant select on public.producto_homologacion_log to authenticated;

create or replace function public.trg_producto_sin_log()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
declare v_antes jsonb; v_despues jsonb;
begin
  v_despues := jsonb_build_object('actividad_sin', new.actividad_sin, 'codigo_producto_sin', new.codigo_producto_sin,
                                  'pendiente', new.homologacion_pendiente, 'nota', new.homologacion_nota);
  if tg_op = 'UPDATE' then
    v_antes := jsonb_build_object('actividad_sin', old.actividad_sin, 'codigo_producto_sin', old.codigo_producto_sin,
                                  'pendiente', old.homologacion_pendiente, 'nota', old.homologacion_nota);
    if v_antes = v_despues then return null; end if;
  elsif new.actividad_sin is null and not new.homologacion_pendiente and new.homologacion_nota is null then
    return null;  -- alta con la regla por defecto: nada que registrar
  end if;
  insert into public.producto_homologacion_log (producto_id, antes, despues, usuario)
  values (new.id, v_antes, v_despues, auth.uid());
  return null;
end $$;

create trigger producto_sin_log
  after insert or update on public.producto
  for each row execute function public.trg_producto_sin_log();

create or replace function public.trg_presentacion_sin_log()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
begin
  if tg_op = 'UPDATE' and new.unidad_medida_sin is not distinct from old.unidad_medida_sin then return null; end if;
  if tg_op = 'INSERT' and new.unidad_medida_sin is null then return null; end if;
  insert into public.producto_homologacion_log (producto_id, presentacion_id, antes, despues, usuario)
  values (new.producto_id, new.id,
          case when tg_op = 'UPDATE' then jsonb_build_object('unidad_medida_sin', old.unidad_medida_sin) end,
          jsonb_build_object('unidad_medida_sin', new.unidad_medida_sin), auth.uid());
  return null;
end $$;

create trigger presentacion_sin_log
  after insert or update on public.presentacion
  for each row execute function public.trg_presentacion_sin_log();

revoke all on function public.trg_producto_sin_solo_admin(), public.trg_presentacion_sin_solo_admin(),
                       public.trg_producto_sin_log(), public.trg_presentacion_sin_log() from public, anon;

-- ---------------------------------------------------------------------
-- 6. El Seller recibe los cambios SIN con el catálogo
-- ---------------------------------------------------------------------
drop trigger catalogo_version_bump_cambio on public.producto;
create trigger catalogo_version_bump_cambio
  after update of nombre, sku_interno, marca, unidad_base, precio_base, precio_mayoreo, precio_institucion,
                  precio_corporativo, activo, imagen_url, imagen_miniatura_url, familia_id,
                  actividad_sin, codigo_producto_sin, homologacion_pendiente
  on public.producto
  for each statement execute function public.trg_catalogo_version_bump();

-- ---------------------------------------------------------------------
-- 7. Unidad SIN inicial de cada presentación (por nombre normalizado)
-- ---------------------------------------------------------------------
create or replace function public.unidad_sin_sugerida(p_nombre text)
returns text language sql immutable
set search_path = pg_catalog as $$
  select case
    when n ~ '^unidad'                                then '57'
    when n ~ '^caja x set' or n ~ '^set'              then '130'
    when n ~ '^(caja|cajita|caja m[aá]ster|master)'   then '6'
    when n ~ '^(paquet|paqute|pack|jaba)'             then '42'
    when n ~ '^resma'                                 then '51'
    when n ~ '^tubo'                                  then '86'
    when n ~ '^bote'                                  then '121'
    when n ~ '^envase'                                then '80'
    when n ~ '^hoja'                                  then '20'
    when n ~ '^rollo'                                 then '70'
  end
  from (select lower(trim(coalesce(p_nombre, ''))) as n) x
$$;
revoke all on function public.unidad_sin_sugerida(text) from public, anon;
grant execute on function public.unidad_sin_sugerida(text) to authenticated, service_role;

update public.presentacion
   set unidad_medida_sin = public.unidad_sin_sugerida(nombre)
 where unidad_medida_sin is null
   and public.unidad_sin_sugerida(nombre) is not null;

-- ---------------------------------------------------------------------
-- 8. Excepciones y pendientes iniciales (decisión de Ness, 5-dic)
-- ---------------------------------------------------------------------
update public.producto set actividad_sin = '475990', codigo_producto_sin = '46410'
 where id in (33218, 33217);                                            -- pilas

update public.producto set homologacion_pendiente = true, homologacion_nota = 'Consulta a Impuestos'
 where id in (
   -- tintas (26)
   36118, 36117, 36116, 36119, 36167, 344, 345, 342, 343, 348, 349, 346, 347, 340, 341, 338, 339,
   3217, 3216, 3215, 3218, 350, 36120, 36121, 36123, 36122,
   -- regalo, fiesta y bazar (19)
   36684, 36676, 36686, 36678, 36655, 36653, 36658, 36656, 36672, 36677, 36688, 36442, 36448,
   36641, 36637, 36669, 36650, 36638, 36640,
   -- instrumentos (11)
   244, 71, 70, 201, 245, 246, 6241, 6244, 6240, 6243, 6242,
   -- juegos y juguetes (7)
   13380, 36472, 36223, 36470, 36445, 36310, 36454,
   -- mochilas (5)
   19537, 36253, 19565, 19566, 19567,
   -- mouse, teclado, mouse pad (4)
   886, 17692, 17690, 23122,
   -- puntero láser (1)
   36283);

update public.producto set homologacion_pendiente = true, homologacion_nota = '¿Libro real o dar de baja?'
 where id = 36314;                                                      -- producto genérico "LIBROS"

-- ---------------------------------------------------------------------
-- 9. Lectura para facturar (siat-service). Única fuente del coalesce.
-- ---------------------------------------------------------------------
create or replace function public.homologacion_efectiva(p_presentacion_id bigint)
returns table (actividad text, codigo_producto_sin text, documento_sector smallint, unidad_medida text, origen text)
language plpgsql stable security definer
set search_path = pg_catalog, public, sin as $$
#variable_conflict use_column
declare r record; d record;
begin
  select pr.unidad_medida_sin, p.tipo, p.actividad_sin, p.codigo_producto_sin, p.homologacion_pendiente, p.nombre
    into r
    from public.presentacion pr join public.producto p on p.id = pr.producto_id
   where pr.id = p_presentacion_id;
  if not found then
    raise exception 'La presentación % no existe.', p_presentacion_id;
  end if;
  if r.unidad_medida_sin is null then
    raise exception 'Presentación sin unidad SIN (presentación %, %).', p_presentacion_id, r.nombre;
  end if;

  select * into d from sin.homologacion_default
   where tipo = case when r.tipo = 'libro' then 'libro' else 'producto' end;

  if r.tipo = 'libro' then
    actividad := coalesce(r.actividad_sin, d.actividad);
    codigo_producto_sin := coalesce(r.codigo_producto_sin, d.codigo_producto_sin);
    documento_sector := 8;
    origen := 'libro';
  elsif r.codigo_producto_sin is not null then
    actividad := r.actividad_sin;
    codigo_producto_sin := r.codigo_producto_sin;
    documento_sector := 1;
    origen := 'producto';
  else
    actividad := d.actividad;
    codigo_producto_sin := d.codigo_producto_sin;
    documento_sector := d.documento_sector;
    origen := case when r.homologacion_pendiente then 'pendiente' else 'default' end;
  end if;

  if codigo_producto_sin is null then
    if r.tipo = 'libro' then
      raise exception 'Código SIN de libro sin confirmar (%).', r.nombre;
    end if;
    raise exception 'Código SIN sin definir (%).', r.nombre;
  end if;

  unidad_medida := r.unidad_medida_sin;
  return next;
end $$;

-- ---------------------------------------------------------------------
-- 10. RPC para Almacén
-- ---------------------------------------------------------------------
-- Catálogos para el asistente (el esquema sin no está expuesto en la API).
create or replace function public.homologacion_catalogos()
returns jsonb language sql stable security definer
set search_path = pg_catalog, public, sin as $$
  select jsonb_build_object(
    'actividades', (select coalesce(jsonb_agg(jsonb_build_object('codigo', codigo, 'descripcion', descripcion) order by codigo), '[]') from sin.actividad),
    'productos',   (select coalesce(jsonb_agg(jsonb_build_object('actividad', codigo_actividad, 'codigo', codigo_producto, 'descripcion', descripcion) order by codigo_actividad, codigo_producto), '[]') from sin.producto_servicio),
    'unidades',    (select coalesce(jsonb_agg(jsonb_build_object('codigo', codigo, 'descripcion', descripcion) order by descripcion), '[]') from sin.unidad_medida),
    'defaults',    (select coalesce(jsonb_object_agg(tipo, jsonb_build_object('actividad', actividad, 'codigo', codigo_producto_sin, 'sector', documento_sector)), '{}') from sin.homologacion_default)
  )
$$;

create or replace function public.homologacion_contadores()
returns jsonb language sql stable security definer
set search_path = pg_catalog, public as $$
  select jsonb_build_object(
    'total',        count(*),
    'por_defecto',  count(*) filter (where tipo is distinct from 'libro' and codigo_producto_sin is null and not homologacion_pendiente),
    'excepciones',  count(*) filter (where tipo is distinct from 'libro' and codigo_producto_sin is not null),
    'pendientes',   count(*) filter (where homologacion_pendiente),
    'libros',       count(*) filter (where tipo = 'libro'),
    'presentaciones', (select count(*) from public.presentacion pr join public.producto p2 on p2.id = pr.producto_id
                        where pr.activo and p2.activo),
    'sin_unidad',     (select count(*) from public.presentacion pr join public.producto p2 on p2.id = pr.producto_id
                        where pr.activo and p2.activo and pr.unidad_medida_sin is null)
  )
  from public.producto where activo
$$;

-- p_filtro: todos | excepciones | pendientes | libros | sin_unidad | por_defecto
create or replace function public.homologacion_listado(
  p_filtro text default 'todos', p_busqueda text default null,
  p_offset int default 0, p_limit int default 50)
returns jsonb language sql stable security definer
set search_path = pg_catalog, public, sin as $$
  with d as (
    select * from sin.homologacion_default
  ), base as (
    select p.*,
           case when p.tipo = 'libro' then 'libro'
                when p.codigo_producto_sin is not null then 'producto'
                when p.homologacion_pendiente then 'pendiente'
                else 'default' end as origen
      from public.producto p
     where p.activo
       and (p_busqueda is null or p_busqueda = '' or p.nombre ilike '%' || p_busqueda || '%' or p.sku_interno ilike '%' || p_busqueda || '%')
  ), filtrado as (
    select * from base b
     where case coalesce(p_filtro, 'todos')
             when 'excepciones' then b.origen = 'producto'
             when 'pendientes'  then b.homologacion_pendiente
             when 'libros'      then b.origen = 'libro'
             when 'por_defecto' then b.origen = 'default'
             when 'sin_unidad'  then exists (select 1 from public.presentacion pr
                                              where pr.producto_id = b.id and pr.activo and pr.unidad_medida_sin is null)
             else true end
  )
  select jsonb_build_object(
    'total', (select count(*) from filtrado),
    'filas', coalesce((
      select jsonb_agg(fila order by nombre)
        from (
          select f.nombre, jsonb_build_object(
            'id', f.id, 'nombre', f.nombre, 'marca', f.marca, 'tipo', f.tipo,
            'imagen_url', f.imagen_url, 'imagen_miniatura_url', f.imagen_miniatura_url,
            'precio_base', f.precio_base,
            'origen', f.origen, 'pendiente', f.homologacion_pendiente, 'nota', f.homologacion_nota,
            'actividad_sin', f.actividad_sin, 'codigo_producto_sin', f.codigo_producto_sin,
            'actividad_efectiva', case when f.origen in ('producto') then f.actividad_sin
                                       else (select actividad from d where d.tipo = case when f.tipo = 'libro' then 'libro' else 'producto' end) end,
            'codigo_efectivo',    case when f.origen in ('producto') then f.codigo_producto_sin
                                       else (select codigo_producto_sin from d where d.tipo = case when f.tipo = 'libro' then 'libro' else 'producto' end) end,
            'documento_sector',   case when f.tipo = 'libro' then 8 else 1 end,
            'homologado_en', f.homologado_en,
            'presentaciones', (select coalesce(jsonb_agg(jsonb_build_object(
                                  'id', pr.id, 'nombre', pr.nombre, 'factor', pr.factor_unidad_base,
                                  'precio', pr.precio, 'unidad_medida_sin', pr.unidad_medida_sin)
                                  order by pr.factor_unidad_base), '[]')
                                 from public.presentacion pr where pr.producto_id = f.id and pr.activo)
          ) as fila
            from filtrado f
           order by f.nombre
           offset greatest(coalesce(p_offset, 0), 0)
           limit least(greatest(coalesce(p_limit, 50), 1), 200)
        ) x), '[]')
  )
$$;

-- Asignación en lote: código, pendiente o vuelta a la regla por defecto
-- (p_actividad y p_codigo null + p_pendiente false).
create or replace function public.homologacion_asignar(
  p_producto_ids bigint[], p_actividad text, p_codigo text,
  p_pendiente boolean default false, p_nota text default null)
returns int language plpgsql security definer
set search_path = pg_catalog, public as $$
declare v_n int;
begin
  if not public.app_es_admin() then
    raise exception 'Solo un administrador puede cambiar la homologación SIN.' using errcode = '42501';
  end if;
  if coalesce(p_pendiente, false) and p_codigo is not null then
    raise exception 'Un producto pendiente no puede tener código SIN.';
  end if;
  update public.producto
     set actividad_sin = p_actividad,
         codigo_producto_sin = p_codigo,
         homologacion_pendiente = coalesce(p_pendiente, false),
         homologacion_nota = nullif(trim(p_nota), '')
   where id = any(p_producto_ids);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Guardado del asistente: homologación del producto + unidad de cada presentación.
-- p_unidades: [{"presentacion_id": 123, "unidad": "6"}, …]
create or replace function public.homologacion_guardar(
  p_producto_id bigint, p_actividad text, p_codigo text,
  p_pendiente boolean default false, p_nota text default null,
  p_unidades jsonb default '[]')
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public as $$
declare v_item jsonb;
begin
  perform public.homologacion_asignar(array[p_producto_id], p_actividad, p_codigo, p_pendiente, p_nota);
  for v_item in select * from jsonb_array_elements(coalesce(p_unidades, '[]')) loop
    update public.presentacion
       set unidad_medida_sin = nullif(v_item->>'unidad', '')
     where id = (v_item->>'presentacion_id')::bigint
       and producto_id = p_producto_id;
  end loop;
  return (select jsonb_build_object('id', id, 'actividad_sin', actividad_sin, 'codigo_producto_sin', codigo_producto_sin,
                                    'pendiente', homologacion_pendiente, 'homologado_en', homologado_en)
            from public.producto where id = p_producto_id);
end $$;

revoke all on function public.homologacion_efectiva(bigint), public.homologacion_catalogos(),
                       public.homologacion_contadores(), public.homologacion_listado(text, text, int, int),
                       public.homologacion_asignar(bigint[], text, text, boolean, text),
                       public.homologacion_guardar(bigint, text, text, boolean, text, jsonb)
  from public, anon;
grant execute on function public.homologacion_efectiva(bigint), public.homologacion_catalogos(),
                          public.homologacion_contadores(), public.homologacion_listado(text, text, int, int),
                          public.homologacion_asignar(bigint[], text, text, boolean, text),
                          public.homologacion_guardar(bigint, text, text, boolean, text, jsonb)
  to authenticated, service_role;

commit;
