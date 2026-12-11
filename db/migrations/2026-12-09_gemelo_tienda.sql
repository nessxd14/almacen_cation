-- Gemelo digital de la Tienda: mapa de exhibición (opción A).
--
-- BLOQUEA EL PR: la vista «Tienda» del gemelo llama a estas RPC. Aplicar ANTES del merge.
-- Requiere 2026-12-08_gemelo_digital.sql y 2026-12-08_gemelo_mejoras.sql (ya aplicadas).
-- APLICADA 2026-12-10 (verificada con 2026-12-10_VERIFICAR_gemelo_tienda_y_en_tienda.sql).
--
-- ATENCIÓN: en el SQL Editor, BEGIN … ROLLBACK **no deshace de forma fiable**
-- CREATE [OR REPLACE] FUNCTION. Ensayar este archivo en el laboratorio y detenerse
-- antes de la sección 4 para confirmar contra qué base se está ejecutando. El ensayo
-- del final es solo DML y termina SIEMPRE en RAISE EXCEPTION.
--
-- Qué NO cambia: el stock de la Tienda sigue en su ubicación PISO, como un solo total.
-- Las ranuras de la tienda NO son ubicaciones de stock: viven en tablas propias
-- (exhibicion_*), fuera del Kardex, de los selectores de stock y del Seller. Ventas,
-- reservas, el control LIBRE de la Tienda y los traslados quedan igual.
--
-- ─── PASO 0 (solo lectura) ──────────────────────────────────────────────────
-- 1. Ubicaciones de la Tienda (se espera una sola fila PISO activa):
-- select s.id as sucursal_id, s.nombre, u.id as ubicacion_id, u.codigo_zona, u.estante, u.nivel,
--        u.compartimiento, u.activo, u.excluye_disponible, u.es_recepcion, u.mueble_id
-- from public.sucursal s join public.ubicacion u on u.sucursal_id = s.id
-- where s.nombre = 'Tienda' order by u.id;
-- 2. Mínimo por sucursal (producto_sucursal.stock_min; el de producto.stock_min es global):
-- select count(*) filter (where stock_min is not null) as con_minimo, count(*) as filas
-- from public.producto_sucursal where sucursal_id = (select id from public.sucursal where nombre = 'Tienda');
-- 3. Traslados abiertos hacia la Tienda (lo que se muestra como «en camino»):
-- select s.estado, l.estado, count(*) from public.solicitud_traslado s
-- join public.solicitud_traslado_linea l on l.solicitud_id = s.id
-- where s.sucursal_destino_id = (select id from public.sucursal where nombre = 'Tienda') group by 1, 2;
-- select p.oid::regprocedure::text from pg_proc p where p.proname = 'crear_solicitud_traslado';
-- 4. Columnas que se agregan y las que usa el trigger (ninguna generada):
-- select table_name, column_name, generation_expression from information_schema.columns
-- where table_schema = 'public' and ((table_name = 'sucursal' and column_name = 'gemelo_modo')
--   or (table_name = 'mueble' and column_name in ('tipo', 'caras', 'plano_x'))
--   or (table_name = 'ubicacion' and column_name = 'mueble_id'));
-- 5. Nombres libres:
-- select to_regclass('public.exhibicion_ranura'), to_regclass('public.exhibicion_producto'),
--        to_regclass('public.exhibicion_hueco'), to_regclass('public.exhibicion_version');
-- select p.oid::regprocedure::text from pg_proc p where p.proname like 'tienda\_%';
--
-- Resultado en producción: APLICADA 2026-12-10; verificación de prerrequisitos registrada en la migración de verificación.
-- Si el punto 1 trae más de una ubicación activa de la Tienda, detenerse: esta migración
-- toma PISO como la única ubicación de stock de la tienda.

-- ─── 1. Columnas ────────────────────────────────────────────────────────────
alter table public.sucursal
  add column gemelo_modo text not null default 'stock' check (gemelo_modo in ('stock', 'exhibicion'));
update public.sucursal set gemelo_modo = 'exhibicion' where nombre = 'Tienda';

alter table public.mueble
  add column tipo text not null default 'estante'
    check (tipo in ('estante', 'pallet', 'gondola', 'vitrina', 'exhibidor', 'pared', 'mostrador')),
  add column caras smallint not null default 1 check (caras between 1 and 2),
  -- Rectángulo en el plano de la tienda, en % del plano. null en los muebles del almacén.
  add column plano_x numeric, add column plano_y numeric, add column plano_w numeric, add column plano_h numeric,
  -- Texto bajo cada cara («Cara 1 · hacia la entrada»). null = el texto por defecto.
  add column cara1_nota text, add column cara2_nota text,
  add constraint mueble_plano_completo check (num_nulls(plano_x, plano_y, plano_w, plano_h) in (0, 4)),
  add constraint mueble_plano_dentro check (plano_x is null or (
    plano_x >= 0 and plano_y >= 0 and plano_w >= 4 and plano_h >= 4
    and plano_x + plano_w <= 100 and plano_y + plano_h <= 100));

-- ─── 2. Tablas ──────────────────────────────────────────────────────────────
create table public.exhibicion_ranura (
  id bigint generated always as identity primary key,
  mueble_id bigint not null references public.mueble(id),
  cara smallint not null check (cara between 1 and 2),
  nivel smallint not null check (nivel between 0 and 9),
  ranura smallint not null check (ranura between 1 and 8),
  bloqueo_motivo text check (bloqueo_motivo in ('Rota', 'Reservada', 'En limpieza')),
  bloqueo_por text,
  bloqueo_en timestamptz,
  creado_en timestamptz not null default now(),
  unique (mueble_id, cara, nivel, ranura)
);

create table public.exhibicion_producto (
  id bigint generated always as identity primary key,
  ranura_id bigint not null references public.exhibicion_ranura(id) on delete cascade,
  producto_id bigint not null references public.producto(id) on delete cascade,
  orden smallint not null default 1,
  creado_por text,
  creado_en timestamptz not null default now(),
  unique (ranura_id, producto_id)
);
create index ix_exhibicion_producto_producto on public.exhibicion_producto (producto_id);

create table public.exhibicion_hueco (
  id bigint generated always as identity primary key,
  ranura_id bigint not null references public.exhibicion_ranura(id) on delete cascade,
  producto_id bigint not null references public.producto(id) on delete cascade,
  marcado_por text,
  marcado_en timestamptz not null default now(),
  resuelto_por text,
  resuelto_en timestamptz,
  resolucion text check (resolucion in ('REPUESTO', 'QUITADO')),
  constraint exhibicion_hueco_resuelto check ((resuelto_en is null) = (resolucion is null))
);
create unique index ux_exhibicion_hueco_abierto on public.exhibicion_hueco (ranura_id, producto_id)
  where resuelto_en is null;

-- Una fila: cuándo cambió por última vez el mapa (el Seller la usa para no recargar).
create table public.exhibicion_version (
  id smallint primary key default 1 check (id = 1),
  actualizado_en timestamptz not null default now()
);
insert into public.exhibicion_version (id) values (1);

-- Solo lectura desde la API: todo se escribe por las RPC.
alter table public.exhibicion_ranura enable row level security;
alter table public.exhibicion_producto enable row level security;
alter table public.exhibicion_hueco enable row level security;
alter table public.exhibicion_version enable row level security;
revoke all on public.exhibicion_ranura, public.exhibicion_producto, public.exhibicion_hueco, public.exhibicion_version
  from anon, authenticated;
grant select on public.exhibicion_ranura, public.exhibicion_producto, public.exhibicion_hueco, public.exhibicion_version
  to authenticated;
grant all on public.exhibicion_ranura, public.exhibicion_producto, public.exhibicion_hueco, public.exhibicion_version
  to service_role;
create policy exhibicion_ranura_lectura on public.exhibicion_ranura for select to authenticated using (true);
create policy exhibicion_producto_lectura on public.exhibicion_producto for select to authenticated using (true);
create policy exhibicion_hueco_lectura on public.exhibicion_hueco for select to authenticated using (true);
create policy exhibicion_version_lectura on public.exhibicion_version for select to authenticated using (true);

-- ─── 3. Semilla ─────────────────────────────────────────────────────────────
-- Los muebles de la tienda cuelgan de una zona TIENDA de la sucursal Tienda.
insert into public.almacen_zona (sucursal_id, codigo, nombre, orden, creado_por)
select s.id, 'TIENDA', 'Tienda', 0, 'migracion gemelo_tienda'
from public.sucursal s where s.gemelo_modo = 'exhibicion'
on conflict (sucursal_id, codigo) do nothing;

-- ─── 4. Funciones internas ──────────────────────────────────────────────────
create function gemelo.tienda_sucursal()
returns bigint language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select id from public.sucursal where gemelo_modo = 'exhibicion' order by id limit 1
$$;
revoke all on function gemelo.tienda_sucursal() from public, anon;
grant execute on function gemelo.tienda_sucursal() to authenticated, service_role;

-- La única ubicación de stock de la tienda (PISO). null si no existe.
create function gemelo.tienda_piso()
returns public.ubicacion language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select u.* from public.ubicacion u
  where u.sucursal_id = gemelo.tienda_sucursal() and u.codigo_zona = 'PISO' and u.activo
  order by u.id limit 1
$$;
revoke all on function gemelo.tienda_piso() from public, anon;
grant execute on function gemelo.tienda_piso() to authenticated, service_role;

create function gemelo.tienda_zona()
returns bigint language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select z.id from public.almacen_zona z where z.sucursal_id = gemelo.tienda_sucursal() and z.codigo = 'TIENDA'
$$;
revoke all on function gemelo.tienda_zona() from public, anon;
grant execute on function gemelo.tienda_zona() to authenticated, service_role;

-- Leer y marcar huecos: cualquier rol, de cualquier sucursal. Operar y la estructura:
-- además, el usuario debe ser de la tienda o no tener sucursal.
create function gemelo.tienda_exigir(p_roles text[], p_mensaje text, p_sucursal boolean)
returns void language plpgsql stable
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_rol text := public.app_rol_actual();
  v_sucursal bigint;
begin
  if v_rol is null or not (v_rol = any (p_roles)) then
    raise exception '%', p_mensaje using errcode = '42501';
  end if;
  if p_sucursal then
    select sucursal_id into v_sucursal from public.perfil where id = auth.uid();
    if v_sucursal is not null and v_sucursal is distinct from gemelo.tienda_sucursal() then
      raise exception 'Tu usuario pertenece a otra sucursal.' using errcode = '42501';
    end if;
  end if;
end $$;
revoke all on function gemelo.tienda_exigir(text[], text, boolean) from public, anon;
grant execute on function gemelo.tienda_exigir(text[], text, boolean) to authenticated, service_role;

create function gemelo.tienda_exigir_lectura() returns void language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select gemelo.tienda_exigir(array['admin', 'gerente', 'almacenero', 'reponedor', 'vendedor', 'cajero'],
    'No tienes acceso al gemelo de la tienda.', false)
$$;
revoke all on function gemelo.tienda_exigir_lectura() from public, anon;
grant execute on function gemelo.tienda_exigir_lectura() to authenticated, service_role;

create function gemelo.tienda_exigir_operacion() returns void language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select gemelo.tienda_exigir(array['admin', 'reponedor'],
    'Solo un administrador o un reponedor puede cambiar lo que se exhibe.', true)
$$;
revoke all on function gemelo.tienda_exigir_operacion() from public, anon;
grant execute on function gemelo.tienda_exigir_operacion() to authenticated, service_role;

create function gemelo.tienda_exigir_estructura() returns void language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select gemelo.tienda_exigir(array['admin'], 'Solo un administrador puede cambiar la estructura de la tienda.', true)
$$;
revoke all on function gemelo.tienda_exigir_estructura() from public, anon;
grant execute on function gemelo.tienda_exigir_estructura() to authenticated, service_role;

-- C2-2-3 en un mueble de dos caras; A-0-2 en uno de una.
create function gemelo.tienda_codigo(p_letra text, p_caras int, p_cara int, p_nivel int, p_ranura int)
returns text language sql immutable
set search_path = pg_catalog, public, pg_temp as $$
  select p_letra || case when p_caras > 1 then p_cara::text else '' end || '-' || p_nivel || '-' || p_ranura
$$;
revoke all on function gemelo.tienda_codigo(text, int, int, int, int) from public, anon;
grant execute on function gemelo.tienda_codigo(text, int, int, int, int) to authenticated, service_role;

-- Mueble de la tienda, bloqueado para cambiar su estructura.
create function gemelo.tienda_mueble(p_mueble_id bigint)
returns public.mueble language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
declare v_mueble public.mueble;
begin
  select * into v_mueble from public.mueble where id = p_mueble_id for update;
  if not found then
    raise exception 'Ese mueble ya no existe. Actualiza el plano.' using errcode = 'P0002';
  end if;
  if v_mueble.zona_id is distinct from gemelo.tienda_zona() then
    raise exception 'Ese mueble no es de la tienda.' using errcode = '22023';
  end if;
  return v_mueble;
end $$;
revoke all on function gemelo.tienda_mueble(bigint) from public, anon;
grant execute on function gemelo.tienda_mueble(bigint) to authenticated, service_role;

-- Ranura vigente con su código. Con p_libre, además la exige sin bloqueo (candado
-- compartido: nadie la bloquea a mitad de la operación).
create function gemelo.tienda_ranura(p_ranura_id bigint, p_libre boolean default false)
returns table (id bigint, mueble_id bigint, codigo text)
language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
declare v_motivo text;
begin
  select r.bloqueo_motivo into v_motivo from public.exhibicion_ranura r where r.id = p_ranura_id for share;
  if not found then
    raise exception 'Esa ranura ya no existe. Actualiza el plano.' using errcode = 'P0002';
  end if;
  if p_libre and v_motivo is not null then
    raise exception 'Ranura bloqueada: %', v_motivo using errcode = '22023';
  end if;
  return query
    select r.id, r.mueble_id, gemelo.tienda_codigo(m.letra, m.caras, r.cara, r.nivel, r.ranura)
    from public.exhibicion_ranura r join public.mueble m on m.id = r.mueble_id
    where r.id = p_ranura_id;
end $$;
revoke all on function gemelo.tienda_ranura(bigint, boolean) from public, anon;
grant execute on function gemelo.tienda_ranura(bigint, boolean) to authenticated, service_role;

create function gemelo.tienda_resolver_hueco(p_producto_id bigint, p_ranura_id bigint, p_resolucion text)
returns boolean language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.exhibicion_hueco
  set resuelto_por = public.app_usuario(null), resuelto_en = now(), resolucion = p_resolucion
  where ranura_id = p_ranura_id and producto_id = p_producto_id and resuelto_en is null;
  return found;
end $$;
revoke all on function gemelo.tienda_resolver_hueco(bigint, bigint, text) from public, anon;
grant execute on function gemelo.tienda_resolver_hueco(bigint, bigint, text) to authenticated, service_role;

create function gemelo.tienda_vacias(p_ids bigint[])
returns boolean language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select not exists (select 1 from public.exhibicion_producto where ranura_id = any (p_ids))
$$;
revoke all on function gemelo.tienda_vacias(bigint[]) from public, anon;
grant execute on function gemelo.tienda_vacias(bigint[]) to authenticated, service_role;

-- {x, y, w, h} en % → validado. null = el mueble no se dibuja en el plano.
create function gemelo.tienda_plano(p_plano jsonb)
returns numeric[] language plpgsql immutable
set search_path = pg_catalog, public, pg_temp as $$
declare v numeric[];
begin
  if p_plano is null or p_plano = 'null'::jsonb then return null; end if;
  begin
    v := array[(p_plano->>'x')::numeric, (p_plano->>'y')::numeric, (p_plano->>'w')::numeric, (p_plano->>'h')::numeric];
  exception when others then
    raise exception 'El lugar en el plano no es válido.' using errcode = '22023';
  end;
  if array_position(v, null) is not null or v[1] < 0 or v[2] < 0 or v[3] < 4 or v[4] < 4
    or v[1] + v[3] > 100 or v[2] + v[4] > 100 then
    raise exception 'El mueble debe quedar dentro del plano (mínimo 4 %% de lado).' using errcode = '22023';
  end if;
  return array[round(v[1], 2), round(v[2], 2), round(v[3], 2), round(v[4], 2)];
end $$;
revoke all on function gemelo.tienda_plano(jsonb) from public, anon;
grant execute on function gemelo.tienda_plano(jsonb) to authenticated, service_role;

-- La versión del mapa sube con cualquier cambio de muebles, ranuras o productos exhibidos.
create function gemelo.tienda_tocar_version()
returns trigger language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.exhibicion_version set actualizado_en = clock_timestamp() where id = 1;
  return null;
end $$;
revoke all on function gemelo.tienda_tocar_version() from public, anon;
grant execute on function gemelo.tienda_tocar_version() to authenticated, service_role;
create trigger exhibicion_version_producto after insert or update or delete on public.exhibicion_producto
  for each statement execute function gemelo.tienda_tocar_version();
create trigger exhibicion_version_ranura after insert or update or delete on public.exhibicion_ranura
  for each statement execute function gemelo.tienda_tocar_version();
create trigger exhibicion_version_mueble after insert or update or delete on public.mueble
  for each statement execute function gemelo.tienda_tocar_version();

-- Las RPC del almacén no pueden crear ubicaciones de stock en un mueble de la tienda
-- (gemelo_mueble_crear, gemelo_nivel_agregar y gemelo_ranura_agregar pasan por aquí).
create function gemelo.tienda_sin_ubicaciones()
returns trigger language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.mueble_id is not null and exists (
    select 1 from public.mueble m
    join public.almacen_zona z on z.id = m.zona_id
    join public.sucursal s on s.id = z.sucursal_id
    where m.id = new.mueble_id and s.gemelo_modo = 'exhibicion') then
    raise exception 'Los muebles de la tienda no tienen ubicaciones de stock: usa el gemelo de la tienda.'
      using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function gemelo.tienda_sin_ubicaciones() from public, anon;
grant execute on function gemelo.tienda_sin_ubicaciones() to authenticated, service_role;
create trigger tienda_sin_ubicaciones before insert or update of mueble_id on public.ubicacion
  for each row execute function gemelo.tienda_sin_ubicaciones();

-- La zona TIENDA no se borra con el flujo de borrado de almacenes.
create function gemelo.tienda_zona_fija()
returns trigger language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
begin
  if exists (select 1 from public.sucursal s where s.id = old.sucursal_id and s.gemelo_modo = 'exhibicion') then
    raise exception 'La zona de la tienda no se borra.' using errcode = '22023';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function gemelo.tienda_zona_fija() from public, anon;
grant execute on function gemelo.tienda_zona_fija() to authenticated, service_role;
create trigger tienda_zona_fija before update of estado or delete on public.almacen_zona
  for each row execute function gemelo.tienda_zona_fija();

-- ─── 5. Lectura ─────────────────────────────────────────────────────────────
-- Todo lo que pinta la vista Tienda, en una llamada. El número de cada producto es el
-- stock TOTAL de la tienda (PISO), igual en todos sus lugares.
create function public.tienda_gemelo()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_tienda bigint := gemelo.tienda_sucursal();
  v_central bigint := (gemelo.por_ubicar()).sucursal_id;
  v_piso bigint := (gemelo.tienda_piso()).id;
  v_zona bigint := gemelo.tienda_zona();
  v_resultado jsonb;
begin
  perform gemelo.tienda_exigir_lectura();
  if v_tienda is null or v_zona is null then
    raise exception 'Falta aplicar la migración del gemelo de la tienda.' using errcode = 'P0002';
  end if;

  with exhibidos as materialized (
    select distinct ep.producto_id
    from public.exhibicion_producto ep
    join public.exhibicion_ranura r on r.id = ep.ranura_id
    join public.mueble m on m.id = r.mueble_id
    where m.zona_id = v_zona
  ),
  en_camino as materialized (
    select l.producto_id,
           (array_agg(coalesce(s.numero, '#' || s.id) order by s.solicitado_en desc, s.id desc))[1] as numero,
           max(s.id) as solicitud_id,
           sum(l.cantidad_base) as cantidad
    from public.solicitud_traslado s
    join public.solicitud_traslado_linea l on l.solicitud_id = s.id
    where s.sucursal_destino_id = v_tienda
      and s.estado::text in ('SOLICITADO', 'EN_TRANSITO')
      and l.estado::text in ('POR_DESPACHAR', 'DESPACHADA')
      and l.producto_id in (select producto_id from exhibidos)
    group by l.producto_id
  ),
  datos as materialized (
    select p.id, p.nombre, p.sku_interno as sku, p.tipo, p.unidad_base, p.imagen_miniatura_url,
           gemelo.saldo(p.id, v_piso) as stock_tienda,
           (select ps.stock_min from public.producto_sucursal ps
             where ps.producto_id = p.id and ps.sucursal_id = v_tienda) as minimo,
           coalesce((select sum(greatest(s.cantidad_base, 0)) from public.stock_actual s
             join public.ubicacion u on u.id = s.ubicacion_id
             where s.producto_id = p.id and u.sucursal_id = v_central and u.activo and not u.excluye_disponible), 0)
             as stock_almacen,
           case when v_piso is null then null else gemelo.contado_en(p.id, v_piso) end as ultimo_conteo_en,
           (select jsonb_build_object('numero', c.numero, 'cantidad', c.cantidad, 'solicitud_id', c.solicitud_id)
             from en_camino c where c.producto_id = p.id) as en_camino
    from exhibidos e join public.producto p on p.id = e.producto_id
  ),
  huecos as materialized (
    select h.ranura_id, h.producto_id, h.marcado_por, h.marcado_en
    from public.exhibicion_hueco h
    join public.exhibicion_ranura r on r.id = h.ranura_id
    join public.mueble m on m.id = r.mueble_id
    where h.resuelto_en is null and m.zona_id = v_zona
  ),
  lugares as materialized (
    select r.id as ranura_id, r.mueble_id, gemelo.tienda_codigo(m.letra, m.caras, r.cara, r.nivel, r.ranura) as codigo,
           m.orden, m.letra, r.cara, r.nivel, r.ranura
    from public.exhibicion_ranura r join public.mueble m on m.id = r.mueble_id
    where m.zona_id = v_zona
  )
  select jsonb_build_object(
    'sucursal_id', v_tienda,
    'almacen_sucursal_id', v_central,
    'zona_id', v_zona,
    'piso_ubicacion_id', v_piso,
    'muebles', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', m.id, 'letra', m.letra, 'nombre', m.nombre, 'tipo', m.tipo, 'caras', m.caras,
          'plano', case when m.plano_x is null then null
            else jsonb_build_object('x', m.plano_x, 'y', m.plano_y, 'w', m.plano_w, 'h', m.plano_h) end,
          'cara1_nota', m.cara1_nota, 'cara2_nota', m.cara2_nota,
          'lados', coalesce((
            select jsonb_agg(jsonb_build_object('cara', c.cara, 'niveles', (
                select jsonb_agg(jsonb_build_object('nivel', n.nivel, 'ranuras', (
                    select jsonb_agg(jsonb_build_object(
                        'id', r.id, 'ranura', r.ranura,
                        'codigo', gemelo.tienda_codigo(m.letra, m.caras, r.cara, r.nivel, r.ranura),
                        'bloqueo_motivo', r.bloqueo_motivo, 'bloqueo_por', r.bloqueo_por, 'bloqueo_en', r.bloqueo_en,
                        'productos', coalesce((
                          select jsonb_agg(to_jsonb(d) || jsonb_build_object('hueco', (
                              select jsonb_build_object('por', h.marcado_por, 'en', h.marcado_en)
                              from huecos h where h.ranura_id = r.id and h.producto_id = d.id))
                            order by ep.orden, ep.id)
                          from public.exhibicion_producto ep join datos d on d.id = ep.producto_id
                          where ep.ranura_id = r.id), '[]'::jsonb)
                      ) order by r.ranura)
                    from public.exhibicion_ranura r
                    where r.mueble_id = m.id and r.cara = c.cara and r.nivel = n.nivel)
                  ) order by n.nivel)
                from (select distinct nivel from public.exhibicion_ranura
                      where mueble_id = m.id and cara = c.cara) n)
              ) order by c.cara)
            from (select distinct cara from public.exhibicion_ranura where mueble_id = m.id) c), '[]'::jsonb)
        ) order by m.orden, char_length(m.letra), m.letra)
      from public.mueble m where m.zona_id = v_zona), '[]'::jsonb),
    -- Huecos abiertos primero (el más viejo arriba); después, bajo el mínimo con lugar.
    'para_reponer', coalesce((
      select jsonb_agg(x.fila order by x.grupo, x.orden, x.nombre)
      from (
        select 0 as grupo, extract(epoch from h.marcado_en) as orden, d.nombre,
               to_jsonb(d) || jsonb_build_object('motivo', 'hueco', 'ranura_id', l.ranura_id, 'mueble_id', l.mueble_id,
                 'codigo', l.codigo, 'por', h.marcado_por, 'en', h.marcado_en) as fila
        from huecos h join datos d on d.id = h.producto_id join lugares l on l.ranura_id = h.ranura_id
        union all
        select 1, d.stock_tienda / d.minimo, d.nombre,
               to_jsonb(d) || jsonb_build_object('motivo', 'minimo', 'ranura_id', l.ranura_id, 'mueble_id', l.mueble_id,
                 'codigo', l.codigo, 'por', null, 'en', null)
        from datos d
        cross join lateral (
          select l.* from public.exhibicion_producto ep join lugares l on l.ranura_id = ep.ranura_id
          where ep.producto_id = d.id
          order by l.orden, char_length(l.letra), l.letra, l.cara, l.nivel, l.ranura limit 1) l
        where d.minimo > 0 and d.stock_tienda < d.minimo
          and not exists (select 1 from huecos h where h.producto_id = d.id)
      ) x), '[]'::jsonb),
    'sin_ubicacion', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id, 'nombre', p.nombre, 'sku', p.sku_interno, 'tipo', p.tipo, 'unidad_base', p.unidad_base,
          'stock_tienda', s.cantidad_base) order by s.cantidad_base desc, p.nombre)
      from public.stock_actual s join public.producto p on p.id = s.producto_id
      where s.ubicacion_id = v_piso and s.cantidad_base > 0
        and not exists (select 1 from exhibidos e where e.producto_id = s.producto_id)), '[]'::jsonb)
  ) into v_resultado;
  return v_resultado;
end $$;
revoke all on function public.tienda_gemelo() from public, anon;
grant execute on function public.tienda_gemelo() to authenticated, service_role;

-- Liviano, para el Seller: dónde se exhibe cada producto.
create function public.tienda_mapa()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_zona bigint := gemelo.tienda_zona();
begin
  perform gemelo.tienda_exigir_lectura();
  return jsonb_build_object(
    'version', (select actualizado_en from public.exhibicion_version where id = 1),
    'muebles', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', m.id, 'letra', m.letra, 'nombre', m.nombre, 'tipo', m.tipo, 'caras', m.caras,
          'plano', case when m.plano_x is null then null
            else jsonb_build_object('x', m.plano_x, 'y', m.plano_y, 'w', m.plano_w, 'h', m.plano_h) end
        ) order by m.orden, char_length(m.letra), m.letra)
      from public.mueble m where m.zona_id = v_zona), '[]'::jsonb),
    'lugares', coalesce((
      select jsonb_object_agg(t.producto_id::text, t.lugares)
      from (
        select ep.producto_id, jsonb_agg(jsonb_build_object(
            'codigo', gemelo.tienda_codigo(m.letra, m.caras, r.cara, r.nivel, r.ranura),
            'mueble_id', m.id, 'ranura_id', r.id,
            'descripcion', coalesce(m.nombre, 'Mueble ' || m.letra)
              || case when m.caras > 1 then ' · Cara ' || r.cara else '' end
              || ' · Nivel ' || r.nivel || ' · Ranura ' || r.ranura
          ) order by m.orden, char_length(m.letra), m.letra, r.cara, r.nivel, r.ranura) as lugares
        from public.exhibicion_producto ep
        join public.exhibicion_ranura r on r.id = ep.ranura_id
        join public.mueble m on m.id = r.mueble_id
        where m.zona_id = v_zona
        group by ep.producto_id
      ) t), '{}'::jsonb));
end $$;
revoke all on function public.tienda_mapa() from public, anon;
grant execute on function public.tienda_mapa() to authenticated, service_role;

-- ─── 6. Exhibición y huecos (sin tocar stock ni Kardex) ─────────────────────
create function public.tienda_exhibir(p_producto_id bigint, p_ranura_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.tienda_exigir_operacion();
  perform 1 from gemelo.tienda_ranura(p_ranura_id, true);
  if not exists (select 1 from public.producto where id = p_producto_id) then
    raise exception 'Ese producto no existe.' using errcode = 'P0002';
  end if;
  insert into public.exhibicion_producto (ranura_id, producto_id, orden, creado_por)
  select p_ranura_id, p_producto_id, coalesce(max(orden), 0) + 1, public.app_usuario(null)
  from public.exhibicion_producto where ranura_id = p_ranura_id
  on conflict (ranura_id, producto_id) do nothing;
end $$;
revoke all on function public.tienda_exhibir(bigint, bigint) from public, anon;
grant execute on function public.tienda_exhibir(bigint, bigint) to authenticated, service_role;

create function public.tienda_quitar_exhibicion(p_producto_id bigint, p_ranura_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.tienda_exigir_operacion();
  perform 1 from gemelo.tienda_ranura(p_ranura_id);
  delete from public.exhibicion_producto where ranura_id = p_ranura_id and producto_id = p_producto_id;
  if not found then
    raise exception 'Ese producto ya no se exhibe ahí. Actualiza el plano.' using errcode = 'P0002';
  end if;
  perform gemelo.tienda_resolver_hueco(p_producto_id, p_ranura_id, 'QUITADO');
end $$;
revoke all on function public.tienda_quitar_exhibicion(bigint, bigint) from public, anon;
grant execute on function public.tienda_quitar_exhibicion(bigint, bigint) to authenticated, service_role;

create function public.tienda_mover_exhibicion(p_producto_id bigint, p_desde bigint, p_hasta bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.tienda_exigir_operacion();
  if p_desde = p_hasta then
    raise exception 'Ya se exhibe en esa ranura.' using errcode = '22023';
  end if;
  perform 1 from gemelo.tienda_ranura(p_desde);
  perform 1 from gemelo.tienda_ranura(p_hasta, true);
  delete from public.exhibicion_producto where ranura_id = p_desde and producto_id = p_producto_id;
  if not found then
    raise exception 'Ese producto ya no se exhibe ahí. Actualiza el plano.' using errcode = 'P0002';
  end if;
  perform gemelo.tienda_resolver_hueco(p_producto_id, p_desde, 'QUITADO');
  insert into public.exhibicion_producto (ranura_id, producto_id, orden, creado_por)
  select p_hasta, p_producto_id, coalesce(max(orden), 0) + 1, public.app_usuario(null)
  from public.exhibicion_producto where ranura_id = p_hasta
  on conflict (ranura_id, producto_id) do nothing;
end $$;
revoke all on function public.tienda_mover_exhibicion(bigint, bigint, bigint) from public, anon;
grant execute on function public.tienda_mover_exhibicion(bigint, bigint, bigint) to authenticated, service_role;

-- Cualquiera (vendedor y cajero incluidos) marca «Se está acabando aquí».
create function public.tienda_marcar_hueco(p_producto_id bigint, p_ranura_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.tienda_exigir_lectura();
  perform 1 from gemelo.tienda_ranura(p_ranura_id);
  if not exists (select 1 from public.exhibicion_producto where ranura_id = p_ranura_id and producto_id = p_producto_id) then
    raise exception 'Ese producto no se exhibe en esa ranura. Actualiza el plano.' using errcode = 'P0002';
  end if;
  insert into public.exhibicion_hueco (ranura_id, producto_id, marcado_por)
  values (p_ranura_id, p_producto_id, public.app_usuario(null))
  on conflict (ranura_id, producto_id) where resuelto_en is null do nothing;
end $$;
revoke all on function public.tienda_marcar_hueco(bigint, bigint) from public, anon;
grant execute on function public.tienda_marcar_hueco(bigint, bigint) to authenticated, service_role;

create function public.tienda_quitar_hueco(p_producto_id bigint, p_ranura_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.tienda_exigir_operacion();
  perform 1 from gemelo.tienda_ranura(p_ranura_id);
  perform gemelo.tienda_resolver_hueco(p_producto_id, p_ranura_id, 'REPUESTO');
end $$;
revoke all on function public.tienda_quitar_hueco(bigint, bigint) from public, anon;
grant execute on function public.tienda_quitar_hueco(bigint, bigint) to authenticated, service_role;

-- El mismo conteo de dos resultados del almacén, sobre la ubicación PISO de la tienda
-- (total de todos sus lugares). Queda en gemelo_conteo como los del almacén.
create function public.tienda_conteo_registrar(
  p_producto_id bigint, p_contado_base numeric, p_saldo_esperado numeric default null
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_piso bigint := (gemelo.tienda_piso()).id;
  v_sistema numeric;
  v_kardex bigint;
  v_resultado text := 'CORRECTO';
begin
  perform gemelo.tienda_exigir_operacion();
  if v_piso is null then
    raise exception 'La tienda no tiene su ubicación de stock (PISO).' using errcode = 'P0002';
  end if;
  if p_contado_base is null or not (p_contado_base >= 0 and p_contado_base < 'Infinity'::numeric) then
    raise exception 'Indica una cantidad contada válida (0 o más).' using errcode = '22023';
  end if;
  if not exists (select 1 from public.producto where id = p_producto_id) then
    raise exception 'Ese producto no existe.' using errcode = 'P0002';
  end if;
  perform gemelo.bloquear(p_producto_id, v_piso);
  v_sistema := gemelo.saldo(p_producto_id, v_piso);
  if p_saldo_esperado is not null and p_saldo_esperado <> v_sistema then
    raise exception 'TIENDA_CAMBIO: El stock de la tienda cambió recién (una venta o un traslado).'
      using errcode = 'P0001';
  end if;
  if p_contado_base <> v_sistema then
    v_resultado := 'AJUSTE';
    v_kardex := public.registrar_ajuste(p_producto_id, v_piso, p_contado_base,
      'Ajuste por conteo · Gemelo de la tienda', 'GEMELO TIENDA');
  end if;
  insert into public.gemelo_conteo (
    producto_id, ubicacion_id, cantidad_sistema_base, cantidad_contada_base, resultado, kardex_id, usuario
  ) values (p_producto_id, v_piso, v_sistema, p_contado_base, v_resultado, v_kardex, public.app_usuario(null));
  return jsonb_build_object('resultado', v_resultado, 'sistema', v_sistema, 'contado', p_contado_base, 'kardex_id', v_kardex);
end $$;
revoke all on function public.tienda_conteo_registrar(bigint, numeric, numeric) from public, anon;
grant execute on function public.tienda_conteo_registrar(bigint, numeric, numeric) to authenticated, service_role;

-- ─── 7. Estructura (solo admin) ─────────────────────────────────────────────
create function public.tienda_mueble_crear(
  p_letra text default null, p_nombre text default null, p_tipo text default 'estante', p_caras int default 1,
  p_niveles int default 4, p_ranuras int default 4, p_plano jsonb default null
) returns bigint language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_zona bigint := gemelo.tienda_zona();
  v_letra text := nullif(upper(btrim(p_letra)), '');
  v_plano numeric[];
  v_id bigint;
begin
  perform gemelo.tienda_exigir_estructura();
  if p_tipo is null or p_tipo not in ('estante', 'pallet', 'gondola', 'vitrina', 'exhibidor', 'pared', 'mostrador') then
    raise exception 'Tipo de mueble inválido.' using errcode = '22023';
  end if;
  if p_caras is null or p_caras not between 1 and 2 then
    raise exception 'Un mueble tiene una o dos caras.' using errcode = '22023';
  end if;
  if p_niveles is null or p_niveles not between 1 and 10 then
    raise exception 'Máximo 10 filas (niveles 0 a 9)' using errcode = '22023';
  end if;
  if p_ranuras is null or p_ranuras not between 1 and 8 then
    raise exception 'Máximo 8 ranuras por nivel' using errcode = '22023';
  end if;
  v_plano := gemelo.tienda_plano(p_plano);
  perform 1 from public.almacen_zona where id = v_zona for update;
  if not found then
    raise exception 'Falta aplicar la migración del gemelo de la tienda.' using errcode = 'P0002';
  end if;

  if v_letra is null then
    select l.letra into v_letra
    from (
      select i, case when i <= 26 then chr(64 + i)
                     else chr(64 + (i - 1) / 26) || chr(65 + (i - 1) % 26) end as letra
      from generate_series(1, 702) as i
    ) l
    where not exists (select 1 from public.mueble m where m.zona_id = v_zona and m.letra = l.letra)
    order by l.i limit 1;
  elsif v_letra !~ '^[A-Z]{1,2}$' then
    raise exception 'La letra del mueble va de A a ZZ.' using errcode = '22023';
  elsif exists (select 1 from public.mueble where zona_id = v_zona and letra = v_letra) then
    raise exception 'Ya existe el mueble %.', v_letra using errcode = '23505';
  end if;

  insert into public.mueble (zona_id, letra, nombre, orden, creado_por, tipo, caras, plano_x, plano_y, plano_w, plano_h)
  values (v_zona, v_letra, nullif(btrim(p_nombre), ''), 0, public.app_usuario(null), p_tipo, p_caras,
          v_plano[1], v_plano[2], v_plano[3], v_plano[4])
  returning id into v_id;

  insert into public.exhibicion_ranura (mueble_id, cara, nivel, ranura)
  select v_id, c, n, r
  from generate_series(1, p_caras) as c, generate_series(0, p_niveles - 1) as n, generate_series(1, p_ranuras) as r;
  return v_id;
end $$;
revoke all on function public.tienda_mueble_crear(text, text, text, int, int, int, jsonb) from public, anon;
grant execute on function public.tienda_mueble_crear(text, text, text, int, int, int, jsonb) to authenticated, service_role;

create function public.tienda_mueble_plano(p_mueble_id bigint, p_plano jsonb)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_plano numeric[];
begin
  perform gemelo.tienda_exigir_estructura();
  v_plano := gemelo.tienda_plano(p_plano);
  perform gemelo.tienda_mueble(p_mueble_id);
  update public.mueble set plano_x = v_plano[1], plano_y = v_plano[2], plano_w = v_plano[3], plano_h = v_plano[4]
  where id = p_mueble_id;
end $$;
revoke all on function public.tienda_mueble_plano(bigint, jsonb) from public, anon;
grant execute on function public.tienda_mueble_plano(bigint, jsonb) to authenticated, service_role;

create function public.tienda_mueble_editar(
  p_mueble_id bigint, p_nombre text, p_tipo text, p_cara1_nota text default null, p_cara2_nota text default null
) returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.tienda_exigir_estructura();
  if p_tipo is null or p_tipo not in ('estante', 'pallet', 'gondola', 'vitrina', 'exhibidor', 'pared', 'mostrador') then
    raise exception 'Tipo de mueble inválido.' using errcode = '22023';
  end if;
  perform gemelo.tienda_mueble(p_mueble_id);
  update public.mueble
  set nombre = nullif(btrim(p_nombre), ''), tipo = p_tipo,
      cara1_nota = nullif(btrim(p_cara1_nota), ''), cara2_nota = nullif(btrim(p_cara2_nota), '')
  where id = p_mueble_id;
end $$;
revoke all on function public.tienda_mueble_editar(bigint, text, text, text, text) from public, anon;
grant execute on function public.tienda_mueble_editar(bigint, text, text, text, text) to authenticated, service_role;

create function public.tienda_nivel_agregar(p_mueble_id bigint, p_cara int)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_mueble public.mueble;
  v_nivel int;
  v_ranuras int;
begin
  perform gemelo.tienda_exigir_estructura();
  v_mueble := gemelo.tienda_mueble(p_mueble_id);
  if p_cara is null or p_cara not between 1 and v_mueble.caras then
    raise exception 'Ese mueble no tiene la cara %.', p_cara using errcode = '22023';
  end if;
  select max(nivel) into v_nivel from public.exhibicion_ranura where mueble_id = p_mueble_id and cara = p_cara;
  if v_nivel >= 9 then
    raise exception 'Máximo 10 filas (niveles 0 a 9)' using errcode = '22023';
  end if;
  select count(*) into v_ranuras from public.exhibicion_ranura
  where mueble_id = p_mueble_id and cara = p_cara and nivel = v_nivel;
  insert into public.exhibicion_ranura (mueble_id, cara, nivel, ranura)
  select p_mueble_id, p_cara, coalesce(v_nivel + 1, 0), r from generate_series(1, greatest(v_ranuras, 1)) as r;
end $$;
revoke all on function public.tienda_nivel_agregar(bigint, int) from public, anon;
grant execute on function public.tienda_nivel_agregar(bigint, int) to authenticated, service_role;

create function public.tienda_nivel_quitar(p_mueble_id bigint, p_cara int)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_nivel int;
  v_ids bigint[];
begin
  perform gemelo.tienda_exigir_estructura();
  perform gemelo.tienda_mueble(p_mueble_id);
  if (select count(distinct nivel) from public.exhibicion_ranura where mueble_id = p_mueble_id and cara = p_cara) <= 1 then
    raise exception 'Cada cara debe tener al menos un nivel' using errcode = '22023';
  end if;
  select max(nivel) into v_nivel from public.exhibicion_ranura where mueble_id = p_mueble_id and cara = p_cara;
  select array_agg(id) into v_ids from public.exhibicion_ranura
  where mueble_id = p_mueble_id and cara = p_cara and nivel = v_nivel;
  if not gemelo.tienda_vacias(v_ids) then
    raise exception 'El nivel superior tiene productos exhibidos' using errcode = '22023';
  end if;
  delete from public.exhibicion_ranura where id = any (v_ids);
end $$;
revoke all on function public.tienda_nivel_quitar(bigint, int) from public, anon;
grant execute on function public.tienda_nivel_quitar(bigint, int) to authenticated, service_role;

create function public.tienda_ranura_agregar(p_mueble_id bigint, p_cara int, p_nivel int)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_ultima int;
begin
  perform gemelo.tienda_exigir_estructura();
  perform gemelo.tienda_mueble(p_mueble_id);
  select max(ranura) into v_ultima from public.exhibicion_ranura
  where mueble_id = p_mueble_id and cara = p_cara and nivel = p_nivel;
  if v_ultima is null then
    raise exception 'Ese nivel ya no existe. Actualiza el plano.' using errcode = 'P0002';
  end if;
  if v_ultima >= 8 then
    raise exception 'Máximo 8 ranuras por nivel' using errcode = '22023';
  end if;
  insert into public.exhibicion_ranura (mueble_id, cara, nivel, ranura) values (p_mueble_id, p_cara, p_nivel, v_ultima + 1);
end $$;
revoke all on function public.tienda_ranura_agregar(bigint, int, int) from public, anon;
grant execute on function public.tienda_ranura_agregar(bigint, int, int) to authenticated, service_role;

create function public.tienda_ranura_quitar(p_mueble_id bigint, p_cara int, p_nivel int)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id bigint;
  v_ranura int;
begin
  perform gemelo.tienda_exigir_estructura();
  perform gemelo.tienda_mueble(p_mueble_id);
  select id, ranura into v_id, v_ranura from public.exhibicion_ranura
  where mueble_id = p_mueble_id and cara = p_cara and nivel = p_nivel
  order by ranura desc limit 1;
  if v_id is null then
    raise exception 'Ese nivel ya no existe. Actualiza el plano.' using errcode = 'P0002';
  end if;
  if v_ranura <= 1 then
    raise exception 'Cada nivel debe tener al menos una ranura' using errcode = '22023';
  end if;
  if not gemelo.tienda_vacias(array[v_id]) then
    raise exception 'La última ranura de ese nivel tiene productos exhibidos' using errcode = '22023';
  end if;
  delete from public.exhibicion_ranura where id = v_id;
end $$;
revoke all on function public.tienda_ranura_quitar(bigint, int, int) from public, anon;
grant execute on function public.tienda_ranura_quitar(bigint, int, int) to authenticated, service_role;

create function public.tienda_mueble_eliminar(p_mueble_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_ids bigint[];
begin
  perform gemelo.tienda_exigir_estructura();
  perform gemelo.tienda_mueble(p_mueble_id);
  select coalesce(array_agg(id), '{}') into v_ids from public.exhibicion_ranura where mueble_id = p_mueble_id;
  if not gemelo.tienda_vacias(v_ids) then
    raise exception 'Quita los productos exhibidos antes de eliminar el mueble' using errcode = '22023';
  end if;
  delete from public.exhibicion_ranura where mueble_id = p_mueble_id;
  delete from public.mueble where id = p_mueble_id;
end $$;
revoke all on function public.tienda_mueble_eliminar(bigint) from public, anon;
grant execute on function public.tienda_mueble_eliminar(bigint) to authenticated, service_role;

create function public.tienda_ranura_bloquear(p_ranura_id bigint, p_motivo text)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.tienda_exigir(array['admin'], 'Solo un administrador puede bloquear ranuras', true);
  if p_motivo is null or p_motivo not in ('Rota', 'Reservada', 'En limpieza') then
    raise exception 'Motivo de bloqueo inválido.' using errcode = '22023';
  end if;
  perform 1 from gemelo.tienda_ranura(p_ranura_id);
  update public.exhibicion_ranura
  set bloqueo_motivo = p_motivo, bloqueo_por = public.app_usuario(null), bloqueo_en = now()
  where id = p_ranura_id and bloqueo_motivo is distinct from p_motivo;
end $$;
revoke all on function public.tienda_ranura_bloquear(bigint, text) from public, anon;
grant execute on function public.tienda_ranura_bloquear(bigint, text) to authenticated, service_role;

create function public.tienda_ranura_desbloquear(p_ranura_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.tienda_exigir(array['admin'], 'Solo un administrador puede bloquear ranuras', true);
  perform 1 from gemelo.tienda_ranura(p_ranura_id);
  update public.exhibicion_ranura set bloqueo_motivo = null, bloqueo_por = null, bloqueo_en = null
  where id = p_ranura_id and bloqueo_motivo is not null;
end $$;
revoke all on function public.tienda_ranura_desbloquear(bigint) from public, anon;
grant execute on function public.tienda_ranura_desbloquear(bigint) to authenticated, service_role;

notify pgrst, 'reload schema';

-- ─── ENSAYO de comportamiento (laboratorio, con la migración ya aplicada) ────
-- Copiar sin el comentario. Es solo DML y termina SIEMPRE en RAISE EXCEPTION.
/*
do $ensayo_tienda$
declare
  v_admin uuid; v_piso bigint; v_producto bigint; v_saldo numeric; v_mueble bigint; v_a bigint; v_b bigint;
  v_k0 bigint; v_k1 bigint; v_s0 numeric; v_s1 numeric; v_codigo text; v_e1 text; v_e2 text;
  v_gemelo jsonb; v_hueco text; v_huecos bigint; v_conteo jsonb;
begin
  select id into v_admin from perfil where rol = 'admin' and activo and sucursal_id is null limit 1;
  select (gemelo.tienda_piso()).id into v_piso;
  select producto_id, cantidad_base into v_producto, v_saldo
  from stock_actual where ubicacion_id = v_piso and cantidad_base >= 2 limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);
  perform set_config('request.jwt.claim.sub', v_admin::text, true);

  select count(*) into v_k0 from kardex_transacciones;
  select coalesce(sum(cantidad_base), 0) into v_s0 from stock_actual;

  v_mueble := tienda_mueble_crear('ZZ', 'Ensayo', 'gondola', 2, 3, 3, '{"x": 40, "y": 40, "w": 20, "h": 10}');
  select id into v_a from exhibicion_ranura where mueble_id = v_mueble and cara = 2 and nivel = 2 and ranura = 3;
  select id into v_b from exhibicion_ranura where mueble_id = v_mueble and cara = 1 and nivel = 0 and ranura = 1;
  select codigo into v_codigo from gemelo.tienda_ranura(v_a);
  perform tienda_exhibir(v_producto, v_a);
  perform tienda_marcar_hueco(v_producto, v_a);
  perform tienda_marcar_hueco(v_producto, v_a);
  select count(*) into v_huecos from exhibicion_hueco where ranura_id = v_a and resuelto_en is null;
  v_gemelo := tienda_gemelo();
  perform tienda_mover_exhibicion(v_producto, v_a, v_b);
  select resolucion into v_hueco from exhibicion_hueco where ranura_id = v_a order by id desc limit 1;
  perform tienda_ranura_bloquear(v_a, 'Rota');
  begin perform tienda_exhibir(v_producto, v_a); exception when others then v_e1 := sqlerrm; end;
  begin perform gemelo_nivel_agregar(v_mueble); exception when others then v_e2 := sqlerrm; end;

  select count(*) into v_k1 from kardex_transacciones;
  select coalesce(sum(cantidad_base), 0) into v_s1 from stock_actual;
  v_conteo := tienda_conteo_registrar(v_producto, v_saldo, v_saldo);

  raise exception 'ENSAYO TIENDA: código % (esperado ZZ2-2-3); huecos abiertos % (esperado 1); para reponer %; hueco al mover %; exhibir bloqueada «%»; gemelo del almacén «%»; kardex % -> % y stock % -> % (iguales); conteo % (esperado CORRECTO); mapa %',
    v_codigo, v_huecos, jsonb_array_length(v_gemelo->'para_reponer'), v_hueco, v_e1, v_e2,
    v_k0, v_k1, v_s0, v_s1, v_conteo->>'resultado', tienda_mapa()->'lugares'->(v_producto::text);
end $ensayo_tienda$;
*/
