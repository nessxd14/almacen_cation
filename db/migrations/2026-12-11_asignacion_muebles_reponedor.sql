-- Asignación de sectores y muebles de Tienda a reponedores por turno.
-- NO APLICADA. Requiere 2026-12-09_gemelo_tienda.sql,
-- 2026-12-10_en_tienda_reportes.sql y 2026-12-10_tareas_reposicion_tienda.sql.
-- PASO 0 (solo lectura): confirmar catálogo, turno, dependencias y versión de RPC.
-- select to_regclass('public.mueble'), to_regclass('public.exhibicion_producto'),
--   to_regclass('public.tarea_reposicion_tienda'), to_regclass('public.tarea_reposicion_config');
-- select id,nombre,rol,activo from public.perfil where rol in ('admin','gerente','almacenero','reponedor') order by rol,nombre;
-- select m.id,m.nombre,m.letra from public.mueble m join public.almacen_zona z on z.id=m.zona_id
--   where z.sucursal_id=gemelo.tienda_sucursal() order by m.letra;
-- select pg_get_functiondef('public.tienda_tareas_listar()'::regprocedure);
-- select pg_get_functiondef('public.tienda_tarea_tomar(bigint)'::regprocedure);
-- select pg_get_functiondef('public.tienda_tareas_materializar()'::regprocedure);
-- Si las funciones difieren del cuerpo de la migración aplicada del 10-12, revisar manualmente.
alter table public.tarea_reposicion_config
add column
if not exists minutos_pool integer not null default 15 check (minutos_pool between 1 and 240), add column
if not exists frecuencia_conteo_dias integer not null default 7 check (frecuencia_conteo_dias between 1 and
365);
create table public.tienda_sector (
id bigint generated always as identity primary key, nombre text not null check (char_length(btrim(nombre))
between 1 and 80), creado_por uuid not null references auth.users(id), creado_en timestamptz not null
default now(), actualizado_por uuid not null references auth.users(id), actualizado_en timestamptz not null
default now(), unique (nombre)
);
create table public.tienda_sector_mueble (
mueble_id bigint primary key references public.mueble(id) on delete cascade, sector_id bigint not null
references public.tienda_sector(id) on delete cascade
);
create table public.tienda_asignacion (
id bigint generated always as identity primary key, reponedor_id uuid not null references public.perfil(id),
fecha date not null, turno text not null check (turno in ('MANANA', 'TARDE')), sector_id bigint references
public.tienda_sector(id), mueble_id bigint references public.mueble(id), creado_por uuid not null references
auth.users(id), creado_en timestamptz not null default now(), check (num_nonnulls(sector_id, mueble_id)=1),
unique (reponedor_id, fecha, turno, sector_id, mueble_id)
);
create index ix_tienda_asignacion_turno on public.tienda_asignacion(fecha, turno, reponedor_id);
create index ix_tienda_asignacion_sector on public.tienda_asignacion(sector_id, fecha, turno)
where sector_id is not null;
create index ix_tienda_asignacion_mueble on public.tienda_asignacion(mueble_id, fecha, turno)
where mueble_id is not null;
create table public.tienda_asignacion_plantilla (
id bigint generated always as identity primary key, dia_semana smallint not null check (dia_semana between 0
and 6), turno text not null check (turno in ('MANANA', 'TARDE')), reponedor_id uuid not null references
public.perfil(id), sector_id bigint references public.tienda_sector(id), mueble_id bigint references
public.mueble(id), creado_por uuid not null references auth.users(id), creado_en timestamptz not null
default now(), check (num_nonnulls(sector_id, mueble_id)=1), unique (dia_semana, turno, reponedor_id,
sector_id, mueble_id)
);
create table public.tienda_asignacion_auditoria (
id bigint generated always as identity primary key, actor_id uuid not null references auth.users(id), accion
text not null, detalle jsonb not null, creado_en timestamptz not null default now()
);
create table public.tienda_conteo_ciclico (
id bigint generated always as identity primary key, mueble_id bigint not null references public.mueble(id),
ciclo_fecha date not null, turno text not null check (turno in ('MANANA', 'TARDE')), estado text not null
default 'PENDIENTE' check (estado in ('PENDIENTE', 'TOMADO', 'COMPLETADO', 'VENCIDO')), tomado_por uuid
references auth.users(id), tomado_en timestamptz, completado_en timestamptz, productos jsonb not null
default '[]'::jsonb, creado_en timestamptz not null default now(), unique (mueble_id, ciclo_fecha, turno)
);
create index ix_tienda_conteo_ciclico_fecha on public.tienda_conteo_ciclico(ciclo_fecha, estado, mueble_id);
do $$
declare
  t text;
begin
  foreach t in array array['tienda_sector', 'tienda_sector_mueble', 'tienda_asignacion',
  'tienda_asignacion_plantilla', 'tienda_asignacion_auditoria', 'tienda_conteo_ciclico'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public,anon,authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

create policy tienda_asignacion_lectura on public.tienda_asignacion for
select to authenticated
using (reponedor_id=auth.uid() or public.app_rol_actual()=any(array['admin', 'gerente', 'almacenero']));
create policy tienda_asignacion_plantilla_lectura on public.tienda_asignacion_plantilla for
select to authenticated
using (public.app_rol_actual()=any(array['admin', 'gerente', 'almacenero']));
create policy tienda_sector_lectura on public.tienda_sector for
select to authenticated
using (public.app_rol_actual()=any(array['admin', 'gerente', 'almacenero', 'reponedor']));
create policy tienda_sector_mueble_lectura on public.tienda_sector_mueble for
select to authenticated
using (public.app_rol_actual()=any(array['admin', 'gerente', 'almacenero', 'reponedor']));
create policy tienda_conteo_ciclico_lectura on public.tienda_conteo_ciclico for
select to authenticated
using (tomado_por=auth.uid() or public.app_rol_actual()=any(array['admin', 'gerente', 'almacenero']));
create policy tienda_asignacion_auditoria_lectura on public.tienda_asignacion_auditoria for
select to authenticated
using (public.app_rol_actual()=any(array['admin', 'gerente', 'almacenero']));
create function public.tienda_asignacion_exigir_supervisor()
returns void language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
begin
  perform gemelo.tienda_exigir(array['admin', 'gerente', 'almacenero'],
    'Solo supervisión puede administrar asignaciones.', true);
end $$;

create function public.tienda_sector_guardar(p_id bigint, p_nombre text, p_muebles bigint[])
returns bigint language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  sid bigint;
  mid bigint;
begin
  perform public.tienda_asignacion_exigir_supervisor();
  if nullif(btrim(p_nombre), '') is null or char_length(btrim(p_nombre))>80 then
    raise exception 'Indica un nombre de sector (máximo 80).';
  end if;
  if p_id is null then
    insert into public.tienda_sector(nombre, creado_por, actualizado_por)
    values(btrim(p_nombre), auth.uid(), auth.uid()) returning id into sid;
  else
    update public.tienda_sector set nombre=btrim(p_nombre), actualizado_por=auth.uid(), actualizado_en=now()
    where id=p_id returning id into sid;
    if sid is null then
      raise exception 'Sector no encontrado.';
    end if;
  end if;
  if exists(
    select 1
    from unnest(coalesce(p_muebles, '{}')) x
    where not exists(
      select 1
      from public.mueble m
      join public.almacen_zona z on z.id=m.zona_id
      where m.id=x and z.sucursal_id=gemelo.tienda_sucursal())) then
    raise exception 'Todos los muebles deben pertenecer a Tienda.';
  end if;
  delete from public.tienda_sector_mueble
  where sector_id=sid;
  foreach mid in array coalesce(p_muebles, '{}') loop
    if exists(
      select 1
      from public.tienda_sector_mueble
      where mueble_id=mid and sector_id<>sid) then
      raise exception 'Un mueble solo puede pertenecer a un sector.';
    end if;
    insert into public.tienda_sector_mueble(mueble_id, sector_id)
    values(mid, sid);
  end loop;
  insert into public.tienda_asignacion_auditoria(actor_id, accion, detalle)
  values(auth.uid(), 'SECTOR_GUARDADO', jsonb_build_object('sector_id', sid, 'nombre', p_nombre,
      'muebles', coalesce(p_muebles, '{}')));
  return sid;
end $$;

create function public.tienda_asignacion_guardar(p_reponedor uuid, p_fecha date, p_turno text, p_sector
bigint, p_mueble bigint)
returns bigint language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  aid bigint;
begin
  perform public.tienda_asignacion_exigir_supervisor();
  if p_turno not in ('MANANA', 'TARDE') or num_nonnulls(p_sector, p_mueble)<>1 then
    raise exception 'Elige turno y un sector o mueble.';
  end if;
  if not exists(
    select 1
    from public.perfil
    where id=p_reponedor and activo and rol='reponedor') then
    raise exception 'El usuario debe ser reponedor activo.';
  end if;
  if p_mueble is not null and not exists(
    select 1
    from public.mueble m
    join public.almacen_zona z on z.id=m.zona_id
    where m.id=p_mueble and z.sucursal_id=gemelo.tienda_sucursal()) then
    raise exception 'Mueble fuera de Tienda.';
  end if;
  if p_sector is not null and not exists(
    select 1
    from public.tienda_sector
    where id=p_sector) then
    raise exception 'Sector no encontrado.';
  end if;
  insert into public.tienda_asignacion(reponedor_id, fecha, turno, sector_id, mueble_id, creado_por)
  values(p_reponedor, p_fecha, p_turno, p_sector, p_mueble, auth.uid())
  on conflict do nothing returning id into aid;
  if aid is null then
    select id into aid
    from public.tienda_asignacion
    where reponedor_id=p_reponedor and fecha=p_fecha and turno=p_turno and sector_id is not distinct
    from p_sector and mueble_id is not distinct
    from p_mueble;
  end if;
  insert into public.tienda_asignacion_auditoria(actor_id, accion, detalle)
  values(auth.uid(), 'ASIGNACION_GUARDADA', jsonb_build_object('id', aid, 'reponedor_id',
      p_reponedor, 'fecha', p_fecha, 'turno', p_turno, 'sector_id', p_sector, 'mueble_id', p_mueble));
  return aid;
end $$;

create function public.tienda_asignacion_quitar(p_id bigint)
returns void language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  a public.tienda_asignacion%rowtype;
begin
  perform public.tienda_asignacion_exigir_supervisor();
  delete from public.tienda_asignacion
  where id=p_id returning * into a;
  if not found then
    raise exception 'Asignación no encontrada.';
  end if;
  insert into public.tienda_asignacion_auditoria(actor_id, accion, detalle)
  values(auth.uid(), 'ASIGNACION_QUITADA', to_jsonb(a));
end $$;

create function public.tienda_asignacion_catalogo(p_fecha date default (now() at time zone
'America/La_Paz')::date, p_turno text default null)
returns jsonb language plpgsql security definer stable
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  tc text:=coalesce(p_turno, public.tienda_turno_actual());
  j jsonb;
begin
  perform public.tienda_asignacion_exigir_supervisor();
  select jsonb_build_object('reponedores', (
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre)
        order by nombre), '[]')
      from public.perfil
      where activo and rol='reponedor'), 'sectores', (
      select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.nombre, 'muebles', (
        select coalesce(jsonb_agg(sm.mueble_id), '[]')
        from public.tienda_sector_mueble sm
        where sm.sector_id=s.id))
        order by s.nombre), '[]')
      from public.tienda_sector s), 'asignaciones', (
      select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'reponedor_id', a.reponedor_id, 'nombre', p.nombre,
        'sector_id', a.sector_id, 'mueble_id', a.mueble_id)
        order by p.nombre), '[]')
      from public.tienda_asignacion a
      join public.perfil p on p.id=a.reponedor_id
      where a.fecha=p_fecha and a.turno=tc), 'muebles', (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'nombre', coalesce(m.nombre, 'Mueble '||m.letra),
        'sector_id', sm.sector_id, 'asignados', exists(
        select 1
        from public.tienda_asignacion a
        where a.fecha=p_fecha and a.turno=tc and (a.mueble_id=m.id or a.sector_id=sm.sector_id)))
        order by m.letra), '[]')
      from public.mueble m
      join public.almacen_zona z on z.id=m.zona_id
      left join public.tienda_sector_mueble sm on sm.mueble_id=m.id
      where z.sucursal_id=gemelo.tienda_sucursal())) into j;
  return j;
end $$;

create function public.tienda_asignacion_plantilla_guardar(p_dia smallint, p_turno text, p_reponedor uuid,
p_sector bigint, p_mueble bigint)
returns void language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
begin
  perform public.tienda_asignacion_exigir_supervisor();
  if p_dia not between 0 and 6 or p_turno not in ('MANANA', 'TARDE') or num_nonnulls(p_sector, p_mueble)<>1
  then
    raise exception 'Plantilla inválida.';
  end if;
  insert into public.tienda_asignacion_plantilla(dia_semana, turno, reponedor_id, sector_id, mueble_id,
    creado_por)
  values(p_dia, p_turno, p_reponedor, p_sector, p_mueble, auth.uid())
  on conflict do nothing;
  insert into public.tienda_asignacion_auditoria(actor_id, accion, detalle)
  values(auth.uid(), 'PLANTILLA_GUARDADA', jsonb_build_object('dia_semana', p_dia, 'turno', p_turno,
      'reponedor_id', p_reponedor, 'sector_id', p_sector, 'mueble_id', p_mueble));
end $$;

create function public.tienda_asignacion_plantilla_aplicar(p_fecha date, p_turno text)
returns integer language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  n integer;
begin
  perform public.tienda_asignacion_exigir_supervisor();
  if p_turno not in ('MANANA', 'TARDE') then
    raise exception 'Turno inválido.';
  end if;
  insert into public.tienda_asignacion(reponedor_id, fecha, turno, sector_id, mueble_id, creado_por)
  select reponedor_id, p_fecha, turno, sector_id, mueble_id, auth.uid()
  from public.tienda_asignacion_plantilla
  where dia_semana=extract(dow
    from p_fecha) and turno=p_turno
  on conflict do nothing;
  get diagnostics n=row_count;
  insert into public.tienda_asignacion_auditoria(actor_id, accion, detalle)
  values(auth.uid(), 'PLANTILLA_APLICADA', jsonb_build_object('fecha', p_fecha, 'turno', p_turno,
      'copiadas', n));
  return n;
end $$;

create function public.tienda_turno_actual()
returns text language sql stable
set search_path=pg_catalog as $$
  select case when localtime>=time '07:30' and localtime<time '12:30' then
    'MANANA' when localtime>=time '14:30' and localtime<time '21:30' then
      'TARDE' else
      null end $$;

create function public.tienda_muebles_asignados(p_fecha date default (now() at time zone
'America/La_Paz')::date, p_turno text default null)
returns jsonb language plpgsql security definer stable
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  who uuid:=auth.uid();
  role text:=public.app_rol_actual();
  tc text:=coalesce(p_turno, public.tienda_turno_actual());
  outj jsonb;
begin
  if role not in ('admin', 'gerente', 'almacenero', 'reponedor') then
    raise exception 'Sin permiso.' using errcode='42501';
  end if;
  if role='reponedor' and (p_fecha<>(now() at time zone 'America/La_Paz')::date or (p_turno is not null and
      tc<>public.tienda_turno_actual())) then
    raise exception 'Solo puedes consultar tus asignaciones vigentes.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('mueble_id', m.id, 'nombre', coalesce(m.nombre,
        'Mueble '||m.letra), 'letra', m.letra, 'sector', s.nombre, 'asignados', a.asignados)
      order by m.letra), '[]') into outj
  from public.mueble m
  join public.almacen_zona z on z.id=m.zona_id
  left join public.tienda_sector_mueble sm on sm.mueble_id=m.id
  left join public.tienda_sector s on s.id=sm.sector_id
  left join lateral (
    select string_agg(distinct p.nombre, ', '
      order by p.nombre) asignados
    from public.tienda_asignacion x
    join public.perfil p on p.id=x.reponedor_id
    where x.fecha=p_fecha and x.turno=tc and (x.mueble_id=m.id or x.sector_id=sm.sector_id)) a on true
  where z.sucursal_id=gemelo.tienda_sucursal() and (role<>'reponedor' or exists(
      select 1
      from public.tienda_asignacion x
      where x.reponedor_id=who and x.fecha=p_fecha and x.turno=tc and (x.mueble_id=m.id or
        x.sector_id=sm.sector_id)));
  return jsonb_build_object('fecha', p_fecha, 'turno', tc, 'muebles', outj, 'fuera_turno', tc is null);
end $$;
-- Ruteo de tarea: primero union de responsables sector+mueble; escalamiento tras
-- minutos_pool. Si no hay asignados activos en el turno, pool inmediato.
create function public.tienda_tarea_asignada(p_producto bigint, p_usuario uuid, p_creada timestamptz)
returns boolean language sql stable security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
  select exists(
    select 1
    from public.tienda_asignacion a
    join public.tarea_reposicion_config c on c.id=true
    where a.fecha=(now() at time zone 'America/La_Paz')::date and a.turno=public.tienda_turno_actual()
    and public.tienda_turno_actual() is not null and a.reponedor_id=p_usuario and
    p_creada>now()-make_interval(mins=>c.minutos_pool)
    and exists(
      select 1
      from public.exhibicion_producto ep
      join public.exhibicion_ranura r on r.id=ep.ranura_id
      left join public.tienda_sector_mueble sm on sm.mueble_id=r.mueble_id
      where ep.producto_id=p_producto and (a.mueble_id=r.mueble_id or a.sector_id=sm.sector_id)))
$$;

create function public.tienda_mi_mueble()
returns jsonb language plpgsql security definer stable
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  who uuid:=auth.uid();
  j jsonb;
  v_default integer;
begin
  perform gemelo.tienda_exigir(array['reponedor'], 'Solo reponedores pueden ver Mi mueble.', true);
  select umbral_base_default into v_default
  from public.tarea_reposicion_config
  where id=true;
  select coalesce(jsonb_agg(jsonb_build_object('mueble_id', m.id, 'nombre', coalesce(m.nombre,
        'Mueble '||m.letra), 'productos', coalesce(pr.productos, '[]'::jsonb))
      order by m.letra), '[]'::jsonb) into j
  from public.mueble m
  join public.almacen_zona z on z.id=m.zona_id
  join lateral (
    select jsonb_agg(jsonb_build_object('producto_id', p.id, 'nombre', p.nombre, 'sku', p.sku_interno,
        'stock_piso', gemelo.saldo(p.id, (gemelo.tienda_piso()).id), 'umbral', calc.umbral, 'estado', case when
        gemelo.saldo(p.id, (gemelo.tienda_piso()).id)=0 then
          'Agotado' when gemelo.saldo(p.id, (gemelo.tienda_piso()).id)<calc.umbral then
            'Bajo' else
            'OK' end, 'tarea_id', t.id, 'tarea_estado', t.estado)
          order by p.nombre) productos
        from public.exhibicion_ranura r
        join public.exhibicion_producto ep on ep.ranura_id=r.id
        join public.producto p on p.id=ep.producto_id
        left join public.producto_sucursal ps on ps.producto_id=p.id and ps.sucursal_id=gemelo.tienda_sucursal()
        left join lateral(
          select pr.factor_unidad_base
          from public.presentacion pr
          where pr.producto_id=p.id and pr.activo
          order by pr.factor_unidad_base desc, pr.id limit 1) pres on true
        cross join lateral(
          select case when ps.stock_min>0 then
            ps.stock_min else
            greatest(v_default, coalesce(pres.factor_unidad_base, 1)) end umbral) calc
          left join lateral(
            select t.id, t.estado
            from public.tarea_reposicion_tienda t
            where t.producto_id=p.id and t.estado in('DISPONIBLE', 'TOMADA', 'CONFIRMADO', 'PEDIDA', 'DIFERENCIA')
            order by t.id desc limit 1) t on true
          where r.mueble_id=m.id) pr on true
        where z.sucursal_id=gemelo.tienda_sucursal() and exists(
          select 1
          from public.tienda_asignacion a
          left join public.tienda_sector_mueble sm on sm.sector_id=a.sector_id
          where a.reponedor_id=who and a.fecha=(now() at time zone 'America/La_Paz')::date and
          a.turno=public.tienda_turno_actual() and (a.mueble_id=m.id or sm.mueble_id=m.id));
        return jsonb_build_object('turno', public.tienda_turno_actual(), 'muebles', j);
end $$;

create function public.tienda_reportar_no_hay(p_producto bigint)
returns bigint language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  tid bigint;
  v_piso bigint:=(gemelo.tienda_piso()).id;
begin
  perform gemelo.tienda_exigir(array['reponedor'], 'Solo reponedores pueden reportar faltantes.', true);
  if not exists(
    select 1
    from public.exhibicion_producto ep
    join public.exhibicion_ranura r on r.id=ep.ranura_id
    join public.mueble m on m.id=r.mueble_id
    join public.almacen_zona z on z.id=m.zona_id
    where ep.producto_id=p_producto and z.sucursal_id=gemelo.tienda_sucursal() and exists(
      select 1
      from public.tienda_asignacion a
      left join public.tienda_sector_mueble sm on sm.sector_id=a.sector_id
      where a.reponedor_id=auth.uid() and a.fecha=(now() at time zone 'America/La_Paz')::date and
      a.turno=public.tienda_turno_actual() and (a.mueble_id=m.id or sm.mueble_id=m.id))) then
    raise exception 'El producto no pertenece a tus muebles de este turno.' using errcode='42501';
  end if;
  select id into tid
  from public.tarea_reposicion_tienda
  where producto_id=p_producto and estado in('DISPONIBLE', 'TOMADA', 'CONFIRMADO', 'PEDIDA', 'DIFERENCIA')
  limit 1;
  if tid is null then
    insert into public.tarea_reposicion_tienda(producto_id, umbral, umbral_origen, stock_sistema, estado)
    values(p_producto, greatest(1, (
          select umbral_base_default
          from public.tarea_reposicion_config
          where id=true)), 'reporte reponedor', gemelo.saldo(p_producto, v_piso), 'DISPONIBLE') returning id into
    tid;
  end if;
  return tid;
end $$;
-- Guardas de drift antes de versionar los RPCs aplicados. Renombra el lector
-- solo tras comprobar marcadores del contrato vigente.
do $$
declare
  f text;
begin
  f:=pg_get_functiondef('public.tienda_tareas_listar()'::regprocedure);
  if strpos(f, 'public.tienda_tareas_materializar()')=0 or strpos(f, 'reposiciones_abiertas')=0 then
    raise exception 'Definición de tienda_tareas_listar cambió; revisar manualmente.';
  end if;
  alter function public.tienda_tareas_listar() rename to tienda_tareas_listar_base_20261210;
  revoke all on function public.tienda_tareas_listar_base_20261210()
  from public, anon, authenticated;
  f:=pg_get_functiondef('public.tienda_tarea_tomar(bigint)'::regprocedure);
  if strpos(f, 'public.tienda_tareas_materializar()')=0 or strpos(f, 'estado=''TOMADA''')=0 then
    raise exception 'Definición de tienda_tarea_tomar cambió; revisar manualmente.';
  end if;
end $$;
-- La lectura de tareas se canaliza por tienda_tareas_listar para que el pool
-- no eluda el filtro de asignación con una consulta directa a la tabla.
revoke
select on public.tarea_reposicion_tienda
from authenticated;
create function public.tienda_tareas_listar()
returns jsonb language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  j jsonb;
  role text:=public.app_rol_actual();
  who uuid:=auth.uid();
  filtered jsonb;
begin
  j:=public.tienda_tareas_listar_base_20261210();
  if role='reponedor' then
    select coalesce(jsonb_agg(x.value), '[]') into filtered
    from jsonb_array_elements(j->'tareas') x(value)
    where x.value->>'estado'<>'DIFERENCIA' and (x.value->>'tomada_por'=who::text or
      public.tienda_tarea_asignada((x.value->>'producto_id')::bigint, who,
        (x.value->>'creada_en')::timestamptz) or not exists(
        select 1
        from public.tienda_asignacion a
        where a.fecha=(now() at time zone 'America/La_Paz')::date and a.turno=public.tienda_turno_actual() and
        public.tienda_turno_actual() is not null
        and exists(
          select 1
          from public.exhibicion_producto ep
          join public.exhibicion_ranura r on r.id=ep.ranura_id
          left join public.tienda_sector_mueble sm on sm.mueble_id=r.mueble_id
          where ep.producto_id=(x.value->>'producto_id')::bigint and (a.mueble_id=r.mueble_id or
          a.sector_id=sm.sector_id)))
      or (x.value->>'creada_en')::timestamptz<=now()-make_interval(mins=>(
          select minutos_pool
          from public.tarea_reposicion_config
          where id=true)));
    j:=jsonb_set(j, '{tareas}', filtered);
  end if;
  return j;
end $$;
revoke all on function public.tienda_tareas_listar()
from public, anon;
grant execute on function public.tienda_tareas_listar() to authenticated, service_role;
create or replace function public.tienda_tarea_tomar(p_tarea_id bigint)
returns void language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  t public.tarea_reposicion_tienda%rowtype;
begin
  perform gemelo.tienda_exigir(array['reponedor'], 'Solo reponedores pueden tomar tareas.', true);
  perform public.tienda_tareas_materializar();
  select * into t
  from public.tarea_reposicion_tienda
  where id=p_tarea_id for
  update;
  if not found or (t.estado<>'DISPONIBLE' and not (t.estado='TOMADA' and t.tomada_por=auth.uid())) then
    raise exception 'La tarea ya fue tomada o no está disponible.' using errcode='40001';
  end if;
  if exists(
    select 1
    from public.tienda_asignacion a
    where a.fecha=(now() at time zone 'America/La_Paz')::date and a.turno=public.tienda_turno_actual() and
    public.tienda_turno_actual() is not null and exists(
      select 1
      from public.exhibicion_producto ep
      join public.exhibicion_ranura r on r.id=ep.ranura_id
      left join public.tienda_sector_mueble sm on sm.mueble_id=r.mueble_id
      where ep.producto_id=t.producto_id and (a.mueble_id=r.mueble_id or a.sector_id=sm.sector_id)))
  and not public.tienda_tarea_asignada(t.producto_id, auth.uid(), t.creada_en)
  and t.creada_en>now()-make_interval(mins=>(
      select minutos_pool
      from public.tarea_reposicion_config
      where id=true)) then
    raise exception 'Esta tarea está reservada para el reponedor asignado durante la ventana inicial.' using
    errcode='42501';
  end if;
  update public.tarea_reposicion_tienda set estado='TOMADA', tomada_por=auth.uid(), tomada_en=now(),
  ultima_actividad_en=now()
  where id=p_tarea_id;
end $$;
revoke all on function public.tienda_tarea_tomar(bigint)
from public, anon;
grant execute on function public.tienda_tarea_tomar(bigint) to authenticated, service_role;
create function public.tienda_conteos_ciclicos_materializar(p_fecha date default (now() at time zone
'America/La_Paz')::date, p_turno text default null)
returns integer language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  t text:=coalesce(p_turno, public.tienda_turno_actual());
  n integer;
begin
  perform gemelo.tienda_exigir(array['admin', 'gerente', 'almacenero', 'reponedor'],
    'Sin permiso para conteo cíclico.', true);
  if t is null then
    return 0;
  end if;
  insert into public.tienda_conteo_ciclico(mueble_id, ciclo_fecha, turno)
  select distinct m.id, p_fecha, t
  from public.mueble m
  join public.almacen_zona z on z.id=m.zona_id
  join public.tienda_asignacion a on a.fecha=p_fecha and a.turno=t and (a.mueble_id=m.id or a.sector_id=(
      select sm.sector_id
      from public.tienda_sector_mueble sm
      where sm.mueble_id=m.id))
  cross join public.tarea_reposicion_config c
  where z.sucursal_id=gemelo.tienda_sucursal() and (p_fecha-'2000-01-03'::date)%c.frecuencia_conteo_dias=0
  on conflict do nothing;
  get diagnostics n=row_count;
  update public.tienda_conteo_ciclico set estado='VENCIDO'
  where ciclo_fecha<p_fecha and estado='PENDIENTE';
  return n;
end $$;

create function public.tienda_conteo_ciclico_listar()
returns jsonb language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  n integer;
  j jsonb;
begin
  n:=public.tienda_conteos_ciclicos_materializar();
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'mueble_id', c.mueble_id, 'estado', c.estado,
        'tomado_por', c.tomado_por, 'productos', c.productos, 'nombre', coalesce(m.nombre, 'Mueble '||m.letra))
      order by c.id), '[]') into j
  from public.tienda_conteo_ciclico c
  join public.mueble m on m.id=c.mueble_id
  where c.ciclo_fecha=(now() at time zone 'America/La_Paz')::date and c.turno=public.tienda_turno_actual() and
  (public.app_rol_actual()<>'reponedor' or exists(
      select 1
      from public.tienda_asignacion a
      join public.tienda_sector_mueble sm on sm.sector_id=a.sector_id or sm.mueble_id=a.mueble_id
      where a.reponedor_id=auth.uid() and a.fecha=c.ciclo_fecha and a.turno=c.turno and
      sm.mueble_id=c.mueble_id));
  return j;
end $$;

create function public.tienda_conteo_ciclico_tomar(p_id bigint)
returns void language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
begin
  perform gemelo.tienda_exigir(array['reponedor'], 'Solo reponedores cuentan muebles.', true);
  update public.tienda_conteo_ciclico set estado='TOMADO', tomado_por=auth.uid(), tomado_en=now(), productos=(
    select coalesce(jsonb_agg(jsonb_build_object('producto_id', p.id, 'nombre', p.nombre, 'sku', p.sku_interno,
        'cantidad', null)), '[]')
    from public.exhibicion_producto ep
    join public.exhibicion_ranura r on r.id=ep.ranura_id
    join public.producto p on p.id=ep.producto_id
    where r.mueble_id=tienda_conteo_ciclico.mueble_id)
  where id=p_id and estado='PENDIENTE' and exists(
    select 1
    from public.tienda_asignacion a
    left join public.tienda_sector_mueble sm on sm.sector_id=a.sector_id
    where a.reponedor_id=auth.uid() and a.fecha=tienda_conteo_ciclico.ciclo_fecha and
    a.turno=tienda_conteo_ciclico.turno and (a.mueble_id=tienda_conteo_ciclico.mueble_id or
      sm.mueble_id=tienda_conteo_ciclico.mueble_id));
  if not found then
    raise exception 'Conteo cíclico no disponible para tu usuario.' using errcode='42501';
  end if;
end $$;

create function public.tienda_conteo_ciclico_enviar(p_id bigint, p_productos jsonb)
returns void language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  c public.tienda_conteo_ciclico%rowtype;
begin
  select * into c
  from public.tienda_conteo_ciclico
  where id=p_id and estado='TOMADO' and tomado_por=auth.uid() for
  update;
  if not found then
    raise exception 'Conteo no está asignado a tu usuario.' using errcode='42501';
  end if;
  if jsonb_typeof(p_productos)<>'array' or exists(
    select 1
    from jsonb_array_elements(p_productos) x
    where nullif(x->>'cantidad', '') is null or (x->>'cantidad')::numeric<0 or
    (x->>'cantidad')::numeric<>trunc((x->>'cantidad')::numeric) or not exists(
      select 1
      from public.exhibicion_producto ep
      join public.exhibicion_ranura r on r.id=ep.ranura_id
      where r.mueble_id=c.mueble_id and ep.producto_id=(x->>'producto_id')::bigint)) then
    raise exception 'Incluye cantidad entera válida para cada producto del mueble.';
  end if;
  if jsonb_array_length(p_productos)<>(
    select count(distinct ep.producto_id)
    from public.exhibicion_producto ep
    join public.exhibicion_ranura r on r.id=ep.ranura_id
    where r.mueble_id=c.mueble_id) then
    raise exception 'Faltan productos por contar.';
  end if;
  if (
    select count(distinct x->>'producto_id')
    from jsonb_array_elements(p_productos) x)<>jsonb_array_length(p_productos) then
    raise exception 'Cada producto debe aparecer una sola vez.';
  end if;
  insert into public.tarea_reposicion_tienda(producto_id, estado, tomada_por, tomada_en,
    ultima_actividad_en, umbral, umbral_origen, cantidad_contada, stock_sistema, reportada_en)
  select (x->>'producto_id')::bigint, 'DIFERENCIA', auth.uid(), now(), now(), greatest(1, (
      select umbral_base_default
      from public.tarea_reposicion_config
      where id=true)), 'conteo cíclico', (x->>'cantidad')::integer,
  gemelo.saldo((x->>'producto_id')::bigint, (gemelo.tienda_piso()).id), now()
  from jsonb_array_elements(p_productos) x
  where (x->>'cantidad')::numeric<>gemelo.saldo((x->>'producto_id')::bigint,
    (gemelo.tienda_piso()).id)
  and not exists(
    select 1
    from public.tarea_reposicion_tienda t
    where t.producto_id=(x->>'producto_id')::bigint and t.estado in('DISPONIBLE', 'TOMADA',
      'CONFIRMADO', 'PEDIDA', 'DIFERENCIA'))
  on conflict do nothing;
  update public.tienda_conteo_ciclico set productos=p_productos, estado='COMPLETADO',
  completado_en=now()
  where id=p_id;
end $$;

create function public.tienda_reponedor_indicadores(p_desde date, p_hasta date)
returns jsonb language plpgsql security definer stable
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  j jsonb;
begin
  if p_hasta<p_desde or p_hasta-p_desde>366 then
    raise exception 'El rango máximo es 366 días.';
  end if;
  if public.app_rol_actual() not in ('admin', 'gerente', 'almacenero', 'reponedor') then
    raise exception 'Sin permiso.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') into j
  from (
    select t.tomada_por reponedor_id, pr.nombre, loc.mueble_id, loc.sector, count(*) filter(
      where t.tomada_en is not null) tomadas, count(*) filter(
      where t.estado in ('CONFIRMADO', 'PEDIDA', 'DIFERENCIA', 'REPUESTA')) completadas, percentile_cont(.5)
    within group(
      order by extract(epoch
        from t.tomada_en-t.creada_en)) filter(
      where t.tomada_en is not null) mediana_tomar, percentile_cont(.5) within group(
      order by extract(epoch
        from t.reportada_en-t.tomada_en)) filter(
      where t.reportada_en is not null and t.tomada_en is not null) mediana_completar, count(*) filter(
      where t.tomada_en is null and t.creada_en+make_interval(mins=>(
        select minutos_pool
        from public.tarea_reposicion_config
        where id=true))<now()) escaladas, count(*) filter(
      where t.estado='DIFERENCIA') diferencias, count(*) filter(
      where t.solicitud_traslado_id is not null) reposiciones, (
      select count(*)
      from public.tienda_conteo_ciclico cc
      where cc.tomado_por=t.tomada_por and cc.mueble_id=loc.mueble_id and cc.ciclo_fecha between p_desde and
      p_hasta and cc.estado='COMPLETADO') conteos_realizados, (
      select count(*)
      from public.tienda_conteo_ciclico cc
      where cc.tomado_por=t.tomada_por and cc.mueble_id=loc.mueble_id and cc.ciclo_fecha between p_desde and
      p_hasta and cc.estado='VENCIDO') conteos_vencidos
    from public.tarea_reposicion_tienda t
    left join public.perfil pr on pr.id=t.tomada_por
    left join lateral (
      select distinct m.id mueble_id, s.nombre sector
      from public.exhibicion_producto ep
      join public.exhibicion_ranura r on r.id=ep.ranura_id
      join public.mueble m on m.id=r.mueble_id
      left join public.tienda_sector_mueble sm on sm.mueble_id=m.id
      left join public.tienda_sector s on s.id=sm.sector_id
      where ep.producto_id=t.producto_id) loc on true
    where (t.creada_en at time zone 'America/La_Paz')::date between p_desde and p_hasta and
    (public.app_rol_actual()<>'reponedor' or t.tomada_por=auth.uid())
    group by t.tomada_por, pr.nombre, loc.mueble_id, loc.sector
  ) x;
  return j;
end $$;

do $$
declare
  r record;
begin
  for r in
  select p.oid::regprocedure sig
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('tienda_sector_guardar', 'tienda_asignacion_guardar',
    'tienda_asignacion_quitar', 'tienda_asignacion_plantilla_guardar', 'tienda_asignacion_plantilla_aplicar',
    'tienda_muebles_asignados', 'tienda_tarea_asignada', 'tienda_conteos_ciclicos_materializar',
    'tienda_conteo_ciclico_listar', 'tienda_conteo_ciclico_tomar', 'tienda_conteo_ciclico_enviar',
    'tienda_reponedor_indicadores', 'tienda_turno_actual', 'tienda_asignacion_exigir_supervisor') loop
    execute format('revoke all on function %s from public,anon', r.sig);
    execute format('grant execute on function %s to authenticated,service_role', r.sig);
  end loop;
end $$;
-- ENSAYO: solo laboratorio. El error final revierte todos los cambios del bloque.
revoke all on function public.tienda_mi_mueble()
from public, anon;
grant execute on function public.tienda_mi_mueble() to authenticated, service_role;
revoke all on function public.tienda_reportar_no_hay(bigint)
from public, anon;
grant execute on function public.tienda_reportar_no_hay(bigint) to authenticated, service_role;
revoke all on function public.tienda_asignacion_catalogo(date, text)
from public, anon;
grant execute on function public.tienda_asignacion_catalogo(date, text) to authenticated, service_role;
revoke all on function public.tienda_tarea_asignada(bigint, uuid, timestamptz)
from public, anon, authenticated;
grant execute on function public.tienda_tarea_asignada(bigint, uuid, timestamptz) to service_role;
/* do $ensayo_asignacion_muebles$ begin
  perform public.tienda_muebles_asignados();
  perform public.tienda_conteos_ciclicos_materializar();
  raise exception 'ENSAYO asignación muebles terminado: rollback intencional';
end $ensayo_asignacion_muebles$; */
