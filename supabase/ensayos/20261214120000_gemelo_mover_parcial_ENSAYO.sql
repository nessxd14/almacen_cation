-- Ensayo en un laboratorio con el esquema de Almacén. No persiste cambios.
begin;
-- Traslada parte del saldo o asigna el destino sin mover existencias.
-- Requiere 2026-12-08_gemelo_mejoras.sql. Conserva el movimiento completo vigente.
create function public.gemelo_mover_parcial(
  p_producto_id bigint, p_origen bigint, p_destino bigint, p_cantidad_base numeric, p_saldo_esperado numeric
) returns void language plpgsql security definer
set search_path=pg_catalog,pg_temp as $$
declare
  v_sucursal bigint;
  v_destino record;
  v_saldo numeric;
begin
  perform gemelo.exigir_operacion();
  if p_producto_id is null or p_origen is null or p_destino is null or p_origen=p_destino then
    raise exception 'Elige dos ranuras distintas' using errcode='22023';
  end if;
  v_sucursal := (gemelo.por_ubicar()).sucursal_id;
  -- Mantener vigentes las ranuras mientras se valida y se registra el traslado.
  perform 1 from public.ubicacion where id in (p_origen,p_destino) order by id for share;
  if (select count(*) from public.ubicacion u join public.mueble m on m.id=u.mueble_id
      join public.almacen_zona z on z.id=m.zona_id
      where u.id in (p_origen,p_destino) and u.activo
        and u.sucursal_id=v_sucursal and z.sucursal_id=v_sucursal)<>2 then
    raise exception 'Las dos ranuras deben estar vigentes en Almacén Central' using errcode='22023';
  end if;
  select * into v_destino from gemelo.ranura(p_destino);
  perform gemelo.exigir_libre(p_destino);
  perform gemelo.bloquear(p_producto_id,p_origen,p_destino);
  if p_saldo_esperado is null then raise exception 'Saldo de origen requerido' using errcode='22023'; end if;
  perform gemelo.exigir_sin_cambios(p_producto_id,p_origen,p_saldo_esperado);
  v_saldo := gemelo.saldo(p_producto_id,p_origen);
  if p_cantidad_base is null or not (p_cantidad_base>=0 and p_cantidad_base<'Infinity'::numeric)
     or (p_cantidad_base>0 and p_cantidad_base>=v_saldo) then
    raise exception 'La cantidad parcial debe ser menor que el saldo de origen' using errcode='22023';
  end if;
  if v_saldo=0 and not exists (
    select 1 from public.producto_ubicacion where producto_id=p_producto_id and ubicacion_id=p_origen
  ) then
    raise exception 'Esa caja ya no está en la ranura de origen. Actualiza el plano.' using errcode='P0002';
  end if;
  perform gemelo.trasladar(p_producto_id,p_origen,p_destino,p_cantidad_base,
    'GEMELO ' || v_destino.zona || ' · ' || v_destino.codigo);
  perform gemelo.asignar(p_producto_id,p_destino,false);
  if p_cantidad_base=0 then
    perform gemelo.anotar(p_destino,p_producto_id,'ASIGNACION');
  end if;
end $$;
revoke all on function public.gemelo_mover_parcial(bigint,bigint,bigint,numeric,numeric) from anon, public;
grant execute on function public.gemelo_mover_parcial(bigint,bigint,bigint,numeric,numeric) to authenticated, service_role;

do $$
declare
  v_admin uuid;
  v_zona bigint;
  v_mueble bigint;
  v_origen bigint;
  v_destino bigint;
  v_producto bigint;
  v_kardex bigint;
begin
  select id into strict v_admin from public.perfil
    where activo and rol='admin' and (sucursal_id is null or sucursal_id=(gemelo.por_ubicar()).sucursal_id)
    order by id limit 1;
  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  select id into strict v_producto from public.producto order by id limit 1;
  v_zona:=public.gemelo_zona_crear('ENSAYO TRASLADO PARCIAL');
  v_mueble:=public.gemelo_mueble_crear(v_zona,'Ensayo',1,2);
  select min(id),max(id) into v_origen,v_destino from public.ubicacion where mueble_id=v_mueble;
  select count(*) into v_kardex from public.kardex_transacciones;
  perform gemelo.asignar(v_producto,v_origen,false);
  perform public.gemelo_mover_parcial(v_producto,v_origen,v_destino,0,0);
  if (select count(*) from public.producto_ubicacion
      where producto_id=v_producto and ubicacion_id in (v_origen,v_destino)) <> 2
     or v_kardex <> (select count(*) from public.kardex_transacciones) then
    raise exception 'La asignación no conservó el origen o alteró el kardex';
  end if;
  raise exception 'ENSAYO OK · origen y destino asignados · sin movimientos de kardex';
end $$;
rollback;
