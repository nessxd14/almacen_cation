begin;
-- B1: observaciones independientes. Sin FK al mapa: borrar una exhibición conserva su historia.
create table public.tienda_conteo_lugar (
 id bigint generated always as identity primary key,
 asignacion_id bigint not null, producto_id bigint not null, ranura_id bigint not null,
 cantidad numeric not null check(cantidad >= 0 and cantidad = trunc(cantidad) and cantidad <> 'NaN'::numeric),
 actor_id uuid not null, actor_nombre text not null, contado_en timestamptz not null default clock_timestamp(),
 anterior_id bigint references public.tienda_conteo_lugar(id), anterior_cantidad numeric,
 sin_asignacion boolean not null, anulado_en timestamptz, anulado_por uuid, motivo text
);
alter table public.tienda_conteo_lugar enable row level security;
revoke all on public.tienda_conteo_lugar from public, anon, authenticated;
revoke all on sequence public.tienda_conteo_lugar_id_seq from public, anon, authenticated;
create function gemelo.b1_puede(p_mueble bigint) returns boolean language sql stable security definer
set search_path=pg_catalog,public,pg_temp as $$
 select exists(select 1 from public.mueble m join public.almacen_zona z on z.id=m.zona_id
 where m.id=p_mueble and z.sucursal_id=gemelo.tienda_sucursal()) and
 (public.app_rol_actual()='admin' or (public.app_rol_actual()='reponedor' and
 (not exists(select 1 from public.tienda_asignacion a where a.reponedor_id=auth.uid()
 and a.fecha=(now() at time zone 'America/La_Paz')::date and a.turno=public.tienda_turno_actual())
 or exists(select 1 from public.tienda_asignacion a left join public.tienda_sector_mueble sm on sm.sector_id=a.sector_id
 where a.reponedor_id=auth.uid() and a.fecha=(now() at time zone 'America/La_Paz')::date
 and a.turno=public.tienda_turno_actual() and (a.mueble_id=p_mueble or sm.mueble_id=p_mueble)))))
$$;
create function public.tienda_conteo_lugar_registrar(p_asignacion bigint,p_cantidad numeric) returns bigint
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare e public.exhibicion_producto; r public.exhibicion_ranura; a public.tienda_conteo_lugar; v_id bigint;
begin
 perform gemelo.tienda_exigir(array['admin','reponedor'],'Solo admin o reponedor puede contar.',true);
 select * into e from public.exhibicion_producto where id=p_asignacion for update;
 if not found then raise exception 'Exhibición cambió; actualiza el mapa.'; end if;
 select * into r from public.exhibicion_ranura where id=e.ranura_id;
 if not gemelo.b1_puede(r.mueble_id) then raise exception 'Mueble fuera de tu asignación.' using errcode='42501'; end if;
 if p_cantidad is null or p_cantidad<0 or p_cantidad<>trunc(p_cantidad) or p_cantidad::text in ('NaN','Infinity','-Infinity') then raise exception 'Cantidad entera requerida; cero es válido.'; end if;
 select * into a from public.tienda_conteo_lugar where asignacion_id=e.id and producto_id=e.producto_id
 and ranura_id=e.ranura_id and contado_en>=e.creado_en and anulado_en is null order by id desc limit 1;
 insert into public.tienda_conteo_lugar(asignacion_id,producto_id,ranura_id,cantidad,actor_id,actor_nombre,anterior_id,anterior_cantidad,sin_asignacion)
 values(e.id,e.producto_id,e.ranura_id,p_cantidad,auth.uid(),coalesce((select nombre from public.perfil where id=auth.uid()),auth.uid()::text),a.id,a.cantidad,
 not exists(select 1 from public.tienda_asignacion where reponedor_id=auth.uid() and fecha=(now() at time zone 'America/La_Paz')::date and turno=public.tienda_turno_actual())) returning id into v_id;
 return v_id;
end $$;
create function public.tienda_conteo_lugar_anular(p_id bigint,p_motivo text) returns void
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 perform gemelo.tienda_exigir(array['admin','gerente','almacenero'],'Solo supervisión puede anular.',true);
 if nullif(btrim(p_motivo),'') is null then raise exception 'Motivo obligatorio.'; end if;
 update public.tienda_conteo_lugar set anulado_en=clock_timestamp(),anulado_por=auth.uid(),motivo=btrim(p_motivo) where id=p_id and anulado_en is null;
 if not found then raise exception 'Conteo no disponible.'; end if;
end $$;
create function public.tienda_conteo_lugares(p_producto bigint default null) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 perform gemelo.tienda_exigir_lectura();
 return (select coalesce(jsonb_agg(jsonb_build_object('asignacion_id',e.id,'producto_id',e.producto_id,'nombre',p.nombre,
 'mueble_id',m.id,'mueble',coalesce(m.nombre,m.letra),'codigo',gemelo.tienda_codigo(m.letra,m.caras,r.cara,r.nivel,r.ranura),
 'cantidad',c.cantidad,'conteo_id',c.id,'contado_en',c.contado_en,'actor_nombre',c.actor_nombre,'anterior_cantidad',c.anterior_cantidad,
 'antiguo',c.contado_en<=now()-interval '7 days','sin_asignacion',c.sin_asignacion,
 'movimientos_posteriores',exists(select 1 from public.kardex_transacciones k join public.ubicacion u on u.id=k.ubicacion_id
 where k.producto_id=e.producto_id and u.sucursal_id=gemelo.tienda_sucursal() and k.creado_en>c.contado_en),
 'puede_contar',gemelo.b1_puede(m.id),'total_sistema',gemelo.tienda_saldo(e.producto_id)) order by m.letra,r.nivel,r.ranura,e.id),'[]')
 from public.exhibicion_producto e join public.producto p on p.id=e.producto_id join public.exhibicion_ranura r on r.id=e.ranura_id
 join public.mueble m on m.id=r.mueble_id join public.almacen_zona z on z.id=m.zona_id
 left join lateral(select * from public.tienda_conteo_lugar c where c.asignacion_id=e.id and c.producto_id=e.producto_id
 and c.ranura_id=e.ranura_id and c.contado_en>=e.creado_en and c.anulado_en is null order by c.id desc limit 1)c on true
 where z.sucursal_id=gemelo.tienda_sucursal() and (p_producto is null or e.producto_id=p_producto));
end $$;
create or replace function public.tienda_conteo_ciclico_tomar(p_id bigint) returns void
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 perform gemelo.tienda_exigir(array['admin','reponedor'],'Sin permiso para contar.',true);
 update public.tienda_conteo_ciclico set estado='TOMADO',tomado_por=auth.uid(),tomado_en=now(),productos=(
 select coalesce(jsonb_agg(jsonb_build_object('asignacion_id',e.id,'producto_id',e.producto_id,'nombre',p.nombre,
 'codigo',gemelo.tienda_codigo(m.letra,m.caras,r.cara,r.nivel,r.ranura),'cantidad',null)),'[]')
 from public.exhibicion_producto e join public.producto p on p.id=e.producto_id join public.exhibicion_ranura r on r.id=e.ranura_id
 join public.mueble m on m.id=r.mueble_id where m.id=tienda_conteo_ciclico.mueble_id)
 where id=p_id and estado='PENDIENTE' and ciclo_fecha=(now() at time zone 'America/La_Paz')::date
 and turno=public.tienda_turno_actual() and gemelo.b1_puede(mueble_id);
 if not found then raise exception 'Conteo no disponible.'; end if;
end $$;
create or replace function public.tienda_conteo_ciclico_enviar(p_id bigint,p_productos jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare c public.tienda_conteo_ciclico; x jsonb;
begin
 select * into c from public.tienda_conteo_ciclico where id=p_id and estado='TOMADO' and tomado_por=auth.uid() for update;
 if not found then raise exception 'Conteo no disponible.'; end if;
 if p_productos is null or jsonb_typeof(p_productos)<>'array' then raise exception 'Capturas requeridas.'; end if;
 if jsonb_array_length(p_productos)<>jsonb_array_length(c.productos) or
 (select count(distinct x->>'asignacion_id') from jsonb_array_elements(p_productos)x)<>jsonb_array_length(c.productos)
 or exists(select 1 from jsonb_array_elements(c.productos) a where not exists(select 1 from jsonb_array_elements(p_productos)b where a->>'asignacion_id'=b->>'asignacion_id')) then raise exception 'Cuenta cada ranura una sola vez.'; end if;
 for x in select * from jsonb_array_elements(p_productos) loop
 if not exists(select 1 from public.exhibicion_producto e join public.exhibicion_ranura r on r.id=e.ranura_id where e.id=(x->>'asignacion_id')::bigint and r.mueble_id=c.mueble_id) then raise exception 'Mapa cambió; toma un nuevo conteo.'; end if;
 perform public.tienda_conteo_lugar_registrar((x->>'asignacion_id')::bigint,(x->>'cantidad')::numeric);
 end loop;
 update public.tienda_conteo_ciclico set estado='COMPLETADO',completado_en=now(),productos=p_productos where id=p_id;
end $$;
revoke all on function gemelo.b1_puede(bigint) from public,anon;
grant execute on function gemelo.b1_puede(bigint) to authenticated,service_role;
revoke all on function public.tienda_conteo_lugar_registrar(bigint,numeric) from public,anon;
grant execute on function public.tienda_conteo_lugar_registrar(bigint,numeric) to authenticated,service_role;
revoke all on function public.tienda_conteo_lugar_anular(bigint,text) from public,anon;
grant execute on function public.tienda_conteo_lugar_anular(bigint,text) to authenticated,service_role;
revoke all on function public.tienda_conteo_lugares(bigint) from public,anon;
grant execute on function public.tienda_conteo_lugares(bigint) to authenticated,service_role;
revoke all on function public.tienda_conteo_ciclico_tomar(bigint) from public,anon;
grant execute on function public.tienda_conteo_ciclico_tomar(bigint) to authenticated,service_role;
revoke all on function public.tienda_conteo_ciclico_enviar(bigint,jsonb) from public,anon;
grant execute on function public.tienda_conteo_ciclico_enviar(bigint,jsonb) to authenticated,service_role;
create or replace function public.tienda_mi_mueble()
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
    select jsonb_agg(jsonb_build_object('asignacion_id', ep.id, 'codigo', gemelo.tienda_codigo(m.letra,m.caras,r.cara,r.nivel,r.ranura), 'producto_id', p.id, 'nombre', p.nombre, 'sku', p.sku_interno,
        'stock_piso', gemelo.tienda_saldo(p.id), 'umbral', calc.umbral, 'estado', case when
        gemelo.tienda_saldo(p.id)=0 then
          'Agotado' when gemelo.tienda_saldo(p.id)<calc.umbral then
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
        where z.sucursal_id=gemelo.tienda_sucursal() and gemelo.b1_puede(m.id);
 return jsonb_build_object('turno', public.tienda_turno_actual(), 'muebles', j);
end $$;
create function public.tienda_conteo_lugar_historial(p_producto bigint) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 perform gemelo.tienda_exigir_lectura();
 return (select coalesce(jsonb_agg(to_jsonb(c) order by id desc),'[]') from public.tienda_conteo_lugar c where producto_id=p_producto);
end $$;
revoke all on function public.tienda_conteo_lugar_historial(bigint) from public,anon;
grant execute on function public.tienda_conteo_lugar_historial(bigint) to authenticated,service_role;
create or replace function public.tienda_mover_exhibicion(p_producto_id bigint, p_desde bigint, p_hasta bigint)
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
  on conflict (ranura_id, producto_id) do update set creado_en=clock_timestamp();
end $$;
commit;
