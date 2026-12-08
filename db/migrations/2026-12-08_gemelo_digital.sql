-- Gemelo digital del almacén: Almacén → Mueble → Nivel → Ranura.
--
-- BLOQUEA EL PR: la pestaña «Gemelo digital» llama a estas RPC. Aplicar ANTES del merge.
-- NO APLICADA. La aplica Ness con el ritual: PASO 0, ensayo, laboratorio (VM) y producción.
--
-- ATENCIÓN: en el SQL Editor, BEGIN … ROLLBACK **no deshace de forma fiable**
-- CREATE FUNCTION / CREATE VIEW. Ensayar este archivo en el laboratorio, no en
-- producción, y detenerse antes de la sección 4 (vista y funciones) para confirmar
-- contra qué base se está ejecutando. El ensayo de comportamiento del final es solo
-- DML y termina en RAISE EXCEPTION, así que no deja nada escrito.
--
-- ─── PASO 0 (solo lectura) ──────────────────────────────────────────────────
-- select sucursal_id, codigo_zona, count(*) from public.ubicacion group by 1, 2 order by 1, 2;
-- select * from public.ubicacion where es_recepcion and codigo_zona = 'POR UBICAR';
-- select rol, activo, count(*) from public.perfil group by 1, 2 order by 1;
-- select column_name from information_schema.columns
--   where table_schema = 'public' and table_name = 'ubicacion';
-- select c.relname, c.relrowsecurity, p.policyname, p.cmd from pg_class c
--   left join pg_policies p on p.schemaname = 'public' and p.tablename = c.relname
--   where c.relnamespace = 'public'::regnamespace
--     and c.relname in ('ubicacion', 'producto_ubicacion', 'stock_actual');
--
-- Resultado en producción (2026-12-08): ubicacion.activo YA existe (no se agrega);
-- existen los roles gerente y almacenero (no se crea ninguno); POR UBICAR es la
-- fila es_recepcion de Almacén Central.

-- ─── 1. Tablas ──────────────────────────────────────────────────────────────
create table public.almacen_zona (
  id bigint generated always as identity primary key,
  sucursal_id bigint not null references public.sucursal(id),
  codigo text not null check (codigo = upper(btrim(codigo)) and char_length(codigo) between 1 and 40),
  nombre text not null,
  orden smallint not null default 0,
  estado text not null default 'activo' check (estado in ('activo', 'borrado_pendiente')),
  borrado_solicitado_por text,
  borrado_solicitado_en timestamptz,
  creado_por text,
  creado_en timestamptz not null default now(),
  unique (sucursal_id, codigo)
);

create table public.mueble (
  id bigint generated always as identity primary key,
  zona_id bigint not null references public.almacen_zona(id),
  letra text not null check (letra ~ '^[A-Z]{1,2}$'),
  nombre text,
  orden smallint not null default 0,
  creado_por text,
  creado_en timestamptz not null default now(),
  unique (zona_id, letra)
);

-- ─── 2. Columnas ────────────────────────────────────────────────────────────
alter table public.ubicacion
  add column mueble_id bigint references public.mueble(id),
  add column mueble_nivel smallint check (mueble_nivel between 0 and 9),
  add column mueble_ranura smallint check (mueble_ranura between 1 and 8),
  add constraint ubicacion_ranura_completa
    check (num_nulls(mueble_id, mueble_nivel, mueble_ranura) in (0, 3));

create unique index ux_ubicacion_ranura on public.ubicacion (mueble_id, mueble_nivel, mueble_ranura)
  where mueble_id is not null;

-- Interno: no entra en catalogo_version_bump_cambio. null = mediana.
alter table public.producto
  add column tamano_caja text check (tamano_caja in ('chica', 'mediana', 'grande'));

create table public.gemelo_conteo (
  id bigint generated always as identity primary key,
  producto_id bigint not null references public.producto(id) on delete cascade,
  ubicacion_id bigint not null references public.ubicacion(id),
  cantidad_sistema_base numeric not null,
  cantidad_contada_base numeric not null,
  resultado text not null check (resultado in ('CORRECTO', 'AJUSTE')),
  kardex_id bigint,
  usuario text,
  creado_en timestamptz not null default now()
);
create index ix_gemelo_conteo_par on public.gemelo_conteo (producto_id, ubicacion_id, creado_en desc);

-- Solo lectura desde la API: todo se escribe por las RPC.
alter table public.almacen_zona enable row level security;
alter table public.mueble enable row level security;
alter table public.gemelo_conteo enable row level security;
revoke all on public.almacen_zona, public.mueble, public.gemelo_conteo from anon, authenticated;
grant select on public.almacen_zona, public.mueble, public.gemelo_conteo to authenticated;
grant all on public.almacen_zona, public.mueble, public.gemelo_conteo to service_role;
create policy almacen_zona_lectura on public.almacen_zona for select to authenticated using (true);
create policy mueble_lectura on public.mueble for select to authenticated using (true);
create policy gemelo_conteo_lectura on public.gemelo_conteo for select to authenticated using (true);

-- ─── 3. Semilla ─────────────────────────────────────────────────────────────
-- Almacén Central es la sucursal de la fila POR UBICAR. Las demás zonas antiguas
-- no se siembran, y POR UBICAR no es un almacén.
insert into public.almacen_zona (sucursal_id, codigo, nombre, orden, creado_por)
select u.sucursal_id, z.codigo, z.codigo, z.orden, 'migracion gemelo_digital'
from public.ubicacion u
cross join (values ('HUECO', 1), ('GARAJE', 2), ('PLANTA BAJA', 3), ('SECTOR ARTE', 4)) as z(codigo, orden)
where u.es_recepcion and u.activo and u.codigo_zona = 'POR UBICAR';

-- ─── 4. Esquema interno ─────────────────────────────────────────────────────
create schema gemelo;
revoke all on schema gemelo from public, anon, authenticated;

-- Una caja = producto asignado a la ubicación o con saldo distinto de cero.
create view gemelo.caja as
select x.producto_id, x.ubicacion_id, sum(x.cantidad_base) as cantidad_base, bool_or(x.asignada) as asignada
from (
  select s.producto_id, s.ubicacion_id, s.cantidad_base, false as asignada
  from public.stock_actual s where s.cantidad_base <> 0
  union all
  select pu.producto_id, pu.ubicacion_id, 0, true from public.producto_ubicacion pu
) x
group by x.producto_id, x.ubicacion_id;

create function gemelo.por_ubicar()
returns public.ubicacion language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select u.* from public.ubicacion u
  where u.es_recepcion and u.activo and u.codigo_zona = 'POR UBICAR'
  limit 1
$$;
revoke all on function gemelo.por_ubicar() from public, anon;
grant execute on function gemelo.por_ubicar() to authenticated, service_role;

-- De dónde se puede traer stock a una ranura: Por ubicar y las ubicaciones anteriores
-- al gemelo. Fuera quedan las ranuras (eso es mover) y lo que no cuenta como disponible.
create view gemelo.origen as
select u.* from public.ubicacion u
where u.activo and u.mueble_id is null and not u.excluye_disponible
  and u.sucursal_id = (gemelo.por_ubicar()).sucursal_id;

create function gemelo.exigir(p_roles text[], p_mensaje text)
returns void language plpgsql stable
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_rol text := public.app_rol_actual();
  v_sucursal bigint;
begin
  if v_rol is null or not (v_rol = any (p_roles)) then
    raise exception '%', p_mensaje using errcode = '42501';
  end if;
  select sucursal_id into v_sucursal from public.perfil where id = auth.uid();
  if v_sucursal is not null and v_sucursal <> (gemelo.por_ubicar()).sucursal_id then
    raise exception 'Tu usuario pertenece a otra sucursal.' using errcode = '42501';
  end if;
end $$;
revoke all on function gemelo.exigir(text[], text) from public, anon;
grant execute on function gemelo.exigir(text[], text) to authenticated, service_role;

create function gemelo.exigir_lectura() returns void language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select gemelo.exigir(array['admin', 'gerente', 'almacenero'], 'No tienes acceso al gemelo digital.')
$$;
revoke all on function gemelo.exigir_lectura() from public, anon;
grant execute on function gemelo.exigir_lectura() to authenticated, service_role;

create function gemelo.exigir_operacion() returns void language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select gemelo.exigir(array['admin', 'almacenero'], 'Solo un administrador o un almacenero puede mover o contar cajas.')
$$;
revoke all on function gemelo.exigir_operacion() from public, anon;
grant execute on function gemelo.exigir_operacion() to authenticated, service_role;

create function gemelo.exigir_estructura() returns void language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select gemelo.exigir(array['admin'], 'Solo un administrador puede cambiar la estructura')
$$;
revoke all on function gemelo.exigir_estructura() from public, anon;
grant execute on function gemelo.exigir_estructura() to authenticated, service_role;

create function gemelo.saldo(p_producto_id bigint, p_ubicacion_id bigint)
returns numeric language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select s.cantidad_base from public.stock_actual s
    where s.producto_id = p_producto_id and s.ubicacion_id = p_ubicacion_id), 0)
$$;
revoke all on function gemelo.saldo(bigint, bigint) from public, anon;
grant execute on function gemelo.saldo(bigint, bigint) to authenticated, service_role;

-- Mismo candado que usan registrar_traslado y registrar_ajuste.
create function gemelo.bloquear(p_producto_id bigint, p_a bigint, p_b bigint default null)
returns void language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_producto_id::text || ':' || least(p_a, coalesce(p_b, p_a))::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_producto_id::text || ':' || greatest(p_a, coalesce(p_b, p_a))::text, 0));
end $$;
revoke all on function gemelo.bloquear(bigint, bigint, bigint) from public, anon;
grant execute on function gemelo.bloquear(bigint, bigint, bigint) to authenticated, service_role;

-- Ranura vigente del gemelo, con su almacén y su código corto A-3-2.
create function gemelo.ranura(p_ubicacion_id bigint)
returns table (zona_id bigint, zona text, codigo text)
language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
begin
  return query
    select z.id, z.codigo, m.letra || '-' || u.mueble_nivel || '-' || u.mueble_ranura
    from public.ubicacion u
    join public.mueble m on m.id = u.mueble_id
    join public.almacen_zona z on z.id = m.zona_id
    where u.id = p_ubicacion_id and u.activo;
  if not found then
    raise exception 'Esa ranura ya no existe. Actualiza el plano.' using errcode = 'P0002';
  end if;
end $$;
revoke all on function gemelo.ranura(bigint) from public, anon;
grant execute on function gemelo.ranura(bigint) to authenticated, service_role;

-- Traslada una cantidad CON SIGNO. Un saldo negativo se mueve como en el
-- reordenamiento del 2026-10-28: par TRASLADO con origen +x y destino -x.
create function gemelo.trasladar(
  p_producto_id bigint, p_origen bigint, p_destino bigint, p_cantidad_base numeric, p_referencia text
) returns void language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_presentacion bigint;
  v_factor numeric;
  v_grupo bigint;
begin
  if p_cantidad_base = 0 then return; end if;
  select id, factor_unidad_base into v_presentacion, v_factor
  from public.presentacion where producto_id = p_producto_id and es_base
  order by activo desc, id limit 1;
  if v_presentacion is null then
    raise exception 'El producto no tiene presentación base.';
  end if;

  if p_cantidad_base > 0 then
    perform public.registrar_traslado(v_presentacion, p_origen, p_destino, p_cantidad_base / v_factor, p_referencia);
    return;
  end if;

  v_grupo := nextval('public.traslado_grupo_seq');
  insert into public.kardex_transacciones (
    producto_id, ubicacion_id, cantidad, tipo_movimiento, referencia,
    presentacion_id, cantidad_origen, factor_a_base_snap, traslado_grupo_id, fecha_efectiva, creado_por
  ) values
    (p_producto_id, p_origen, -p_cantidad_base, 'TRASLADO', p_referencia,
      v_presentacion, p_cantidad_base / v_factor, v_factor, v_grupo, current_date, public.app_usuario(null)),
    (p_producto_id, p_destino, p_cantidad_base, 'TRASLADO', p_referencia,
      v_presentacion, p_cantidad_base / v_factor, v_factor, v_grupo, current_date, public.app_usuario(null));
end $$;
revoke all on function gemelo.trasladar(bigint, bigint, bigint, numeric, text) from public, anon;
grant execute on function gemelo.trasladar(bigint, bigint, bigint, numeric, text) to authenticated, service_role;

create function gemelo.asignar(p_producto_id bigint, p_ubicacion_id bigint, p_principal boolean default false)
returns void language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
declare v_principal boolean;
begin
  v_principal := p_principal
    or not exists (select 1 from public.producto_ubicacion where producto_id = p_producto_id);
  if v_principal then
    update public.producto_ubicacion set es_principal = false
    where producto_id = p_producto_id and es_principal and ubicacion_id <> p_ubicacion_id;
  end if;
  insert into public.producto_ubicacion (producto_id, ubicacion_id, es_principal)
  values (p_producto_id, p_ubicacion_id, v_principal)
  on conflict (producto_id, ubicacion_id) do update
    set es_principal = public.producto_ubicacion.es_principal or excluded.es_principal;
end $$;
revoke all on function gemelo.asignar(bigint, bigint, boolean) from public, anon;
grant execute on function gemelo.asignar(bigint, bigint, boolean) to authenticated, service_role;

-- Borra la fila si nada la referencia; si no, la archiva (igual que eliminar_compartimiento).
create function gemelo.retirar(p_ubicacion_id bigint)
returns void language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
begin
  delete from public.ubicacion where id = p_ubicacion_id;
exception when foreign_key_violation then
  update public.ubicacion
  set activo = false, mueble_id = null, mueble_nivel = null, mueble_ranura = null
  where id = p_ubicacion_id;
end $$;
revoke all on function gemelo.retirar(bigint) from public, anon;
grant execute on function gemelo.retirar(bigint) to authenticated, service_role;

-- Bloquea las ranuras (nada puede entrar mientras tanto) y dice si todas están vacías.
create function gemelo.vacias(p_ids bigint[])
returns boolean language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform 1 from public.ubicacion where id = any (p_ids) for update;
  return not exists (select 1 from gemelo.caja c where c.ubicacion_id = any (p_ids));
end $$;
revoke all on function gemelo.vacias(bigint[]) from public, anon;
grant execute on function gemelo.vacias(bigint[]) to authenticated, service_role;

create function gemelo.crear_ranura(p_mueble_id bigint, p_nivel int, p_ranura int)
returns void language sql
set search_path = pg_catalog, public, pg_temp as $$
  insert into public.ubicacion (
    codigo_zona, estante, nivel, compartimiento, sucursal_id, mueble_id, mueble_nivel, mueble_ranura
  )
  select z.codigo, 'Mueble', m.letra, p_nivel || '-' || p_ranura, z.sucursal_id, m.id, p_nivel, p_ranura
  from public.mueble m join public.almacen_zona z on z.id = m.zona_id
  where m.id = p_mueble_id
$$;
revoke all on function gemelo.crear_ranura(bigint, int, int) from public, anon;
grant execute on function gemelo.crear_ranura(bigint, int, int) to authenticated, service_role;

create function gemelo.bloquear_mueble(p_mueble_id bigint)
returns void language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform 1 from public.mueble where id = p_mueble_id for update;
  if not found then
    raise exception 'Ese mueble ya no existe. Actualiza el plano.' using errcode = 'P0002';
  end if;
end $$;
revoke all on function gemelo.bloquear_mueble(bigint) from public, anon;
grant execute on function gemelo.bloquear_mueble(bigint) to authenticated, service_role;

-- Conteo hecho en una sesión de Conteo que nunca llegó al sistema: la última toma
-- (sesión + número de conteo) es posterior al último Kardex y al último conteo del
-- gemelo de ese par, y difiere del saldo.
create function gemelo.conteo_pendiente(p_producto_id bigint, p_ubicacion_id bigint)
returns jsonb language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  with toma as (
    select sum(c.cantidad * coalesce(c.factor_a_base_snap, pr.factor_unidad_base)) as contado,
           max(c.capturado_en) as fecha,
           (array_agg(c.contador order by c.capturado_en desc))[1] as usuario
    from public.conteo_fisico_inicial c
    join public.presentacion pr on pr.id = c.presentacion_id
    where pr.producto_id = p_producto_id and c.ubicacion_id = p_ubicacion_id and not c.es_no_catalogado
    group by c.sesion_id, c.numero_conteo
    order by max(c.capturado_en) desc, c.numero_conteo desc
    limit 1
  )
  select jsonb_build_object('contado', t.contado, 'fecha', t.fecha, 'usuario', t.usuario)
  from toma t
  where t.contado <> gemelo.saldo(p_producto_id, p_ubicacion_id)
    and not exists (select 1 from public.kardex_transacciones k
      where k.producto_id = p_producto_id and k.ubicacion_id = p_ubicacion_id and k.creado_en >= t.fecha)
    and not exists (select 1 from public.gemelo_conteo g
      where g.producto_id = p_producto_id and g.ubicacion_id = p_ubicacion_id and g.creado_en >= t.fecha)
$$;
revoke all on function gemelo.conteo_pendiente(bigint, bigint) from public, anon;
grant execute on function gemelo.conteo_pendiente(bigint, bigint) to authenticated, service_role;

-- ─── 5. Lectura ─────────────────────────────────────────────────────────────
create function public.gemelo_almacenes()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_pu public.ubicacion;
begin
  perform gemelo.exigir_lectura();
  v_pu := gemelo.por_ubicar();
  return jsonb_build_object(
    'sucursal_id', v_pu.sucursal_id,
    'por_ubicar', jsonb_build_object(
      'ubicacion_id', v_pu.id,
      'cajas', (select count(*) from public.stock_actual where ubicacion_id = v_pu.id and cantidad_base > 0)),
    'almacenes', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', z.id, 'codigo', z.codigo, 'estado', z.estado,
          'solicitado_por', z.borrado_solicitado_por, 'solicitado_en', z.borrado_solicitado_en,
          'muebles', (select count(*) from public.mueble m where m.zona_id = z.id),
          'ranuras', t.ranuras, 'ocupadas', t.ocupadas, 'cajas', t.cajas, 'pendientes', t.pendientes
        ) order by z.orden, z.codigo)
      from public.almacen_zona z
      cross join lateral (
        select count(distinct u.id) as ranuras,
               count(distinct c.ubicacion_id) as ocupadas,
               count(c.producto_id) as cajas,
               count(c.producto_id) filter (where gemelo.conteo_pendiente(c.producto_id, c.ubicacion_id) is not null) as pendientes
        from public.mueble m
        join public.ubicacion u on u.mueble_id = m.id and u.activo
        left join gemelo.caja c on c.ubicacion_id = u.id
        where m.zona_id = z.id
      ) t
      where z.sucursal_id = v_pu.sucursal_id
    ), '[]'::jsonb));
end $$;
revoke all on function public.gemelo_almacenes() from public, anon;
grant execute on function public.gemelo_almacenes() to authenticated, service_role;

create function public.gemelo_zona(p_zona_id bigint)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_zona public.almacen_zona;
begin
  perform gemelo.exigir_lectura();
  select * into v_zona from public.almacen_zona where id = p_zona_id;
  if not found then
    raise exception 'Ese almacén ya no existe.' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'id', v_zona.id, 'codigo', v_zona.codigo, 'estado', v_zona.estado,
    'solicitado_por', v_zona.borrado_solicitado_por, 'solicitado_en', v_zona.borrado_solicitado_en,
    'muebles', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', m.id, 'letra', m.letra, 'nombre', m.nombre,
          'niveles', coalesce((
            select jsonb_agg(jsonb_build_object('nivel', n.mueble_nivel, 'ranuras', n.ranuras) order by n.mueble_nivel)
            from (
              select u.mueble_nivel, jsonb_agg(jsonb_build_object(
                  'ranura', u.mueble_ranura, 'ubicacion_id', u.id,
                  'cajas', coalesce((
                    select jsonb_agg(jsonb_build_object(
                        'producto_id', p.id, 'nombre', p.nombre, 'sku_interno', p.sku_interno,
                        'tipo', p.tipo, 'unidad_base', p.unidad_base, 'tamano_caja', p.tamano_caja,
                        'imagen_miniatura_url', p.imagen_miniatura_url,
                        'cantidad_base', c.cantidad_base, 'asignada', c.asignada,
                        'conteo_pendiente', gemelo.conteo_pendiente(p.id, u.id),
                        'ultimo_conteo', (
                          select jsonb_build_object('fecha', g.creado_en, 'usuario', g.usuario, 'resultado', g.resultado)
                          from public.gemelo_conteo g
                          where g.producto_id = p.id and g.ubicacion_id = u.id
                          order by g.creado_en desc, g.id desc limit 1)
                      ) order by p.nombre, p.id)
                    from gemelo.caja c join public.producto p on p.id = c.producto_id
                    where c.ubicacion_id = u.id), '[]'::jsonb)
                ) order by u.mueble_ranura) as ranuras
              from public.ubicacion u
              where u.mueble_id = m.id and u.activo
              group by u.mueble_nivel
            ) n), '[]'::jsonb)
        ) order by m.orden, char_length(m.letra), m.letra)
      from public.mueble m where m.zona_id = v_zona.id
    ), '[]'::jsonb));
end $$;
revoke all on function public.gemelo_zona(bigint) from public, anon;
grant execute on function public.gemelo_zona(bigint) to authenticated, service_role;

create function public.gemelo_buscar(p_texto text)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_texto text := btrim(coalesce(p_texto, ''));
  v_patron text;
  v_pu public.ubicacion;
begin
  perform gemelo.exigir_lectura();
  if v_texto = '' then return '[]'::jsonb; end if;
  v_patron := '%' || replace(replace(replace(v_texto, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_pu := gemelo.por_ubicar();

  return coalesce((
    select jsonb_agg(to_jsonb(r) order by r.zona_orden nulls last, r.nombre, r.codigo)
    from (
      select p.id as producto_id, p.nombre, p.sku_interno, p.unidad_base, c.ubicacion_id, c.cantidad_base,
             z.id as zona_id, z.codigo as zona, z.orden as zona_orden, m.id as mueble_id,
             m.letra || '-' || u.mueble_nivel || '-' || u.mueble_ranura as codigo
      from public.producto p
      join gemelo.caja c on c.producto_id = p.id
      join public.ubicacion u on u.id = c.ubicacion_id and u.activo
      left join public.mueble m on m.id = u.mueble_id
      left join public.almacen_zona z on z.id = m.zona_id
      where (z.id is not null or (u.id = v_pu.id and c.cantidad_base <> 0))
        and (p.nombre ilike v_patron or p.sku_interno ilike v_patron or exists (
          select 1 from public.identificador i
          join public.presentacion pr on pr.id = i.presentacion_id
          where pr.producto_id = p.id and i.activo and i.valor = v_texto))
      order by z.orden nulls last, p.nombre
      limit 20
    ) r), '[]'::jsonb);
end $$;
revoke all on function public.gemelo_buscar(text) from public, anon;
grant execute on function public.gemelo_buscar(text) to authenticated, service_role;

-- Orígenes con stock para traer cajas. Por ubicar aparece siempre.
create function public.gemelo_origenes()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_pu public.ubicacion;
begin
  perform gemelo.exigir_lectura();
  v_pu := gemelo.por_ubicar();
  return coalesce((
    select jsonb_agg(to_jsonb(r) order by r.es_por_ubicar desc, r.codigo_zona, r.estante, r.nivel, r.compartimiento)
    from (
      select o.id as ubicacion_id, o.id = v_pu.id as es_por_ubicar,
             o.codigo_zona, o.estante, o.nivel, o.compartimiento, count(s.producto_id) as productos
      from gemelo.origen o
      left join public.stock_actual s on s.ubicacion_id = o.id and s.cantidad_base > 0
      group by o.id, o.codigo_zona, o.estante, o.nivel, o.compartimiento
      having count(s.producto_id) > 0 or o.id = v_pu.id
    ) r), '[]'::jsonb);
end $$;
revoke all on function public.gemelo_origenes() from public, anon;
grant execute on function public.gemelo_origenes() to authenticated, service_role;

-- Productos con stock en Por ubicar o, con p_origen, en una ubicación anterior.
create function public.gemelo_por_ubicar(p_texto text default null, p_limit int default 30, p_origen bigint default null)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_texto text := btrim(coalesce(p_texto, ''));
  v_patron text;
  v_origen bigint;
begin
  perform gemelo.exigir_lectura();
  v_patron := '%' || replace(replace(replace(v_texto, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_origen := coalesce(p_origen, (gemelo.por_ubicar()).id);

  return coalesce((
    select jsonb_agg(to_jsonb(r) order by r.nombre)
    from (
      select p.id as producto_id, p.nombre, p.sku_interno, p.unidad_base, p.tipo,
             p.imagen_miniatura_url, s.cantidad_base
      from gemelo.origen o
      join public.stock_actual s on s.ubicacion_id = o.id and s.cantidad_base > 0
      join public.producto p on p.id = s.producto_id
      where o.id = v_origen
        and (v_texto = '' or p.nombre ilike v_patron or p.sku_interno ilike v_patron or exists (
          select 1 from public.identificador i
          join public.presentacion pr on pr.id = i.presentacion_id
          where pr.producto_id = p.id and i.activo and i.valor = v_texto))
      order by p.nombre
      limit least(greatest(coalesce(p_limit, 30), 1), 100)
    ) r), '[]'::jsonb);
end $$;
revoke all on function public.gemelo_por_ubicar(text, int, bigint) from public, anon;
grant execute on function public.gemelo_por_ubicar(text, int, bigint) to authenticated, service_role;

-- Ficha: dónde está un producto en Almacén Central. Incluye las ubicaciones antiguas
-- con saldo (tipo 'otra') para que el total no quede corto mientras conviven.
create function public.gemelo_producto(p_producto_id bigint)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_pu public.ubicacion;
  v_producto jsonb;
begin
  perform gemelo.exigir_lectura();
  v_pu := gemelo.por_ubicar();
  select jsonb_build_object(
      'producto_id', p.id, 'nombre', p.nombre, 'sku_interno', p.sku_interno, 'tipo', p.tipo,
      'unidad_base', p.unidad_base, 'tamano_caja', p.tamano_caja,
      'imagen_url', p.imagen_url, 'imagen_miniatura_url', p.imagen_miniatura_url)
    into v_producto
  from public.producto p where p.id = p_producto_id;
  if v_producto is null then
    raise exception 'Ese producto no existe.' using errcode = 'P0002';
  end if;

  return v_producto || jsonb_build_object(
    'por_ubicar_base', gemelo.saldo(p_producto_id, v_pu.id),
    'lugares', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.orden_tipo, r.zona, r.codigo, r.ubicacion_id)
      from (
        select c.ubicacion_id, c.cantidad_base,
               case when m.id is not null then 'ranura' when u.id = v_pu.id then 'por_ubicar' else 'otra' end as tipo,
               case when m.id is not null then 1 when u.id = v_pu.id then 2 else 3 end as orden_tipo,
               z.id as zona_id, coalesce(z.codigo, u.codigo_zona::text) as zona, m.id as mueble_id,
               m.letra || '-' || u.mueble_nivel || '-' || u.mueble_ranura as codigo,
               u.codigo_zona, u.estante, u.nivel, u.compartimiento,
               case when m.id is not null then gemelo.conteo_pendiente(p_producto_id, u.id) end as conteo_pendiente
        from gemelo.caja c
        join public.ubicacion u on u.id = c.ubicacion_id and u.activo
        left join public.mueble m on m.id = u.mueble_id
        left join public.almacen_zona z on z.id = m.zona_id
        where c.producto_id = p_producto_id and u.sucursal_id = v_pu.sucursal_id and not u.excluye_disponible
          and (m.id is not null or c.cantidad_base <> 0)
      ) r), '[]'::jsonb));
end $$;
revoke all on function public.gemelo_producto(bigint) from public, anon;
grant execute on function public.gemelo_producto(bigint) to authenticated, service_role;

-- ─── 6. Cajas ───────────────────────────────────────────────────────────────
create function public.gemelo_colocar(
  p_producto_id bigint, p_ubicacion_destino bigint, p_cantidad_base numeric, p_origen bigint default null
) returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_pu public.ubicacion;
  v_origen bigint;
  v_destino record;
  v_principal boolean;
begin
  perform gemelo.exigir_operacion();
  if p_cantidad_base is null or not (p_cantidad_base >= 0 and p_cantidad_base < 'Infinity'::numeric) then
    raise exception 'Indica una cantidad válida (0 o más).' using errcode = '22023';
  end if;
  v_pu := gemelo.por_ubicar();
  v_origen := coalesce(p_origen, v_pu.id);
  select * into v_destino from gemelo.ranura(p_ubicacion_destino);

  if p_cantidad_base > 0 then
    if not exists (select 1 from gemelo.origen where id = v_origen) then
      raise exception 'Desde ese origen no se puede traer stock.' using errcode = '22023';
    end if;
    perform gemelo.trasladar(p_producto_id, v_origen, p_ubicacion_destino, p_cantidad_base,
      'GEMELO ' || v_destino.zona || ' · ' || v_destino.codigo);
    -- Una ubicación anterior que queda en cero deja de ser ubicación del producto,
    -- y si era la principal, la ranura hereda esa marca.
    if v_origen <> v_pu.id and gemelo.saldo(p_producto_id, v_origen) = 0 then
      delete from public.producto_ubicacion where producto_id = p_producto_id and ubicacion_id = v_origen
      returning es_principal into v_principal;
    end if;
  end if;
  perform gemelo.asignar(p_producto_id, p_ubicacion_destino, coalesce(v_principal, false));
end $$;
revoke all on function public.gemelo_colocar(bigint, bigint, numeric, bigint) from public, anon;
grant execute on function public.gemelo_colocar(bigint, bigint, numeric, bigint) to authenticated, service_role;

create function public.gemelo_mover(p_producto_id bigint, p_origen bigint, p_destino bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_destino record;
  v_saldo numeric;
  v_principal boolean;
begin
  perform gemelo.exigir_operacion();
  if p_origen = p_destino then
    raise exception 'La caja ya está en esa ranura.' using errcode = '22023';
  end if;
  perform 1 from gemelo.ranura(p_origen);
  select * into v_destino from gemelo.ranura(p_destino);
  perform gemelo.bloquear(p_producto_id, p_origen, p_destino);

  v_saldo := gemelo.saldo(p_producto_id, p_origen);
  select es_principal into v_principal from public.producto_ubicacion
  where producto_id = p_producto_id and ubicacion_id = p_origen;
  if v_principal is null and v_saldo = 0 then
    raise exception 'Esa caja ya no está en la ranura de origen. Actualiza el plano.' using errcode = 'P0002';
  end if;

  perform gemelo.trasladar(p_producto_id, p_origen, p_destino, v_saldo,
    'GEMELO ' || v_destino.zona || ' · ' || v_destino.codigo);
  delete from public.producto_ubicacion where producto_id = p_producto_id and ubicacion_id = p_origen;
  perform gemelo.asignar(p_producto_id, p_destino, coalesce(v_principal, false));
end $$;
revoke all on function public.gemelo_mover(bigint, bigint, bigint) from public, anon;
grant execute on function public.gemelo_mover(bigint, bigint, bigint) to authenticated, service_role;

create function public.gemelo_quitar(p_producto_id bigint, p_ubicacion_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ranura record;
  v_pu public.ubicacion;
begin
  perform gemelo.exigir_operacion();
  select * into v_ranura from gemelo.ranura(p_ubicacion_id);
  v_pu := gemelo.por_ubicar();
  perform gemelo.bloquear(p_producto_id, p_ubicacion_id, v_pu.id);
  perform gemelo.trasladar(p_producto_id, p_ubicacion_id, v_pu.id, gemelo.saldo(p_producto_id, p_ubicacion_id),
    'GEMELO ' || v_ranura.zona || ' · ' || v_ranura.codigo || ' a POR UBICAR');
  delete from public.producto_ubicacion where producto_id = p_producto_id and ubicacion_id = p_ubicacion_id;
end $$;
revoke all on function public.gemelo_quitar(bigint, bigint) from public, anon;
grant execute on function public.gemelo_quitar(bigint, bigint) to authenticated, service_role;

-- p_sistema_visto: saldo que la persona tenía en pantalla. Si cambió mientras contaba,
-- no se registra nada (evita que un «Conteo correcto» viejo termine siendo un ajuste).
create function public.gemelo_conteo_registrar(
  p_producto_id bigint, p_ubicacion_id bigint, p_contado_base numeric, p_sistema_visto numeric default null
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ranura record;
  v_sistema numeric;
  v_kardex bigint;
  v_resultado text := 'CORRECTO';
begin
  perform gemelo.exigir_operacion();
  if p_contado_base is null or not (p_contado_base >= 0 and p_contado_base < 'Infinity'::numeric) then
    raise exception 'Indica una cantidad contada válida (0 o más).' using errcode = '22023';
  end if;
  select * into v_ranura from gemelo.ranura(p_ubicacion_id);
  perform gemelo.bloquear(p_producto_id, p_ubicacion_id);
  if not exists (select 1 from gemelo.caja where producto_id = p_producto_id and ubicacion_id = p_ubicacion_id) then
    raise exception 'Esa caja ya no está en la ranura. Actualiza el plano.' using errcode = 'P0002';
  end if;

  v_sistema := gemelo.saldo(p_producto_id, p_ubicacion_id);
  if p_sistema_visto is not null and p_sistema_visto <> v_sistema then
    raise exception 'El saldo cambió mientras contabas (ahora es %). Revisa y vuelve a confirmar.', v_sistema
      using errcode = '40001';
  end if;

  if p_contado_base <> v_sistema then
    v_resultado := 'AJUSTE';
    v_kardex := public.registrar_ajuste(p_producto_id, p_ubicacion_id, p_contado_base,
      'Ajuste por conteo · Gemelo digital', 'GEMELO ' || v_ranura.zona || ' · ' || v_ranura.codigo);
  end if;

  insert into public.gemelo_conteo (
    producto_id, ubicacion_id, cantidad_sistema_base, cantidad_contada_base, resultado, kardex_id, usuario
  ) values (p_producto_id, p_ubicacion_id, v_sistema, p_contado_base, v_resultado, v_kardex, public.app_usuario(null));

  return jsonb_build_object('resultado', v_resultado, 'sistema', v_sistema, 'contado', p_contado_base, 'kardex_id', v_kardex);
end $$;
revoke all on function public.gemelo_conteo_registrar(bigint, bigint, numeric, numeric) from public, anon;
grant execute on function public.gemelo_conteo_registrar(bigint, bigint, numeric, numeric) to authenticated, service_role;

create function public.producto_tamano_caja(p_producto_id bigint, p_tamano text)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.exigir_operacion();
  if p_tamano is not null and p_tamano not in ('chica', 'mediana', 'grande') then
    raise exception 'Tamaño de caja inválido.' using errcode = '22023';
  end if;
  update public.producto set tamano_caja = p_tamano where id = p_producto_id;
  if not found then
    raise exception 'Ese producto no existe.' using errcode = 'P0002';
  end if;
end $$;
revoke all on function public.producto_tamano_caja(bigint, text) from public, anon;
grant execute on function public.producto_tamano_caja(bigint, text) to authenticated, service_role;

-- ─── 7. Estructura (solo admin) ─────────────────────────────────────────────
create function public.gemelo_mueble_crear(
  p_zona_id bigint, p_nombre text default null, p_niveles int default 5, p_ranuras int default 4
) returns bigint language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_letra text;
  v_id bigint;
begin
  perform gemelo.exigir_estructura();
  if p_niveles is null or p_niveles not between 1 and 10 then
    raise exception 'Máximo 10 filas (niveles 0 a 9)' using errcode = '22023';
  end if;
  if p_ranuras is null or p_ranuras not between 1 and 8 then
    raise exception 'Máximo 8 ranuras por nivel' using errcode = '22023';
  end if;
  perform 1 from public.almacen_zona where id = p_zona_id for update;
  if not found then
    raise exception 'Ese almacén ya no existe.' using errcode = 'P0002';
  end if;

  select l.letra into v_letra
  from (
    select i, case when i <= 26 then chr(64 + i)
                   else chr(64 + (i - 1) / 26) || chr(65 + (i - 1) % 26) end as letra
    from generate_series(1, 702) as i
  ) l
  where not exists (select 1 from public.mueble m where m.zona_id = p_zona_id and m.letra = l.letra)
  order by l.i limit 1;

  insert into public.mueble (zona_id, letra, nombre, orden, creado_por)
  values (p_zona_id, v_letra, nullif(btrim(p_nombre), ''), 0, public.app_usuario(null))
  returning id into v_id;

  perform gemelo.crear_ranura(v_id, n, r)
  from generate_series(0, p_niveles - 1) as n, generate_series(1, p_ranuras) as r;
  return v_id;
end $$;
revoke all on function public.gemelo_mueble_crear(bigint, text, int, int) from public, anon;
grant execute on function public.gemelo_mueble_crear(bigint, text, int, int) to authenticated, service_role;

create function public.gemelo_nivel_agregar(p_mueble_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_nivel int;
  v_ranuras int;
begin
  perform gemelo.exigir_estructura();
  perform gemelo.bloquear_mueble(p_mueble_id);
  select max(mueble_nivel) into v_nivel from public.ubicacion where mueble_id = p_mueble_id and activo;
  if v_nivel >= 9 then
    raise exception 'Máximo 10 filas (niveles 0 a 9)' using errcode = '22023';
  end if;
  select count(*) into v_ranuras from public.ubicacion
  where mueble_id = p_mueble_id and activo and mueble_nivel = v_nivel;
  perform gemelo.crear_ranura(p_mueble_id, coalesce(v_nivel + 1, 0), r)
  from generate_series(1, greatest(v_ranuras, 1)) as r;
end $$;
revoke all on function public.gemelo_nivel_agregar(bigint) from public, anon;
grant execute on function public.gemelo_nivel_agregar(bigint) to authenticated, service_role;

create function public.gemelo_nivel_quitar(p_mueble_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_nivel int;
  v_ids bigint[];
begin
  perform gemelo.exigir_estructura();
  perform gemelo.bloquear_mueble(p_mueble_id);
  select max(mueble_nivel) into v_nivel from public.ubicacion where mueble_id = p_mueble_id and activo;
  if (select count(distinct mueble_nivel) from public.ubicacion where mueble_id = p_mueble_id and activo) <= 1 then
    raise exception 'El mueble debe tener al menos un nivel' using errcode = '22023';
  end if;
  select array_agg(id) into v_ids from public.ubicacion
  where mueble_id = p_mueble_id and activo and mueble_nivel = v_nivel;
  if not gemelo.vacias(v_ids) then
    raise exception 'El nivel superior tiene cajas' using errcode = '22023';
  end if;
  perform gemelo.retirar(id) from unnest(v_ids) as id;
end $$;
revoke all on function public.gemelo_nivel_quitar(bigint) from public, anon;
grant execute on function public.gemelo_nivel_quitar(bigint) to authenticated, service_role;

create function public.gemelo_ranura_agregar(p_mueble_id bigint, p_nivel int)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_ultima int;
begin
  perform gemelo.exigir_estructura();
  perform gemelo.bloquear_mueble(p_mueble_id);
  select max(mueble_ranura) into v_ultima from public.ubicacion
  where mueble_id = p_mueble_id and activo and mueble_nivel = p_nivel;
  if v_ultima is null then
    raise exception 'Ese nivel ya no existe. Actualiza el plano.' using errcode = 'P0002';
  end if;
  if v_ultima >= 8 then
    raise exception 'Máximo 8 ranuras por nivel' using errcode = '22023';
  end if;
  perform gemelo.crear_ranura(p_mueble_id, p_nivel, v_ultima + 1);
end $$;
revoke all on function public.gemelo_ranura_agregar(bigint, int) from public, anon;
grant execute on function public.gemelo_ranura_agregar(bigint, int) to authenticated, service_role;

create function public.gemelo_ranura_quitar(p_mueble_id bigint, p_nivel int)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id bigint;
  v_ranura int;
begin
  perform gemelo.exigir_estructura();
  perform gemelo.bloquear_mueble(p_mueble_id);
  select id, mueble_ranura into v_id, v_ranura from public.ubicacion
  where mueble_id = p_mueble_id and activo and mueble_nivel = p_nivel
  order by mueble_ranura desc limit 1;
  if v_id is null then
    raise exception 'Ese nivel ya no existe. Actualiza el plano.' using errcode = 'P0002';
  end if;
  if v_ranura <= 1 then
    raise exception 'Cada nivel debe tener al menos una ranura' using errcode = '22023';
  end if;
  if not gemelo.vacias(array[v_id]) then
    raise exception 'La última ranura de ese nivel tiene cajas' using errcode = '22023';
  end if;
  perform gemelo.retirar(v_id);
end $$;
revoke all on function public.gemelo_ranura_quitar(bigint, int) from public, anon;
grant execute on function public.gemelo_ranura_quitar(bigint, int) to authenticated, service_role;

create function public.gemelo_mueble_eliminar(p_mueble_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_ids bigint[];
begin
  perform gemelo.exigir_estructura();
  perform gemelo.bloquear_mueble(p_mueble_id);
  select coalesce(array_agg(id), '{}') into v_ids from public.ubicacion where mueble_id = p_mueble_id;
  if not gemelo.vacias(v_ids) then
    raise exception 'Vacía el mueble antes de eliminarlo' using errcode = '22023';
  end if;
  perform gemelo.retirar(id) from unnest(v_ids) as id;
  delete from public.mueble where id = p_mueble_id;
end $$;
revoke all on function public.gemelo_mueble_eliminar(bigint) from public, anon;
grant execute on function public.gemelo_mueble_eliminar(bigint) to authenticated, service_role;

create function public.gemelo_zona_crear(p_nombre text)
returns bigint language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_codigo text := upper(btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g')));
  v_sucursal bigint;
  v_id bigint;
begin
  perform gemelo.exigir_estructura();
  if v_codigo = '' or char_length(v_codigo) > 40 then
    raise exception 'Escribe un nombre de hasta 40 caracteres.' using errcode = '22023';
  end if;
  v_sucursal := (gemelo.por_ubicar()).sucursal_id;
  if v_codigo = 'POR UBICAR' or exists (
    select 1 from public.almacen_zona where sucursal_id = v_sucursal and codigo = v_codigo) then
    raise exception 'Ya existe un almacén %', v_codigo using errcode = '23505';
  end if;
  insert into public.almacen_zona (sucursal_id, codigo, nombre, orden, creado_por)
  select v_sucursal, v_codigo, v_codigo, coalesce(max(orden), 0) + 1, public.app_usuario(null)
  from public.almacen_zona where sucursal_id = v_sucursal
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.gemelo_zona_crear(text) from public, anon;
grant execute on function public.gemelo_zona_crear(text) to authenticated, service_role;

create function public.gemelo_zona_solicitar_borrado(p_zona_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.exigir_estructura();
  -- Todas las zonas bloqueadas: dos solicitudes a la vez no pueden dejar cero.
  perform 1 from public.almacen_zona order by id for update;
  if not exists (select 1 from public.almacen_zona where id <> p_zona_id and estado = 'activo') then
    raise exception 'Debe quedar al menos un almacén' using errcode = '22023';
  end if;
  update public.almacen_zona
  set estado = 'borrado_pendiente', borrado_solicitado_por = public.app_usuario(null), borrado_solicitado_en = now()
  where id = p_zona_id and estado = 'activo';
end $$;
revoke all on function public.gemelo_zona_solicitar_borrado(bigint) from public, anon;
grant execute on function public.gemelo_zona_solicitar_borrado(bigint) to authenticated, service_role;

create function public.gemelo_zona_cancelar_borrado(p_zona_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.exigir_estructura();
  update public.almacen_zona
  set estado = 'activo', borrado_solicitado_por = null, borrado_solicitado_en = null
  where id = p_zona_id;
end $$;
revoke all on function public.gemelo_zona_cancelar_borrado(bigint) from public, anon;
grant execute on function public.gemelo_zona_cancelar_borrado(bigint) to authenticated, service_role;

create function public.gemelo_zona_resolver_borrado(p_zona_id bigint, p_aprobar boolean)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_zona public.almacen_zona;
  v_pu public.ubicacion;
  v_ids bigint[];
  v_fila record;
begin
  perform gemelo.exigir(array['gerente'], 'Solo el gerente aprueba el borrado de un almacén');
  perform 1 from public.almacen_zona order by id for update;
  select * into v_zona from public.almacen_zona where id = p_zona_id;
  if not found or v_zona.estado <> 'borrado_pendiente' then
    raise exception 'Ese almacén no tiene un borrado pendiente.' using errcode = 'P0002';
  end if;

  if not coalesce(p_aprobar, false) then
    update public.almacen_zona
    set estado = 'activo', borrado_solicitado_por = null, borrado_solicitado_en = null
    where id = p_zona_id;
    return;
  end if;

  if not exists (select 1 from public.almacen_zona where id <> p_zona_id) then
    raise exception 'Debe quedar al menos un almacén' using errcode = '22023';
  end if;
  v_pu := gemelo.por_ubicar();
  select coalesce(array_agg(u.id), '{}') into v_ids
  from public.ubicacion u join public.mueble m on m.id = u.mueble_id
  where m.zona_id = p_zona_id;
  perform 1 from public.ubicacion where id = any (v_ids) for update;

  for v_fila in
    select producto_id, ubicacion_id, cantidad_base from public.stock_actual
    where ubicacion_id = any (v_ids) and cantidad_base <> 0
    order by producto_id, ubicacion_id
  loop
    perform gemelo.trasladar(v_fila.producto_id, v_fila.ubicacion_id, v_pu.id, v_fila.cantidad_base,
      'GEMELO borrado de ' || v_zona.codigo || ' a POR UBICAR');
  end loop;

  delete from public.producto_ubicacion where ubicacion_id = any (v_ids);
  perform gemelo.retirar(id) from unnest(v_ids) as id;
  delete from public.mueble where zona_id = p_zona_id;
  delete from public.almacen_zona where id = p_zona_id;
end $$;
revoke all on function public.gemelo_zona_resolver_borrado(bigint, boolean) from public, anon;
grant execute on function public.gemelo_zona_resolver_borrado(bigint, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';

-- ─── ENSAYO de comportamiento (laboratorio, con la migración ya aplicada) ────
-- Copiar sin el comentario. Es solo DML y termina SIEMPRE en RAISE EXCEPTION:
-- el mensaje muestra los valores y la transacción entera se descarta.
/*
do $ensayo$
declare
  v_admin uuid; v_gerente uuid; v_zona bigint; v_mueble bigint; v_ranura bigint;
  v_producto bigint; v_pu bigint; v_k0 bigint; v_k1 bigint; v_k2 bigint;
  v_antes numeric; v_despues numeric; v_error1 text; v_error2 text;
begin
  select id into v_admin from perfil where rol = 'admin' and activo and sucursal_id is null limit 1;
  select id into v_gerente from perfil where rol = 'gerente' and activo limit 1;
  select id into v_pu from ubicacion where es_recepcion and codigo_zona = 'POR UBICAR';
  select producto_id into v_producto from stock_actual where ubicacion_id = v_pu and cantidad_base >= 5 limit 1;
  select sum(s.cantidad_base) into v_antes from stock_actual s join ubicacion u on u.id = s.ubicacion_id
    where u.sucursal_id = (select sucursal_id from ubicacion where id = v_pu);

  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  v_zona := gemelo_zona_crear('ENSAYO GEMELO');
  v_mueble := gemelo_mueble_crear(v_zona, null, 2, 2);
  select id into v_ranura from ubicacion where mueble_id = v_mueble and mueble_nivel = 1 and mueble_ranura = 2;
  perform gemelo_colocar(v_producto, v_ranura, 5);

  select count(*) into v_k0 from kardex_transacciones where ubicacion_id = v_ranura;
  perform gemelo_conteo_registrar(v_producto, v_ranura, 5);           -- igual: sin Kardex
  select count(*) into v_k1 from kardex_transacciones where ubicacion_id = v_ranura;
  perform gemelo_conteo_registrar(v_producto, v_ranura, 7);           -- distinto: un AJUSTE
  select count(*) into v_k2 from kardex_transacciones where ubicacion_id = v_ranura and tipo_movimiento = 'AJUSTE';

  begin perform gemelo_nivel_quitar(v_mueble); exception when others then v_error1 := sqlerrm; end;
  begin perform gemelo_ranura_quitar(v_mueble, 1); exception when others then v_error2 := sqlerrm; end;

  perform gemelo_zona_solicitar_borrado(v_zona);
  perform set_config('request.jwt.claims', json_build_object('sub', v_gerente)::text, true);
  perform set_config('request.jwt.claim.sub', v_gerente::text, true);
  perform gemelo_zona_resolver_borrado(v_zona, true);
  select sum(s.cantidad_base) into v_despues from stock_actual s join ubicacion u on u.id = s.ubicacion_id
    where u.sucursal_id = (select sucursal_id from ubicacion where id = v_pu);

  raise exception 'ENSAYO: kardex % -> % (esperado igual); ajustes % (esperado 1); nivel «%»; ranura «%»; stock Central % -> % (esperado antes + 2 del ajuste)',
    v_k0, v_k1, v_k2, v_error1, v_error2, v_antes, v_despues;
end $ensayo$;
*/
