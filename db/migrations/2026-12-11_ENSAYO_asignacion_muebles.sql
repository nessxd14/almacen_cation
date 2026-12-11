-- Búsqueda manual de UUID antes del ensayo (solo lectura):
-- select id, nombre, rol from public.perfil
-- where activo and rol in ('reponedor','almacenero','gerente') order by rol,nombre;
-- select s.id, s.nombre, m.id as mueble_id, m.letra, ep.producto_id, p.nombre as producto
-- from public.sucursal s join public.almacen_zona z on z.sucursal_id=s.id
-- join public.mueble m on m.zona_id=z.id join public.exhibicion_ranura r on r.mueble_id=m.id
-- join public.exhibicion_producto ep on ep.ranura_id=r.id join public.producto p on p.id=ep.producto_id
-- where s.nombre='Tienda' order by m.letra,p.nombre;
--
-- ENSAYO transaccional para SQL Editor. Ejecutar después de la migración 2026-12-11.
-- El RAISE EXCEPTION final es intencional: revierte todos los cambios de este bloque.
do $ensayo_asignacion_muebles$
declare
  v_reponedor uuid;
  v_otro_reponedor uuid := gen_random_uuid();
  v_supervisor uuid;
  v_tienda bigint;
  v_fecha date := (now() at time zone 'America/La_Paz')::date;
  v_turno text := public.tienda_turno_actual();
  v_sector bigint;
  v_mueble bigint;
  v_producto bigint;
  v_tarea bigint;
  v_conteo bigint;
  v_ciclo date;
  v_frecuencia integer;
  v_stock_antes jsonb;
  v_stock_despues jsonb;
  v_kardex_antes bigint;
  v_kardex_despues bigint;
  v_resultado jsonb;
  v_productos jsonb;
  v_ok text[] := array[]::text[];
  v_fallas text[] := array[]::text[];
  v_error text;
begin
  select p.id into v_reponedor from public.perfil p
  where p.activo and p.rol='reponedor' order by p.nombre limit 1;
  if v_reponedor is null then raise exception 'ENSAYO FALLA: crea un perfil activo con rol reponedor.'; end if;
  select p.id into v_supervisor from public.perfil p
  where p.activo and p.rol in ('almacenero','gerente')
  order by case p.rol when 'almacenero' then 1 else 2 end, p.nombre limit 1;
  if v_supervisor is null then raise exception 'ENSAYO FALLA: crea un perfil activo almacenero o gerente.'; end if;
  select s.id into v_tienda from public.sucursal s where s.nombre='Tienda' order by s.id limit 1;
  if v_tienda is null then raise exception 'ENSAYO FALLA: crea una sucursal llamada Tienda.'; end if;
  select m.id, ep.producto_id into v_mueble, v_producto from public.exhibicion_producto ep
  join public.exhibicion_ranura r on r.id=ep.ranura_id
  join public.mueble m on m.id=r.mueble_id
  join public.almacen_zona z on z.id=m.zona_id
  join public.producto_sucursal ps on ps.producto_id=ep.producto_id and ps.sucursal_id=v_tienda
  where z.sucursal_id=v_tienda
    and gemelo.saldo(ep.producto_id,(gemelo.tienda_piso()).id) <
      case when ps.stock_min>0 then ps.stock_min else
        greatest((select umbral_base_default from public.tarea_reposicion_config where id=true),1) end
  order by m.letra,ep.producto_id limit 1;
  if v_mueble is null then
    if not exists(select 1 from public.mueble m join public.almacen_zona z on z.id=m.zona_id where z.sucursal_id=v_tienda) then
      raise exception 'ENSAYO FALLA: crea al menos un mueble en la sucursal Tienda.';
    elsif not exists(select 1 from public.exhibicion_producto ep join public.exhibicion_ranura r on r.id=ep.ranura_id
      join public.mueble m on m.id=r.mueble_id join public.almacen_zona z on z.id=m.zona_id where z.sucursal_id=v_tienda) then
      raise exception 'ENSAYO FALLA: exhibe al menos un producto en un mueble de Tienda.';
    elsif not exists(select 1 from public.exhibicion_producto ep join public.exhibicion_ranura r on r.id=ep.ranura_id
      join public.mueble m on m.id=r.mueble_id join public.almacen_zona z on z.id=m.zona_id
      join public.producto_sucursal ps on ps.producto_id=ep.producto_id and ps.sucursal_id=v_tienda where z.sucursal_id=v_tienda) then
      raise exception 'ENSAYO FALLA: crea la fila producto_sucursal para algún producto exhibido en Tienda.';
    else
      raise exception 'ENSAYO FALLA: baja el stock PISO de un producto exhibido en Tienda por debajo de su mínimo para materializar una tarea.';
    end if;
  end if;
  if v_turno is null then raise exception 'ENSAYO FALLA: ejecútalo durante un turno Tienda (07:30-12:30 o 14:30-21:30, hora Bolivia).'; end if;
  select to_jsonb(coalesce(sum(s.cantidad_base),0)) into v_stock_antes from public.stock_actual s;
  select count(*) into v_kardex_antes from public.kardex_transacciones;
  perform set_config('request.jwt.claim.sub', v_supervisor::text, true);
  insert into auth.users(id) values(v_otro_reponedor);
  insert into public.perfil(id,nombre,rol,sucursal_id,activo)
  select v_otro_reponedor,'ENSAYO no asignado','reponedor',id,true from public.sucursal where nombre='Tienda' limit 1;
  begin
    v_sector := public.tienda_sector_guardar(null,'ENSAYO asignación '||txid_current(),array[v_mueble]);
    v_ok := array_append(v_ok,'sector creado');
  exception when others then v_fallas := array_append(v_fallas,'sector: '||sqlerrm); end;
  begin
    perform public.tienda_asignacion_guardar(v_reponedor,v_fecha,v_turno,v_sector,null);
    perform public.tienda_asignacion_plantilla_guardar(extract(dow from v_fecha)::smallint,v_turno,v_reponedor,v_sector,null);
    perform public.tienda_asignacion_plantilla_aplicar(v_fecha,v_turno);
    v_ok := array_append(v_ok,'turno asignado y plantilla aplicada');
  exception when others then v_fallas := array_append(v_fallas,'asignación/plantilla: '||sqlerrm); end;
  begin
    perform set_config('request.jwt.claim.sub',v_reponedor::text,true);
    v_resultado := public.tienda_mi_mueble();
    if not exists(select 1 from jsonb_array_elements(v_resultado->'muebles') x where (x->>'mueble_id')::bigint=v_mueble) then
      raise exception 'Mi mueble no incluyó el mueble asignado';
    end if;
    v_ok := array_append(v_ok,'tienda_mi_mueble visible');
  exception when others then v_fallas := array_append(v_fallas,'Mi mueble: '||sqlerrm); end;
  begin
    perform public.tienda_tareas_materializar();
    select t.id into v_tarea from public.tarea_reposicion_tienda t
    where t.producto_id=v_producto and t.estado='DISPONIBLE' order by t.id desc limit 1;
    if v_tarea is null then raise exception 'no se materializó tarea para producto %',v_producto; end if;
    perform set_config('request.jwt.claim.sub',v_reponedor::text,true);
    v_resultado := public.tienda_tareas_listar();
    if not exists(select 1 from jsonb_array_elements(v_resultado->'tareas') x where (x->>'id')::bigint=v_tarea) then
      raise exception 'el reponedor asignado no ve su tarea durante la reserva';
    end if;
    update public.tarea_reposicion_tienda set creada_en=now()-interval '16 minutes' where id=v_tarea;
    perform set_config('request.jwt.claim.sub',v_otro_reponedor::text,true);
    v_resultado := public.tienda_tareas_listar();
    if not exists(select 1 from jsonb_array_elements(v_resultado->'tareas') x where (x->>'id')::bigint=v_tarea) then
      raise exception 'el reponedor no asignado no ve la tarea después de la ventana pool';
    end if;
    v_ok := array_append(v_ok,'ruteo asignado y pool a los 15 minutos');
  exception when others then v_fallas := array_append(v_fallas,'ruteo de tareas: '||sqlerrm); end;
  begin
    perform set_config('request.jwt.claim.sub',v_supervisor::text,true);
    select frecuencia_conteo_dias into v_frecuencia from public.tarea_reposicion_config where id=true;
    v_ciclo := v_fecha + ((v_frecuencia-((v_fecha-date '2000-01-03')%v_frecuencia))%v_frecuencia);
    perform public.tienda_asignacion_guardar(v_reponedor,v_ciclo,v_turno,v_sector,null);
    perform public.tienda_conteos_ciclicos_materializar(v_ciclo,v_turno);
    select c.id into v_conteo from public.tienda_conteo_ciclico c
    where c.mueble_id=v_mueble and c.ciclo_fecha=v_ciclo and c.turno=v_turno;
    if v_conteo is null then raise exception 'no se materializó el conteo cíclico'; end if;
    perform set_config('request.jwt.claim.sub',v_reponedor::text,true);
    perform public.tienda_conteo_ciclico_tomar(v_conteo);
    select coalesce(jsonb_agg(jsonb_build_object('producto_id',ep.producto_id,
      'cantidad',floor(gemelo.saldo(ep.producto_id,(gemelo.tienda_piso()).id))) order by ep.producto_id),'[]'::jsonb)
      into v_productos
    from (select distinct ep.producto_id from public.exhibicion_producto ep
      join public.exhibicion_ranura r on r.id=ep.ranura_id where r.mueble_id=v_mueble) ep;
    perform public.tienda_conteo_ciclico_enviar(v_conteo,v_productos);
    if (select estado from public.tienda_conteo_ciclico where id=v_conteo)<>'COMPLETADO' then
      raise exception 'el conteo no terminó como COMPLETADO';
    end if;
    v_ok := array_append(v_ok,'conteo cíclico materializado, tomado y enviado');
  exception when others then v_fallas := array_append(v_fallas,'conteo cíclico: '||sqlerrm); end;
  begin
    perform set_config('request.jwt.claim.sub',v_supervisor::text,true);
    perform public.tienda_reponedor_indicadores(v_fecha,v_fecha);
    v_ok := array_append(v_ok,'indicadores consultados por supervisión');
  exception when others then v_fallas := array_append(v_fallas,'indicadores: '||sqlerrm); end;
  select to_jsonb(coalesce(sum(s.cantidad_base),0)) into v_stock_despues from public.stock_actual s;
  select count(*) into v_kardex_despues from public.kardex_transacciones;
  if v_stock_despues=v_stock_antes then v_ok:=array_append(v_ok,'stock_actual sin cambios');
  else v_fallas:=array_append(v_fallas,'stock_actual cambió'); end if;
  if v_kardex_despues=v_kardex_antes then v_ok:=array_append(v_ok,'Kardex sin cambios');
  else v_fallas:=array_append(v_fallas,'Kardex cambió'); end if;
  raise exception 'ENSAYO asignación muebles | %',
    array_to_string(array(select 'OK: '||x from unnest(v_ok) x)||
      array(select 'FALLA: '||x from unnest(v_fallas) x), ' | ');
end $ensayo_asignacion_muebles$;
