begin;
create table public.tienda_conteo_mueble_revision (
 id bigint generated always as identity primary key, producto_id bigint not null,
 conteos bigint[] not null, sistema numeric not null, contado numeric not null,
 total_id bigint references public.gemelo_conteo(id), creado_en timestamptz not null default clock_timestamp(),
 unique(producto_id,conteos)
);
alter table public.tienda_conteo_mueble_revision enable row level security;
revoke all on public.tienda_conteo_mueble_revision from public,anon,authenticated;
revoke all on sequence public.tienda_conteo_mueble_revision_id_seq from public,anon,authenticated;
create function public.tienda_conteo_mueble_revisar(p_producto bigint,p_revision bigint default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare ls jsonb; ids bigint[]; suma numeric; saldo numeric; rev public.tienda_conteo_mueble_revision; resultado jsonb; r record;
begin
 perform gemelo.tienda_exigir(array['admin','reponedor'],'Sin permiso para contar.',true);
 -- Serializa revisiones y capturas del producto; no añade convenios a ventas.
 perform pg_advisory_xact_lock(71212,p_producto::integer);
 lock table public.exhibicion_producto in share mode;
 ls:=public.tienda_conteo_lugares(p_producto);
 if not exists(select 1 from jsonb_array_elements(ls) x where (x->>'puede_contar')::boolean) then
 raise exception 'Mueble fuera de tu asignación.' using errcode='42501'; end if;
 select array_agg((x->>'conteo_id')::bigint order by (x->>'asignacion_id')::bigint),sum((x->>'cantidad')::numeric)
 into ids,suma from jsonb_array_elements(ls) x;
 select * into rev from public.tienda_conteo_mueble_revision where producto_id=p_producto and conteos=ids;
 if rev.total_id is not null then return jsonb_build_object('estado','CONFIRMADO','contado',rev.contado,'revision',rev.id); end if;
 if exists(select 1 from jsonb_array_elements(ls) x where x->>'conteo_id' is null) then
 return jsonb_build_object('estado','INCOMPLETO','mensaje','Faltan lugares por contar. Nunca se ajusta una suma parcial.'); end if;
 if exists(select 1 from jsonb_array_elements(ls) x where ((x->>'contado_en')::timestamptz at time zone 'America/La_Paz')::date<>(clock_timestamp() at time zone 'America/La_Paz')::date) then
 return jsonb_build_object('estado','INCOMPLETO','mensaje','Recontar los lugares que no son de hoy (Bolivia).'); end if;
 for r in select id from public.ubicacion where sucursal_id=2 and activo order by id loop perform gemelo.bloquear(p_producto,r.id); end loop;
 perform 1 from public.stock_actual where producto_id=p_producto and ubicacion_id in(select id from public.ubicacion where sucursal_id=2 and activo) order by ubicacion_id for update;
 saldo:=gemelo.tienda_saldo(p_producto);
 if exists(select 1 from public.kardex_transacciones k join public.ubicacion u on u.id=k.ubicacion_id
 where k.producto_id=p_producto and u.sucursal_id=2 and k.creado_en>(select min((x->>'contado_en')::timestamptz) from jsonb_array_elements(ls)x)) then
 return jsonb_build_object('estado','INCOMPLETO','sistema',saldo,'contado',suma,'mensaje','Hubo movimientos: recontar los lugares anteriores al último movimiento.'); end if;
 if p_revision is not null and (rev.id is distinct from p_revision or rev.sistema is distinct from saldo) then
 return jsonb_build_object('estado','CAMBIO','sistema',saldo,'contado',suma,'mensaje','El stock o los conteos cambiaron; revisa las cifras de nuevo.'); end if;
 insert into public.tienda_conteo_mueble_revision(producto_id,conteos,sistema,contado) values(p_producto,ids,saldo,suma)
 on conflict(producto_id,conteos) do update set sistema=excluded.sistema returning * into rev;
 if suma=saldo or p_revision is not null then
 resultado:=public.tienda_conteo_registrar(p_producto,suma,saldo);
 update public.tienda_conteo_mueble_revision set total_id=(resultado->>'conteo_id')::bigint where id=rev.id;
 return jsonb_build_object('estado','CONFIRMADO','contado',suma,'revision',rev.id);
 end if;
 return jsonb_build_object('estado','CONFIRMAR','sistema',saldo,'contado',suma,'revision',rev.id);
end $$;
revoke all on function public.tienda_conteo_mueble_revisar(bigint,bigint) from public,anon,authenticated;
grant execute on function public.tienda_conteo_mueble_revisar(bigint,bigint) to authenticated,service_role;
create or replace function public.tienda_conteo_lugar_registrar(p_asignacion bigint,p_cantidad numeric) returns bigint
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare e public.exhibicion_producto; r public.exhibicion_ranura; a public.tienda_conteo_lugar; v_id bigint;
begin
 perform gemelo.tienda_exigir(array['admin','reponedor'],'Solo admin o reponedor puede contar.',true);
 select * into e from public.exhibicion_producto where id=p_asignacion;
 perform pg_advisory_xact_lock(71212,e.producto_id::integer);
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
 perform public.tienda_conteo_mueble_revisar(e.producto_id);
 return v_id;
end $$;
revoke all on function public.tienda_conteo_lugar_registrar(bigint,numeric) from public,anon,authenticated;
grant execute on function public.tienda_conteo_lugar_registrar(bigint,numeric) to authenticated,service_role;
commit;
