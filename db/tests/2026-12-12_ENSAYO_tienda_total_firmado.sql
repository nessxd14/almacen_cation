-- Ejecutar completo en copia SIN esta migración instalada. Ante el error final emitir ROLLBACK si el cliente se detiene.
BEGIN;
-- Opción A. No mueve stock ni crea PISO. Aplicar solamente tras ensayo en copia.
create or replace function gemelo.tienda_saldo(p_producto_id bigint)
returns numeric language sql stable set search_path=pg_catalog,public,pg_temp as $$
 select coalesce(sum(s.cantidad_base),0) from public.stock_actual s
 join public.ubicacion u on u.id=s.ubicacion_id
 where s.producto_id=p_producto_id and u.sucursal_id=2 and u.activo
$$;
revoke all on function gemelo.tienda_saldo(bigint) from public,anon;
grant execute on function gemelo.tienda_saldo(bigint) to authenticated,service_role;
-- El encabezado global no pretende representar un movimiento en SALÓN.
alter table public.gemelo_conteo alter column ubicacion_id drop not null;
alter table public.gemelo_conteo add column alcance text not null default 'UBICACION'
 check (alcance in ('UBICACION','TIENDA'));
create table public.tienda_conteo_detalle (
 conteo_id bigint not null references public.gemelo_conteo(id),
 ubicacion_id bigint not null references public.ubicacion(id),
 saldo_antes numeric not null, saldo_final numeric not null,
 kardex_id bigint references public.kardex_transacciones(id),
 primary key(conteo_id,ubicacion_id)
);
alter table public.tienda_conteo_detalle enable row level security;
revoke all on public.tienda_conteo_detalle from public,anon,authenticated;
grant select on public.tienda_conteo_detalle to authenticated;
grant all on public.tienda_conteo_detalle to service_role;
create policy tienda_conteo_detalle_lectura on public.tienda_conteo_detalle for select to authenticated
 using (public.app_rol_actual()=any(array['admin','gerente','almacenero','reponedor']));

create or replace function public.tienda_conteo_registrar(p_producto_id bigint,p_contado_base numeric,p_saldo_esperado numeric default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v_sistema numeric; v_delta numeric; v_id bigint; v_k bigint; r record; v_final numeric;
 v_resultado text;
begin
 perform gemelo.tienda_exigir_operacion();
 if p_contado_base is null or not(p_contado_base>=0 and p_contado_base<'Infinity'::numeric) then
 raise exception 'Indica una cantidad contada válida.' using errcode='22023'; end if;
 -- Los advisory locks serializan únicamente escritores que usan este convenio.
 -- Las filas ausentes solo tienen advisory lock; FOR UPDATE no bloquea huecos.
 for r in select id from public.ubicacion where sucursal_id=2 and activo order by id loop
   perform gemelo.bloquear(p_producto_id,r.id);
 end loop;
 perform 1 from public.stock_actual s
 where s.producto_id=p_producto_id and s.ubicacion_id in
   (select id from public.ubicacion where sucursal_id=2 and activo)
 order by s.ubicacion_id for update;
 if not exists(select 1 from public.ubicacion where id=27 and sucursal_id=2 and activo) then
 raise exception 'SALÓN 27 no está activo en Tienda'; end if;
 if not exists(select 1 from public.producto where id=p_producto_id) then raise exception 'Ese producto no existe'; end if;
 v_sistema:=gemelo.tienda_saldo(p_producto_id);
 if p_saldo_esperado is not null and p_saldo_esperado is distinct from v_sistema then
 raise exception 'TIENDA_CAMBIO: El stock cambió.'; end if;
 v_delta:=p_contado_base-v_sistema;
 v_resultado:=case when v_delta=0 then 'CORRECTO' else 'AJUSTE' end;
 insert into public.gemelo_conteo(producto_id,ubicacion_id,cantidad_sistema_base,cantidad_contada_base,resultado,kardex_id,usuario,alcance,creado_en)
 values(p_producto_id,null,v_sistema,p_contado_base,v_resultado,null,public.app_usuario(null),'TIENDA',clock_timestamp()) returning id into v_id;
 for r in select u.id,gemelo.saldo(p_producto_id,u.id) saldo from public.ubicacion u
 where u.sucursal_id=2 and u.activo
 order by case u.id when 27 then 0 when 63 then 1 when 64 then 2 when 65 then 3 when 66 then 4 else 5 end,u.id loop
 v_final:=r.saldo; v_k:=null;
 if v_delta>0 and r.id=27 then v_final:=r.saldo+v_delta; v_delta:=0;
 elsif v_delta<0 and r.saldo>0 then
 v_final:=greatest(0,r.saldo+v_delta); v_delta:=v_delta+(r.saldo-v_final);
 end if;
 if v_final<>r.saldo then
 -- Delta firmado: admite saldo final negativo sin ampliar registrar_ajuste.
 insert into public.kardex_transacciones
   (producto_id,ubicacion_id,cantidad,tipo_movimiento,referencia,motivo,fecha_efectiva,creado_por)
 values(p_producto_id,r.id,v_final-r.saldo,'AJUSTE','GEMELO TIENDA','Conteo Total Tienda',
   current_date,public.app_usuario(null)) returning id into v_k;
 end if;
 insert into public.tienda_conteo_detalle values(v_id,r.id,r.saldo,v_final,v_k);
 end loop;
 if v_delta<>0 or gemelo.tienda_saldo(p_producto_id)<>p_contado_base then raise exception 'Reparto incompleto'; end if;
 return jsonb_build_object('resultado',v_resultado,'sistema',v_sistema,'contado',p_contado_base,'kardex_id',null,'conteo_id',v_id);
end $$;

alter function public.tienda_conteo_registrar(bigint,numeric,numeric) owner to postgres;
revoke all on function public.tienda_conteo_registrar(bigint,numeric,numeric) from public,anon;
grant execute on function public.tienda_conteo_registrar(bigint,numeric,numeric) to authenticated,service_role;
create or replace function public.tienda_gemelo()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_tienda bigint := gemelo.tienda_sucursal();
  v_central bigint := (gemelo.por_ubicar()).sucursal_id;
  v_piso bigint := 27;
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
           gemelo.tienda_saldo(p.id) as stock_tienda,
           (select ps.stock_min from public.producto_sucursal ps
             where ps.producto_id = p.id and ps.sucursal_id = v_tienda) as minimo,
           coalesce((select sum(greatest(s.cantidad_base, 0)) from public.stock_actual s
             join public.ubicacion u on u.id = s.ubicacion_id
             where s.producto_id = p.id and u.sucursal_id = v_central and u.activo and not u.excluye_disponible), 0)
             as stock_almacen,
           (select max(c.creado_en) from public.gemelo_conteo c where c.producto_id=p.id and c.alcance='TIENDA') as ultimo_conteo_en,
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
      from (
        select sa.producto_id, sum(sa.cantidad_base) cantidad_base
        from public.stock_actual sa join public.ubicacion u on u.id=sa.ubicacion_id
        where u.sucursal_id=2 and u.activo
        group by sa.producto_id having sum(sa.cantidad_base)<>0
      ) s join public.producto p on p.id=s.producto_id
      where not exists (select 1 from exhibidos e where e.producto_id=s.producto_id)), '[]'::jsonb)
  ) into v_resultado;
  return v_resultado;
end $$;
revoke all on function public.tienda_gemelo() from public,anon;
grant execute on function public.tienda_gemelo() to authenticated,service_role;
create or replace function public.tienda_por_validar(p_limite int default 100, p_offset int default 0)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_tienda bigint := gemelo.tienda_sucursal(); v_piso bigint := 27; v jsonb; v_total bigint;
begin
  perform gemelo.tienda_exigir(array['admin', 'gerente', 'almacenero', 'reponedor'], 'No tienes acceso a reportes de tienda.', false);
  with stock as materialized (
    select s.producto_id, sum(s.cantidad_base) cantidad from public.stock_actual s where s.ubicacion_id in (select id from public.ubicacion where sucursal_id=2 and activo) group by s.producto_id
  ), colocados as materialized (select distinct producto_id from public.exhibicion_producto)
  select count(*) into v_total from stock s join public.producto p on p.id = s.producto_id
    where s.cantidad > 0 and not exists (select 1 from colocados c where c.producto_id = p.id);
  with stock as materialized (
    select s.producto_id, sum(s.cantidad_base) cantidad from public.stock_actual s where s.ubicacion_id in (select id from public.ubicacion where sucursal_id=2 and activo) group by s.producto_id
  ), colocados as materialized (select distinct producto_id from public.exhibicion_producto)
  select coalesce(jsonb_agg(to_jsonb(x) order by x.cantidad desc, x.nombre, x.producto_id), '[]'::jsonb) into v
  from (select p.id as producto_id, p.nombre, p.sku_interno as sku, s.cantidad, pendiente.id as reporte_pendiente_id
    from stock s join public.producto p on p.id = s.producto_id
    left join lateral (select er.id from public.exhibicion_reporte er where er.producto_id = p.id and er.estado = 'Pendiente' limit 1) pendiente on true
    where s.cantidad > 0 and not exists (select 1 from colocados c where c.producto_id = p.id)
    order by s.cantidad desc, p.nombre, p.id limit greatest(1, least(coalesce(p_limite, 100), 200)) offset greatest(0, coalesce(p_offset, 0))) x;
  return jsonb_build_object('items', v, 'total', v_total);
end $$;
revoke all on function public.tienda_por_validar(int,int) from public,anon;
grant execute on function public.tienda_por_validar(int,int) to authenticated,service_role;
create or replace function public.tienda_tareas_materializar()
returns integer language plpgsql security definer
set search_path = pg_catalog, public, gemelo, pg_temp as $$
declare v_tienda bigint := gemelo.tienda_sucursal(); v_piso bigint := 27; v_n integer; v_default integer;
begin
  perform gemelo.tienda_exigir(array['admin','gerente','almacenero','reponedor'], 'No tienes acceso a las tareas de Tienda.', false);
  perform public.tienda_tareas_liberar_vencidas();
  select umbral_base_default into v_default from public.tarea_reposicion_config where id=true;
  -- Una sesión de conteo resuelta cierra la diferencia enlazada; no se aplica
  -- ningún ajuste desde esta tarea.

  update public.tarea_reposicion_tienda t set estado=case when gemelo.tienda_saldo(t.producto_id) >= t.umbral
      then 'REPUESTA' else 'OBSOLETA' end,resuelta_en=now()
  where t.estado='PEDIDA' and t.solicitud_traslado_id is not null
    and not exists(select 1 from public.solicitud_traslado s where s.id=t.solicitud_traslado_id and s.estado::text in ('SOLICITADO','EN_TRANSITO'));
  -- Cierra tareas abiertas si el ledger se recuperó sobre el umbral actual.
  update public.tarea_reposicion_tienda t set estado='OBSOLETA', resuelta_en=now()
  where t.estado in ('DISPONIBLE','TOMADA','CONFIRMADO') and (not exists (
    select 1 from public.exhibicion_producto ep where ep.producto_id=t.producto_id) or
    gemelo.tienda_saldo(t.producto_id) >= coalesce((select ps.stock_min from public.producto_sucursal ps where ps.producto_id=t.producto_id and ps.sucursal_id=v_tienda and ps.stock_min>0),
      greatest(v_default,coalesce((select pr.factor_unidad_base from public.presentacion pr where pr.producto_id=t.producto_id and pr.activo order by pr.factor_unidad_base desc,pr.id limit 1),1))));
  insert into public.tarea_reposicion_tienda(producto_id,umbral,umbral_origen,presentacion_nombre,presentacion_factor)
  select distinct ep.producto_id,calc.umbral,calc.origen,pr.nombre,coalesce(pr.factor_unidad_base,1)
  from public.exhibicion_producto ep
  left join public.producto_sucursal ps on ps.producto_id=ep.producto_id and ps.sucursal_id=v_tienda
  left join lateral (select p.nombre,p.factor_unidad_base from public.presentacion p where p.producto_id=ep.producto_id and p.activo order by p.factor_unidad_base desc,p.id limit 1) pr on true
  cross join lateral (select case when ps.stock_min>0 then ps.stock_min else greatest(v_default,coalesce(pr.factor_unidad_base,1)) end umbral,
    case when ps.stock_min>0 then 'mínimo configurado' else 'por presentación: '||coalesce(pr.nombre,'base') end origen) calc
  where gemelo.tienda_saldo(ep.producto_id) < calc.umbral
    and not exists(select 1 from public.tarea_reposicion_tienda t where t.producto_id=ep.producto_id and t.estado in ('DISPONIBLE','TOMADA','CONFIRMADO','PEDIDA','DIFERENCIA'))
    and not exists(select 1 from public.tarea_reposicion_tienda t where t.producto_id=ep.producto_id and t.estado='OBSOLETA'
      and (t.revisada_por is not null or t.conteo_sesion_id is not null) and t.stock_sistema=gemelo.tienda_saldo(ep.producto_id))
    and not exists(select 1 from public.solicitud_traslado s join public.solicitud_traslado_linea l on l.solicitud_id=s.id
      where s.sucursal_destino_id=v_tienda and s.estado::text in ('SOLICITADO','EN_TRANSITO')
        and l.estado::text in ('POR_DESPACHAR','DESPACHADA') and l.producto_id=ep.producto_id)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.tienda_tareas_materializar() from public,anon;
grant execute on function public.tienda_tareas_materializar() to authenticated,service_role;
create or replace function public.tienda_tareas_listar_base_20261210()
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
      27 as piso_id,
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
    left join lateral (select gemelo.tienda_saldo(t.producto_id) stock_tienda) st on true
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
  from (select distinct ep.producto_id,gemelo.tienda_saldo(ep.producto_id) stock_tienda,
      case when ps.stock_min>0 then ps.stock_min else greatest(v_default,coalesce(pr.factor_unidad_base,1)) end umbral
    from public.exhibicion_producto ep left join public.producto_sucursal ps on ps.producto_id=ep.producto_id and ps.sucursal_id=gemelo.tienda_sucursal()
    left join lateral (select p.factor_unidad_base from public.presentacion p where p.producto_id=ep.producto_id and p.activo order by p.factor_unidad_base desc,p.id limit 1) pr on true) d;
  return jsonb_build_object('tareas',v_result,'reposiciones_abiertas',v_traslados,'indicadores',v_indicadores,
    'sucursal_tienda_id',gemelo.tienda_sucursal(),'piso_id',27);
end $$;
revoke all on function public.tienda_tareas_listar_base_20261210() from public,anon;
grant execute on function public.tienda_tareas_listar_base_20261210() to authenticated,service_role;
create or replace function public.tienda_tarea_vincular_conteo(p_tarea_id bigint,p_sesion_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, gemelo, inventario_control, pg_temp as $$
begin
  perform gemelo.tienda_exigir(array['admin','gerente','almacenero'], 'Solo supervisores pueden revisar diferencias.', false);
  raise exception 'Una sesión por ubicación no resuelve diferencias de Total Tienda. Use tienda_tarea_diferencia_resolver.' using errcode='22023';
end $$;
revoke all on function public.tienda_tarea_vincular_conteo(bigint,bigint) from public,anon;
grant execute on function public.tienda_tarea_vincular_conteo(bigint,bigint) to authenticated,service_role;
create or replace function public.tienda_tarea_contar(p_tarea_id bigint, p_cantidad integer)
returns text language plpgsql security definer
set search_path = pg_catalog, public, gemelo, pg_temp as $$
declare v_t public.tarea_reposicion_tienda%rowtype; v_stock numeric; v_piso bigint := 27;
begin
  perform gemelo.tienda_exigir(array['reponedor'], 'Solo reponedores pueden contar tareas.', true);
  perform public.tienda_tareas_materializar();
  if p_cantidad is null or p_cantidad < 0 then raise exception 'La cantidad debe ser un entero igual o mayor que cero.' using errcode='22023'; end if;
  select * into v_t from public.tarea_reposicion_tienda where id=p_tarea_id for update;
  if not found or v_t.estado <> 'TOMADA' or v_t.tomada_por <> auth.uid() then raise exception 'Toma la tarea antes de contarla.' using errcode='42501'; end if;
  v_stock := gemelo.tienda_saldo(v_t.producto_id);
  update public.tarea_reposicion_tienda set cantidad_contada=p_cantidad, stock_sistema=v_stock, reportada_en=now(), ultima_actividad_en=now(),
    estado=case when p_cantidad <= v_stock then 'CONFIRMADO' else 'DIFERENCIA' end,
    resuelta_en=case when p_cantidad > v_stock then now() else null end
  where id=p_tarea_id;
  return case when p_cantidad <= v_stock then 'confirmado' else 'diferencia' end;
end $$;
revoke all on function public.tienda_tarea_contar(bigint,integer) from public,anon;
grant execute on function public.tienda_tarea_contar(bigint,integer) to authenticated,service_role;
create or replace function public.tienda_reportar_no_hay(p_producto bigint)
returns bigint language plpgsql security definer
set search_path=pg_catalog, public, gemelo, pg_temp as $$
declare
  tid bigint;
  v_piso bigint:=27;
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
          where id=true)), 'reporte reponedor', gemelo.tienda_saldo(p_producto), 'DISPONIBLE') returning id into
    tid;
  end if;
  return tid;
end $$;
revoke all on function public.tienda_reportar_no_hay(bigint) from public,anon;
grant execute on function public.tienda_reportar_no_hay(bigint) to authenticated,service_role;
create or replace function public.tienda_conteo_ciclico_enviar(p_id bigint, p_productos jsonb)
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

  update public.tienda_conteo_ciclico set productos=p_productos, estado='COMPLETADO',
  completado_en=now()
  where id=p_id;
end $$;
revoke all on function public.tienda_conteo_ciclico_enviar(bigint,jsonb) from public,anon;
grant execute on function public.tienda_conteo_ciclico_enviar(bigint,jsonb) to authenticated,service_role;

notify pgrst, 'reload schema';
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
    select jsonb_agg(jsonb_build_object('producto_id', p.id, 'nombre', p.nombre, 'sku', p.sku_interno,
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
        where z.sucursal_id=gemelo.tienda_sucursal() and exists(
          select 1
          from public.tienda_asignacion a
          left join public.tienda_sector_mueble sm on sm.sector_id=a.sector_id
          where a.reponedor_id=who and a.fecha=(now() at time zone 'America/La_Paz')::date and
          a.turno=public.tienda_turno_actual() and (a.mueble_id=m.id or sm.mueble_id=m.id));
        return jsonb_build_object('turno', public.tienda_turno_actual(), 'muebles', j);
end $$;
revoke all on function public.tienda_mi_mueble() from public,anon;
grant execute on function public.tienda_mi_mueble() to authenticated,service_role;
DO $ensayo$
declare actor uuid; p bigint; antes numeric; resultado jsonb; despues numeric; detalles bigint;
begin
 select id into actor from public.perfil where rol='reponedor' and activo
 and (sucursal_id is null or sucursal_id=2) order by id limit 1;
 if actor is null then raise exception 'ENSAYO: falta actor reponedor activo de Tienda'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 perform set_config('request.jwt.claim.sub',actor::text,true);
 select sa.producto_id into p from public.stock_actual sa join public.ubicacion u on u.id=sa.ubicacion_id
 where u.id=27 and u.sucursal_id=2 and u.activo and sa.cantidad_base<0
 order by sa.producto_id limit 1;
 if p is null then raise exception 'ENSAYO: falta producto negativo en SALÓN 27'; end if;
 antes:=gemelo.tienda_saldo(p);
 -- Incrementa en uno el total (o hasta cero si era negativo): ajusta SALÓN negativo.
 resultado:=public.tienda_conteo_registrar(p,greatest(0,antes+1),antes);
 despues:=gemelo.tienda_saldo(p);
 select count(*) into detalles from public.tienda_conteo_detalle where conteo_id=(resultado->>'conteo_id')::bigint;
 if despues<>greatest(0,antes+1) or detalles=0 then raise exception 'ENSAYO: comprobación fallida'; end if;
 raise exception 'ENSAYO OK (rollback intencional): reponedor %, producto negativo %, antes %, después %, detalle %, resultado %',actor,p,antes,despues,detalles,resultado;
end $ensayo$;
ROLLBACK;
