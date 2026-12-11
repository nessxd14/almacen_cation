-- Tareas de revisión y reposición de la Tienda.
-- APLICADA 2026-12-10 (después de 2026-12-10_en_tienda_reportes.sql). Reemplaza public.traslado_autorizar: se verificó que todas las ramas tenían la misma versión (20261020141453_fix_flujo_traslados.sql).
-- No instala triggers sobre ventas ni tablas de stock: las tareas se materializan
-- al abrir la bandeja, para que una venta nunca dependa de este flujo.
--
-- PASO 0 (solo lectura): confirmar prerrequisitos, sucursal y permisos.
-- select to_regclass('public.exhibicion_producto'), to_regclass('public.producto_sucursal'),
--        to_regclass('public.solicitud_traslado'), to_regclass('public.solicitud_traslado_linea');
-- select id, nombre from public.sucursal where nombre = 'Tienda';
-- select count(*) from public.producto_sucursal ps join public.sucursal s on s.id=ps.sucursal_id
-- where s.nombre='Tienda' and ps.stock_min is not null;
-- select p.oid::regprocedure::text from pg_proc p where p.proname='crear_solicitud_traslado';
-- select rol, count(*) from public.perfil where activo group by rol order by rol;
-- Resultado en producción: aplicada con éxito el 2026-12-10.
--
-- El umbral usa stock_min configurado cuando es > 0; si no, max(5, factor
-- de la presentación activa mayor). Solo se materializan productos exhibidos.

create table public.tarea_reposicion_config (
  id boolean primary key default true check (id),
  umbral_base_default integer not null default 5 check (umbral_base_default > 0)
);
insert into public.tarea_reposicion_config(id) values (true);
revoke all on public.tarea_reposicion_config from anon, authenticated;
grant select on public.tarea_reposicion_config to service_role;

-- Contexto privado de una sola transacción: habilita el RPC existente de
-- traslados únicamente mientras este backend crea la línea de una tarea.
create schema tienda_privado;
revoke all on schema tienda_privado from public, anon, authenticated;
create table tienda_privado.contexto_reposicion (
  backend_pid integer not null,
  txid bigint not null,
  usuario_id uuid not null,
  tarea_id bigint not null,
  producto_id bigint not null,
  cantidad_base numeric not null check (cantidad_base > 0),
  destino_id bigint not null,
  primary key (backend_pid, txid)
);
alter table tienda_privado.contexto_reposicion enable row level security;
revoke all on tienda_privado.contexto_reposicion from public, anon, authenticated;

create function public.tienda_reponedor_contexto_traslado_valido(p_sucursal_id bigint)
returns boolean language plpgsql stable security definer
set search_path = pg_catalog, public, gemelo, tienda_privado, pg_temp as $$
begin
  return exists (
    select 1 from tienda_privado.contexto_reposicion c
    join public.tarea_reposicion_tienda t on t.id=c.tarea_id and t.producto_id=c.producto_id
    where c.backend_pid=pg_backend_pid() and c.txid=txid_current() and c.usuario_id=auth.uid()
      and c.destino_id=p_sucursal_id and c.destino_id=gemelo.tienda_sucursal()
      and t.estado='CONFIRMADO' and t.tomada_por=auth.uid()
  );
end
$$;
revoke all on function public.tienda_reponedor_contexto_traslado_valido(bigint) from public, anon;
grant execute on function public.tienda_reponedor_contexto_traslado_valido(bigint) to authenticated;

-- Override the existing role gate only for the private task context. The
-- regular create/dispatch/receive rules stay the same for all other callers.
create or replace function public.traslado_autorizar(p_sucursal bigint,p_accion text)
returns text language plpgsql security invoker
set search_path = pg_catalog, public, gemelo, pg_temp as $$
declare actor public.perfil%rowtype;
begin
  select * into actor from public.perfil where id=auth.uid() and activo;
  if not found then raise exception 'Se requiere un perfil activo para operar traslados.' using errcode='42501'; end if;
  if p_accion='crear' and actor.rol='reponedor' then
    if not public.tienda_reponedor_contexto_traslado_valido(p_sucursal) then
      raise exception 'El reponedor solo puede crear un traslado desde su tarea confirmada.' using errcode='42501';
    end if;
  elsif p_accion in ('despachar','recuperar','revertir') and actor.rol not in ('admin','gerente','supervisor','almacen','almacenero','operario') then
    raise exception 'Tu perfil no permite despachar ni recuperar faltantes.' using errcode='42501';
  elsif p_accion in ('crear','recibir') and actor.rol not in ('admin','gerente','supervisor','almacen','almacenero','operario','vendedor','cajero') then
    raise exception 'Tu perfil no permite solicitar ni recibir traslados.' using errcode='42501';
  end if;
  if p_accion<>'crear' and actor.rol not in ('admin','gerente','supervisor') and actor.sucursal_id is not null and actor.sucursal_id<>p_sucursal then
    raise exception 'Esta operación no corresponde a tu sucursal asignada.' using errcode='42501';
  end if;
  if not exists(select 1 from public.sucursal where id=p_sucursal and activo and tipo<>'virtual') then
    raise exception 'Selecciona una sucursal física activa.';
  end if;
  return actor.nombre;
end $$;
revoke all on function public.traslado_autorizar(bigint,text) from public, anon;
grant execute on function public.traslado_autorizar(bigint,text) to authenticated;

create table public.tarea_reposicion_tienda (
  id bigint generated always as identity primary key,
  producto_id bigint not null references public.producto(id),
  estado text not null default 'DISPONIBLE'
    check (estado in ('DISPONIBLE','TOMADA','CONFIRMADO','PEDIDA','DIFERENCIA','OBSOLETA','REPUESTA')),
  creada_en timestamptz not null default now(),
  tomada_por uuid references auth.users(id),
  tomada_en timestamptz,
  ultima_actividad_en timestamptz not null default now(),
  liberada_en timestamptz,
  liberaciones integer not null default 0,
  historial_conteos jsonb not null default '[]'::jsonb,
  umbral numeric not null default 5,
  umbral_origen text not null default 'default',
  presentacion_nombre text,
  presentacion_factor numeric not null default 1,
  cantidad_contada integer check (cantidad_contada is null or cantidad_contada >= 0),
  stock_sistema numeric,
  reportada_en timestamptz,
  revisada_por uuid references auth.users(id),
  nota_revision text check (nota_revision is null or char_length(nota_revision) <= 500),
  solicitud_traslado_id bigint references public.solicitud_traslado(id),
  conteo_sesion_id bigint,
  resuelta_en timestamptz,
  constraint tarea_reposicion_tienda_reporte check (
    (estado in ('CONFIRMADO','PEDIDA','DIFERENCIA','REPUESTA') and cantidad_contada is not null and reportada_en is not null)
    or (estado in ('DISPONIBLE','TOMADA') and cantidad_contada is null)
    or estado='OBSOLETA'
  )
);
create unique index ux_tarea_reposicion_tienda_abierta on public.tarea_reposicion_tienda(producto_id)
  where estado in ('DISPONIBLE','TOMADA','CONFIRMADO','PEDIDA','DIFERENCIA');
create index ix_tarea_reposicion_tienda_bandeja on public.tarea_reposicion_tienda(estado, creada_en);
alter table public.tarea_reposicion_tienda enable row level security;
revoke all on public.tarea_reposicion_tienda from anon, authenticated;
grant select on public.tarea_reposicion_tienda to authenticated;
grant all on public.tarea_reposicion_tienda to service_role;
create policy tarea_reposicion_tienda_lectura on public.tarea_reposicion_tienda for select to authenticated
  using (public.app_rol_actual() = any (array['admin','gerente','almacenero','reponedor'])
    and (estado <> 'DIFERENCIA' or public.app_rol_actual() = any (array['admin','gerente','almacenero'])));

-- Ventana de reserva común: el vencimiento se procesa bajo lock y no depende
-- de cron ni de escrituras del Seller.
create function public.tienda_tareas_liberar_vencidas()
returns integer language plpgsql security definer
set search_path = pg_catalog, public, gemelo, pg_temp as $$
declare v_n integer;
begin
  perform gemelo.tienda_exigir(array['admin','gerente','almacenero','reponedor'], 'No tienes acceso a las tareas de Tienda.', false);
  update public.tarea_reposicion_tienda t
    set historial_conteos = case when t.estado='CONFIRMADO' then
          t.historial_conteos || jsonb_build_array(jsonb_build_object('cantidad',t.cantidad_contada,'stock_sistema',t.stock_sistema,'reportada_en',t.reportada_en,'liberada_en',now()))
          else t.historial_conteos end,
        estado='DISPONIBLE', tomada_por=null, tomada_en=null, cantidad_contada=null,
        stock_sistema=null, reportada_en=null, resuelta_en=null, liberada_en=now(),
        liberaciones=t.liberaciones+1, ultima_actividad_en=now()
  where t.estado in ('TOMADA','CONFIRMADO') and t.ultima_actividad_en <= now()-interval '15 minutes';
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.tienda_tareas_liberar_vencidas() from public, anon;
grant execute on function public.tienda_tareas_liberar_vencidas() to authenticated, service_role;

create function public.tienda_tareas_materializar()
returns integer language plpgsql security definer
set search_path = pg_catalog, public, gemelo, pg_temp as $$
declare v_tienda bigint := gemelo.tienda_sucursal(); v_piso bigint := (gemelo.tienda_piso()).id; v_n integer; v_default integer;
begin
  perform gemelo.tienda_exigir(array['admin','gerente','almacenero','reponedor'], 'No tienes acceso a las tareas de Tienda.', false);
  perform public.tienda_tareas_liberar_vencidas();
  select umbral_base_default into v_default from public.tarea_reposicion_config where id=true;
  -- Una sesión de conteo resuelta cierra la diferencia enlazada; no se aplica
  -- ningún ajuste desde esta tarea.
  update public.tarea_reposicion_tienda t set estado='OBSOLETA',resuelta_en=now()
  from inventario_control.sesion c where t.estado='DIFERENCIA' and t.conteo_sesion_id=c.id and c.estado='APLICADA';
  update public.tarea_reposicion_tienda t set estado=case when gemelo.saldo(t.producto_id,v_piso) >= t.umbral
      then 'REPUESTA' else 'OBSOLETA' end,resuelta_en=now()
  where t.estado='PEDIDA' and t.solicitud_traslado_id is not null
    and not exists(select 1 from public.solicitud_traslado s where s.id=t.solicitud_traslado_id and s.estado::text in ('SOLICITADO','EN_TRANSITO'));
  -- Cierra tareas abiertas si el ledger se recuperó sobre el umbral actual.
  update public.tarea_reposicion_tienda t set estado='OBSOLETA', resuelta_en=now()
  where t.estado in ('DISPONIBLE','TOMADA','CONFIRMADO') and (not exists (
    select 1 from public.exhibicion_producto ep where ep.producto_id=t.producto_id) or
    gemelo.saldo(t.producto_id,v_piso) >= coalesce((select ps.stock_min from public.producto_sucursal ps where ps.producto_id=t.producto_id and ps.sucursal_id=v_tienda and ps.stock_min>0),
      greatest(v_default,coalesce((select pr.factor_unidad_base from public.presentacion pr where pr.producto_id=t.producto_id and pr.activo order by pr.factor_unidad_base desc,pr.id limit 1),1))));
  insert into public.tarea_reposicion_tienda(producto_id,umbral,umbral_origen,presentacion_nombre,presentacion_factor)
  select distinct ep.producto_id,calc.umbral,calc.origen,pr.nombre,coalesce(pr.factor_unidad_base,1)
  from public.exhibicion_producto ep
  left join public.producto_sucursal ps on ps.producto_id=ep.producto_id and ps.sucursal_id=v_tienda
  left join lateral (select p.nombre,p.factor_unidad_base from public.presentacion p where p.producto_id=ep.producto_id and p.activo order by p.factor_unidad_base desc,p.id limit 1) pr on true
  cross join lateral (select case when ps.stock_min>0 then ps.stock_min else greatest(v_default,coalesce(pr.factor_unidad_base,1)) end umbral,
    case when ps.stock_min>0 then 'mínimo configurado' else 'por presentación: '||coalesce(pr.nombre,'base') end origen) calc
  where gemelo.saldo(ep.producto_id,v_piso) < calc.umbral
    and not exists(select 1 from public.tarea_reposicion_tienda t where t.producto_id=ep.producto_id and t.estado in ('DISPONIBLE','TOMADA','CONFIRMADO','PEDIDA','DIFERENCIA'))
    and not exists(select 1 from public.tarea_reposicion_tienda t where t.producto_id=ep.producto_id and t.estado='OBSOLETA'
      and (t.revisada_por is not null or t.conteo_sesion_id is not null) and t.stock_sistema=gemelo.saldo(ep.producto_id,v_piso))
    and not exists(select 1 from public.solicitud_traslado s join public.solicitud_traslado_linea l on l.solicitud_id=s.id
      where s.sucursal_destino_id=v_tienda and s.estado::text in ('SOLICITADO','EN_TRANSITO')
        and l.estado::text in ('POR_DESPACHAR','DESPACHADA') and l.producto_id=ep.producto_id)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.tienda_tareas_materializar() from public, anon;
grant execute on function public.tienda_tareas_materializar() to authenticated, service_role;

create function public.tienda_tareas_listar()
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, gemelo, pg_temp as $$
declare v_usuario uuid := auth.uid(); v_result jsonb; v_traslados jsonb; v_indicadores jsonb; v_default integer;
begin
  perform public.tienda_tareas_materializar();
  select umbral_base_default into v_default from public.tarea_reposicion_config where id=true;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.grupo, x.creada_en, x.id),'[]'::jsonb) into v_result
  from (
    select t.id,t.producto_id,p.nombre,p.sku_interno as sku,p.unidad_base,t.estado,t.creada_en,t.tomada_por,
      coalesce(pr.nombre, t.tomada_por::text) as tomada_por_nombre,t.cantidad_contada,t.stock_sistema,
      t.reportada_en,t.nota_revision,t.solicitud_traslado_id, extract(epoch from now()-t.creada_en)::bigint as edad_segundos,
      st.stock_tienda, t.umbral as minimo, t.umbral as umbral, t.umbral_origen,t.presentacion_nombre,t.presentacion_factor,
      t.ultima_actividad_en,t.liberada_en,t.liberaciones,t.conteo_sesion_id,
      greatest(0,900-extract(epoch from now()-t.ultima_actividad_en)::integer) as segundos_para_liberar,
      (gemelo.tienda_piso()).id as piso_id,
      (select c.estado from inventario_control.sesion c where c.id=t.conteo_sesion_id) as conteo_estado,
      sa.stock_almacen,
      abierto.solicitud_id as traslado_abierto_id, abierto.numero as traslado_abierto_numero,
      case when t.estado='TOMADA' and t.tomada_por=v_usuario then 0 when t.estado='DISPONIBLE' then 1 else 2 end grupo,
      (select string_agg(distinct gemelo.tienda_codigo(m.letra,m.caras,r.cara,r.nivel,r.ranura), ', ' order by gemelo.tienda_codigo(m.letra,m.caras,r.cara,r.nivel,r.ranura))
       from public.exhibicion_producto ep join public.exhibicion_ranura r on r.id=ep.ranura_id join public.mueble m on m.id=r.mueble_id
       where ep.producto_id=t.producto_id) lugar
    from public.tarea_reposicion_tienda t join public.producto p on p.id=t.producto_id
    left join public.perfil pr on pr.id=t.tomada_por
    left join public.producto_sucursal ps on ps.producto_id=t.producto_id and ps.sucursal_id=gemelo.tienda_sucursal()
    left join lateral (select gemelo.saldo(t.producto_id,(gemelo.tienda_piso()).id) stock_tienda) st on true
    left join lateral (select coalesce(sum(greatest(s.cantidad_base,0)),0) stock_almacen from public.stock_actual s
      join public.ubicacion u on u.id=s.ubicacion_id
      where s.producto_id=t.producto_id and u.sucursal_id=(gemelo.por_ubicar()).sucursal_id
        and u.activo and not u.excluye_disponible) sa on true
    left join lateral (select s.id solicitud_id,s.numero from public.solicitud_traslado s join public.solicitud_traslado_linea l on l.solicitud_id=s.id
      where s.sucursal_destino_id=gemelo.tienda_sucursal() and s.estado::text in ('SOLICITADO','EN_TRANSITO')
        and l.estado::text in ('POR_DESPACHAR','DESPACHADA') and l.producto_id=t.producto_id order by s.solicitado_en desc limit 1) abierto on true
    where t.estado in ('DISPONIBLE','TOMADA','CONFIRMADO','PEDIDA','DIFERENCIA')
      and (t.estado <> 'DIFERENCIA' or public.app_rol_actual() = any (array['admin','gerente','almacenero']))
  ) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.nombre),'[]'::jsonb) into v_traslados from (
    select l.producto_id,p.nombre,p.sku_interno as sku,s.id as solicitud_id,s.numero,sum(l.cantidad_base) cantidad_base
    from public.solicitud_traslado s join public.solicitud_traslado_linea l on l.solicitud_id=s.id
    join public.producto p on p.id=l.producto_id
    where s.sucursal_destino_id=gemelo.tienda_sucursal() and s.estado::text in ('SOLICITADO','EN_TRANSITO')
      and l.estado::text in ('POR_DESPACHAR','DESPACHADA')
    group by l.producto_id,p.nombre,p.sku_interno,s.id,s.numero
  ) x;
  select jsonb_build_object(
    'agotados',count(*) filter (where d.stock_tienda=0 or exists(select 1 from public.tarea_reposicion_tienda t where t.producto_id=d.producto_id and t.cantidad_contada=0)),
    'bajo_minimo',count(*) filter (where d.stock_tienda>0 and d.stock_tienda<d.umbral),
    'en_revision',(select count(*) from public.tarea_reposicion_tienda where estado='TOMADA'),
    'reposicion_pedida',(select count(distinct l.producto_id) from public.solicitud_traslado s join public.solicitud_traslado_linea l on l.solicitud_id=s.id
      where s.sucursal_destino_id=gemelo.tienda_sucursal() and s.estado::text in ('SOLICITADO','EN_TRANSITO') and l.estado::text in ('POR_DESPACHAR','DESPACHADA')),
    'diferencias',(select count(*) from public.tarea_reposicion_tienda where estado='DIFERENCIA')) into v_indicadores
  from (select distinct ep.producto_id,gemelo.saldo(ep.producto_id,(gemelo.tienda_piso()).id) stock_tienda,
      case when ps.stock_min>0 then ps.stock_min else greatest(v_default,coalesce(pr.factor_unidad_base,1)) end umbral
    from public.exhibicion_producto ep left join public.producto_sucursal ps on ps.producto_id=ep.producto_id and ps.sucursal_id=gemelo.tienda_sucursal()
    left join lateral (select p.factor_unidad_base from public.presentacion p where p.producto_id=ep.producto_id and p.activo order by p.factor_unidad_base desc,p.id limit 1) pr on true) d;
  return jsonb_build_object('tareas',v_result,'reposiciones_abiertas',v_traslados,'indicadores',v_indicadores,
    'sucursal_tienda_id',gemelo.tienda_sucursal(),'piso_id',(gemelo.tienda_piso()).id);
end $$;
revoke all on function public.tienda_tareas_listar() from public, anon;
grant execute on function public.tienda_tareas_listar() to authenticated, service_role;

create function public.tienda_tarea_tomar(p_tarea_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.tienda_exigir(array['reponedor'], 'Solo reponedores pueden tomar tareas.', true);
  perform public.tienda_tareas_materializar();
  update public.tarea_reposicion_tienda set estado='TOMADA', tomada_por=auth.uid(), tomada_en=now(), ultima_actividad_en=now()
  where id=p_tarea_id and (estado='DISPONIBLE' or (estado='TOMADA' and tomada_por=auth.uid()));
  if not found then raise exception 'La tarea ya fue tomada o no está disponible.' using errcode='40001'; end if;
end $$;
revoke all on function public.tienda_tarea_tomar(bigint) from public, anon;
grant execute on function public.tienda_tarea_tomar(bigint) to authenticated, service_role;

create function public.tienda_tarea_actividad(p_tarea_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, gemelo, pg_temp as $$
begin
  perform gemelo.tienda_exigir(array['reponedor'], 'Solo reponedores pueden actualizar una tarea.', true);
  perform public.tienda_tareas_liberar_vencidas();
  update public.tarea_reposicion_tienda set ultima_actividad_en=now()
  where id=p_tarea_id and estado in ('TOMADA','CONFIRMADO') and tomada_por=auth.uid();
  if not found then raise exception 'La tarea ya no está asignada a tu usuario.' using errcode='42501'; end if;
end $$;
revoke all on function public.tienda_tarea_actividad(bigint) from public, anon;
grant execute on function public.tienda_tarea_actividad(bigint) to authenticated, service_role;

create function public.tienda_tarea_liberar(p_tarea_id bigint, p_motivo text)
returns void language plpgsql security definer
set search_path = pg_catalog, public, gemelo, pg_temp as $$
begin
  perform gemelo.tienda_exigir(array['admin','gerente','almacenero'], 'Solo supervisores pueden liberar tareas.', false);
  if nullif(btrim(p_motivo),'') is null or char_length(p_motivo)>500 then raise exception 'Indica el motivo de liberación (máximo 500 caracteres).' using errcode='22023'; end if;
  update public.tarea_reposicion_tienda set
    historial_conteos=case when estado='CONFIRMADO' then historial_conteos||jsonb_build_array(jsonb_build_object('cantidad',cantidad_contada,'stock_sistema',stock_sistema,'reportada_en',reportada_en,'liberada_en',now(),'motivo',btrim(p_motivo))) else historial_conteos end,
    estado='DISPONIBLE',tomada_por=null,tomada_en=null,cantidad_contada=null,stock_sistema=null,reportada_en=null,resuelta_en=null,
    liberada_en=now(),liberaciones=liberaciones+1,ultima_actividad_en=now(),nota_revision=btrim(p_motivo)
  where id=p_tarea_id and estado in ('TOMADA','CONFIRMADO');
  if not found then raise exception 'Solo se pueden liberar tareas tomadas o confirmadas.' using errcode='40001'; end if;
end $$;
revoke all on function public.tienda_tarea_liberar(bigint,text) from public, anon;
grant execute on function public.tienda_tarea_liberar(bigint,text) to authenticated, service_role;

create function public.tienda_tarea_vincular_conteo(p_tarea_id bigint,p_sesion_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, gemelo, inventario_control, pg_temp as $$
declare v_t public.tarea_reposicion_tienda%rowtype; v_piso bigint := (gemelo.tienda_piso()).id;
begin
  perform gemelo.tienda_exigir(array['admin','gerente','almacenero'], 'Solo supervisores pueden vincular un conteo controlado.', false);
  select * into v_t from public.tarea_reposicion_tienda where id=p_tarea_id and estado='DIFERENCIA' for update;
  if not found then raise exception 'La tarea ya no es una diferencia pendiente.' using errcode='40001'; end if;
  if not exists(select 1 from inventario_control.sesion s join inventario_control.producto p on p.sesion_id=s.id
    where s.id=p_sesion_id and s.estado in ('CAPTURA','REVISION') and s.ubicacion_id=v_piso
      and s.sucursal_id=gemelo.tienda_sucursal() and p.producto_id=v_t.producto_id) then
    raise exception 'El conteo debe incluir este producto en Tienda PISO.' using errcode='22023';
  end if;
  update public.tarea_reposicion_tienda set conteo_sesion_id=p_sesion_id where id=p_tarea_id;
end $$;
revoke all on function public.tienda_tarea_vincular_conteo(bigint,bigint) from public, anon;
grant execute on function public.tienda_tarea_vincular_conteo(bigint,bigint) to authenticated, service_role;

create function public.tienda_tarea_contar(p_tarea_id bigint, p_cantidad integer)
returns text language plpgsql security definer
set search_path = pg_catalog, public, gemelo, pg_temp as $$
declare v_t public.tarea_reposicion_tienda%rowtype; v_stock numeric; v_piso bigint := (gemelo.tienda_piso()).id;
begin
  perform gemelo.tienda_exigir(array['reponedor'], 'Solo reponedores pueden contar tareas.', true);
  perform public.tienda_tareas_materializar();
  if p_cantidad is null or p_cantidad < 0 then raise exception 'La cantidad debe ser un entero igual o mayor que cero.' using errcode='22023'; end if;
  select * into v_t from public.tarea_reposicion_tienda where id=p_tarea_id for update;
  if not found or v_t.estado <> 'TOMADA' or v_t.tomada_por <> auth.uid() then raise exception 'Toma la tarea antes de contarla.' using errcode='42501'; end if;
  v_stock := gemelo.saldo(v_t.producto_id,v_piso);
  update public.tarea_reposicion_tienda set cantidad_contada=p_cantidad, stock_sistema=v_stock, reportada_en=now(), ultima_actividad_en=now(),
    estado=case when p_cantidad <= v_stock then 'CONFIRMADO' else 'DIFERENCIA' end,
    resuelta_en=case when p_cantidad > v_stock then now() else null end
  where id=p_tarea_id;
  return case when p_cantidad <= v_stock then 'confirmado' else 'diferencia' end;
end $$;
revoke all on function public.tienda_tarea_contar(bigint, integer) from public, anon;
grant execute on function public.tienda_tarea_contar(bigint, integer) to authenticated, service_role;

-- Puente de permiso acotado: reponedor solo puede pedir el producto confirmado
-- por él, hacia Tienda, una sola vez; usa el RPC de traslados existente.
create function public.tienda_tarea_pedir_reposicion(p_tarea_id bigint, p_cantidad_base numeric)
returns bigint language plpgsql security definer
set search_path = pg_catalog, public, gemelo, pg_temp as $$
declare v_t public.tarea_reposicion_tienda%rowtype; v_tienda bigint := gemelo.tienda_sucursal(); v_almacen bigint; v_id bigint; v_disponible numeric;
begin
  perform gemelo.tienda_exigir(array['reponedor'], 'Solo reponedores pueden pedir reposición desde una tarea.', true);
  perform public.tienda_tareas_materializar();
  select * into v_t from public.tarea_reposicion_tienda where id=p_tarea_id for update;
  if not found or v_t.estado <> 'CONFIRMADO' or v_t.tomada_por <> auth.uid() then raise exception 'La tarea confirmada ya no está disponible para pedir reposición.' using errcode='42501'; end if;
  if v_t.solicitud_traslado_id is not null then return v_t.solicitud_traslado_id; end if;
  if p_cantidad_base is null or p_cantidad_base <= 0 then raise exception 'Indica una cantidad de reposición mayor que cero.' using errcode='22023'; end if;
  select coalesce(sum(greatest(s.cantidad_base,0)),0) into v_disponible from public.stock_actual s join public.ubicacion u on u.id=s.ubicacion_id
    where s.producto_id=v_t.producto_id and u.sucursal_id=(gemelo.por_ubicar()).sucursal_id and u.activo and not u.excluye_disponible;
  if p_cantidad_base > v_disponible then raise exception 'La cantidad supera el stock disponible del almacén (%).', v_disponible using errcode='22023'; end if;
  if exists(select 1 from public.solicitud_traslado s join public.solicitud_traslado_linea l on l.solicitud_id=s.id
    where s.sucursal_destino_id=v_tienda and s.estado::text in ('SOLICITADO','EN_TRANSITO')
      and l.estado::text in ('POR_DESPACHAR','DESPACHADA') and l.producto_id=v_t.producto_id) then
    raise exception 'Ya existe una reposición abierta para este producto; revisa la solicitud existente.' using errcode='23505';
  end if;
  select (gemelo.por_ubicar()).sucursal_id into v_almacen;
  insert into tienda_privado.contexto_reposicion(backend_pid,txid,usuario_id,tarea_id,producto_id,cantidad_base,destino_id)
  values(pg_backend_pid(),txid_current(),auth.uid(),v_t.id,v_t.producto_id,p_cantidad_base,v_tienda);
  v_id := public.crear_solicitud_traslado(p_motivo=>'REPOSICION',
    p_lineas=>jsonb_build_array(jsonb_build_object('producto_id',v_t.producto_id,'cantidad_base',p_cantidad_base)),
    p_usuario=>coalesce((select nombre from public.perfil where id=auth.uid()),auth.uid()::text),
    p_sucursal_origen_id=>v_almacen,p_sucursal_destino_id=>v_tienda,
    p_nota=>'Reposición pedida desde tarea de tienda #'||p_tarea_id);
  delete from tienda_privado.contexto_reposicion where backend_pid=pg_backend_pid() and txid=txid_current();
  update public.tarea_reposicion_tienda set solicitud_traslado_id=v_id, estado='PEDIDA',ultima_actividad_en=now() where id=p_tarea_id;
  return v_id;
end $$;
revoke all on function public.tienda_tarea_pedir_reposicion(bigint, numeric) from public, anon;
grant execute on function public.tienda_tarea_pedir_reposicion(bigint, numeric) to authenticated, service_role;

create function public.tienda_tarea_diferencia_resolver(p_tarea_id bigint, p_nota text)
returns void language plpgsql security definer
set search_path = pg_catalog, public, gemelo, pg_temp as $$
begin
  perform gemelo.tienda_exigir(array['admin','gerente','almacenero'], 'Solo supervisores pueden revisar diferencias.', false);
  if p_nota is not null and char_length(p_nota)>500 then raise exception 'La nota supera 500 caracteres.' using errcode='22023'; end if;
  update public.tarea_reposicion_tienda set revisada_por=auth.uid(),nota_revision=nullif(btrim(p_nota),''),estado='OBSOLETA',resuelta_en=now()
  where id=p_tarea_id and estado='DIFERENCIA';
  if not found then raise exception 'La diferencia ya fue revisada.' using errcode='40001'; end if;
end $$;
revoke all on function public.tienda_tarea_diferencia_resolver(bigint, text) from public, anon;
grant execute on function public.tienda_tarea_diferencia_resolver(bigint, text) to authenticated, service_role;

-- ENSAYO: ejecutar únicamente en laboratorio, con datos descartables.
-- Debe terminar en RAISE EXCEPTION para revertir todo el bloque.
/*
do $ensayo_tareas_reposicion$
begin
  perform public.tienda_tareas_materializar();
  raise exception 'ENSAYO tareas reposición terminado: rollback intencional';
end $ensayo_tareas_reposicion$;
*/
