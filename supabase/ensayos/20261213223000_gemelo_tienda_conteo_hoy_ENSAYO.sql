-- Laboratorio con los prerrequisitos y una cuenta de administrador de prueba.
begin;
-- Resumen de conteos sugeridos para el plano de Tienda. Solo lectura.
-- Requiere 2026-12-12_conteo_por_mueble.sql y las asignaciones de Tienda.
-- Pendiente de aplicar en destino. No reemplaza las RPC de conteo existentes.
create function public.tienda_conteo_hoy(p_limite int default 3)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp as $$
declare
  v_sucursal bigint;
begin
  perform gemelo.tienda_exigir(array['admin','reponedor'],'Solo admin o reponedor puede contar.',true);
  if p_limite is null or p_limite not between 1 and 20 then
    raise exception 'El resumen admite entre 1 y 20 lugares' using errcode='22023';
  end if;
  v_sucursal := gemelo.tienda_sucursal();

  return (
    with permitidos as materialized (
      select m.id,m.letra,m.caras from public.mueble m
      join public.almacen_zona z on z.id=m.zona_id
      where z.sucursal_id=v_sucursal and gemelo.b1_puede(m.id)
    ), lugares as (
      select e.id as asignacion_id,e.producto_id,m.letra,r.cara,r.nivel,r.ranura,
        gemelo.tienda_codigo(m.letra,m.caras,r.cara,r.nivel,r.ranura) as codigo,c.contado_en,
        case
          when c.id is null then 0
          when exists (
            select 1 from public.kardex_transacciones k
            join public.ubicacion u on u.id=k.ubicacion_id
            where k.producto_id=e.producto_id and u.sucursal_id=v_sucursal and k.creado_en>c.contado_en
          ) then 1
          when c.contado_en<=now()-interval '7 days' then 2
        end as prioridad
      from permitidos m join public.exhibicion_ranura r on r.mueble_id=m.id
      join public.exhibicion_producto e on e.ranura_id=r.id
      left join lateral (
        select c.id,c.contado_en from public.tienda_conteo_lugar c
        where c.asignacion_id=e.id and c.producto_id=e.producto_id and c.ranura_id=e.ranura_id
          and c.contado_en>=e.creado_en and c.anulado_en is null
        order by c.id desc limit 1
      ) c on true
    ), sugeridos as materialized (
      select * from lugares where prioridad is not null
    ), muestra as (
      select * from sugeridos
      order by prioridad,contado_en nulls first,letra,cara,nivel,ranura,asignacion_id limit p_limite
    )
    select jsonb_build_object(
      'pendientes', (select count(*) from sugeridos),
      'lugares', coalesce((
        select jsonb_agg(jsonb_build_object(
          'asignacion_id',s.asignacion_id,'codigo',s.codigo,'nombre',p.nombre,
          'imagen_miniatura_url',p.imagen_miniatura_url,'contado_en',s.contado_en,
          'motivo',case s.prioridad when 0 then 'sin_conteo' when 1 then 'movimientos' else 'antiguo' end
        ) order by s.prioridad,s.contado_en nulls first,s.letra,s.cara,s.nivel,s.ranura,s.asignacion_id)
        from muestra s join public.producto p on p.id=s.producto_id
      ),'[]'::jsonb)
    )
  );
end $$;
revoke all on function public.tienda_conteo_hoy(int) from anon, public;
grant execute on function public.tienda_conteo_hoy(int) to authenticated, service_role;

-- Conserva la firma. Corrige la referencia ambigua entre la variable x y el alias.
create or replace function public.tienda_conteo_ciclico_enviar(p_id bigint,p_productos jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare c public.tienda_conteo_ciclico; x jsonb;
begin
 select * into c from public.tienda_conteo_ciclico where id=p_id and estado='TOMADO' and tomado_por=auth.uid() for update;
 if not found then raise exception 'Conteo no disponible.'; end if;
 if p_productos is null or jsonb_typeof(p_productos)<>'array' then raise exception 'Capturas requeridas.'; end if;
 if jsonb_array_length(p_productos)<>jsonb_array_length(c.productos) or
 (select count(distinct salida->>'asignacion_id') from jsonb_array_elements(p_productos) salida)<>jsonb_array_length(c.productos)
 or exists(select 1 from jsonb_array_elements(c.productos) a where not exists(select 1 from jsonb_array_elements(p_productos)b where a->>'asignacion_id'=b->>'asignacion_id')) then raise exception 'Cuenta cada ranura una sola vez.'; end if;
 for x in select * from jsonb_array_elements(p_productos) loop
 if not exists(select 1 from public.exhibicion_producto e join public.exhibicion_ranura r on r.id=e.ranura_id where e.id=(x->>'asignacion_id')::bigint and r.mueble_id=c.mueble_id) then raise exception 'Mapa cambió; toma un nuevo conteo.'; end if;
 perform public.tienda_conteo_lugar_registrar((x->>'asignacion_id')::bigint,(x->>'cantidad')::numeric);
 end loop;
 update public.tienda_conteo_ciclico set estado='COMPLETADO',completado_en=now(),productos=p_productos where id=p_id;
end $$;
revoke all on function public.tienda_conteo_ciclico_enviar(bigint,jsonb) from anon, public;
grant execute on function public.tienda_conteo_ciclico_enviar(bigint,jsonb) to authenticated, service_role;
do $$
declare
  v_admin uuid;
  v_datos jsonb;
begin
  select id into strict v_admin from public.perfil
  where activo and rol='admin' and (sucursal_id is null or sucursal_id=gemelo.tienda_sucursal())
  order by id limit 1;
  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  v_datos := public.tienda_conteo_hoy(3);
  if jsonb_array_length(v_datos->'lugares')<>least(3,(v_datos->>'pendientes')::int) then
    raise exception 'El total de pendientes no coincide con la muestra';
  end if;
  raise exception 'ENSAYO OK · pendientes % · muestra %',v_datos->>'pendientes',jsonb_array_length(v_datos->'lugares');
end $$;
rollback;
