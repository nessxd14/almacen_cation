-- Reportes «En tienda»: productos encontrados fuera de su exhibición registrada.
-- Depende de 2026-12-09_gemelo_tienda.sql (exhibicion_ranura/producto y gemelo.tienda_*).
-- APLICADA 2026-12-10 (verificada con 2026-12-10_VERIFICAR_gemelo_tienda_y_en_tienda.sql).
-- PASO 0, ensayo, laboratorio (VM) y producción.
--
-- El reporte y su aprobación no escriben stock_actual, Kardex ni ubicaciones.
-- La aprobación inserta en exhibicion_producto; el trigger existente actualiza exhibicion_version.
--
-- ── PASO 0 (solo lectura) ─────────────────────────────────────────────────────
-- select to_regclass('public.exhibicion_ranura'), to_regclass('public.exhibicion_producto'),
--        to_regclass('public.exhibicion_version');
-- select p.oid::regprocedure::text from pg_proc p where p.proname like 'tienda\_%';
-- select rol, activo, count(*) from public.perfil group by 1, 2 order by 1;
-- select to_regclass('public.exhibicion_reporte');
-- Resultado en producción: PENDIENTE (anotar antes de aplicar).

create table public.exhibicion_reporte (
  id bigint generated always as identity primary key,
  producto_id bigint not null references public.producto(id),
  ranura_id bigint references public.exhibicion_ranura(id),
  mueble_id bigint references public.mueble(id),
  cantidad_observada numeric check (cantidad_observada is null or cantidad_observada >= 0),
  nota text check (nota is null or char_length(nota) <= 500),
  estado text not null default 'Pendiente' check (estado in ('Pendiente', 'Aprobado', 'Rechazado')),
  motivo_rechazo text check (motivo_rechazo is null or char_length(motivo_rechazo) <= 500),
  reportado_por uuid not null references auth.users(id),
  reportado_en timestamptz not null default now(),
  resuelto_por uuid references auth.users(id),
  resuelto_en timestamptz,
  constraint exhibicion_reporte_lugar check (num_nonnulls(ranura_id, mueble_id) = 1),
  constraint exhibicion_reporte_resolucion check ((estado = 'Pendiente') = (resuelto_en is null) and (resuelto_en is null) = (resuelto_por is null))
);
create index ix_exhibicion_reporte_pendiente on public.exhibicion_reporte (reportado_en, id) where estado = 'Pendiente';
create index ix_exhibicion_reporte_historial on public.exhibicion_reporte (resuelto_en desc, id desc) where estado <> 'Pendiente';
create unique index ux_exhibicion_reporte_pendiente on public.exhibicion_reporte
  (producto_id) where estado = 'Pendiente';

alter table public.exhibicion_reporte enable row level security;
revoke all on public.exhibicion_reporte from anon, authenticated;
grant select on public.exhibicion_reporte to authenticated;
grant all on public.exhibicion_reporte to service_role;
create policy exhibicion_reporte_lectura on public.exhibicion_reporte for select to authenticated
  using (public.app_rol_actual() = any (array['admin', 'gerente', 'almacenero', 'reponedor']));

-- Colocación interna compartida por el RPC existente y la aprobación de reportes.
create function gemelo.tienda_colocar_producto(p_producto_id bigint, p_ranura_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform 1 from gemelo.tienda_ranura(p_ranura_id, true);
  if not exists (select 1 from public.producto where id = p_producto_id) then
    raise exception 'Ese producto no existe.' using errcode = 'P0002';
  end if;
  insert into public.exhibicion_producto (ranura_id, producto_id, orden, creado_por)
  select p_ranura_id, p_producto_id, coalesce(max(orden), 0) + 1, public.app_usuario(null)
  from public.exhibicion_producto where ranura_id = p_ranura_id
  on conflict (ranura_id, producto_id) do nothing;
end $$;
revoke all on function gemelo.tienda_colocar_producto(bigint, bigint) from public, anon, authenticated, service_role;

create or replace function public.tienda_exhibir(p_producto_id bigint, p_ranura_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.tienda_exigir_operacion();
  perform gemelo.tienda_colocar_producto(p_producto_id, p_ranura_id);
end $$;
revoke all on function public.tienda_exhibir(bigint, bigint) from public, anon;
grant execute on function public.tienda_exhibir(bigint, bigint) to authenticated, service_role;

create function public.tienda_buscar_productos(p_texto text)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_q text := nullif(btrim(p_texto), ''); v_resultado jsonb;
begin
  perform gemelo.tienda_exigir(array['admin', 'gerente', 'almacenero', 'reponedor'], 'No tienes acceso a reportes de tienda.', false);
  if v_q is null or char_length(v_q) < 2 then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.nombre, x.id), '[]'::jsonb) into v_resultado
  from (select p.id, p.nombre, p.sku_interno as sku, p.unidad_base,
      case when lugares.lugares is not null then 'exhibido'
        when pendiente.id is not null then 'reporte_pendiente' else 'libre' end as estado_tienda,
      coalesce(lugares.lugares, '[]'::jsonb) as lugares,
      pendiente.id as reporte_pendiente_id
    from public.producto p
    left join lateral (
      select jsonb_agg(gemelo.tienda_codigo(m.letra, m.caras, r.cara, r.nivel, r.ranura) order by m.letra, r.cara, r.nivel, r.ranura) lugares
      from public.exhibicion_producto ep join public.exhibicion_ranura r on r.id = ep.ranura_id
      join public.mueble m on m.id = r.mueble_id
      where ep.producto_id = p.id and m.zona_id = gemelo.tienda_zona()
    ) lugares on true
    left join lateral (select er.id from public.exhibicion_reporte er where er.producto_id = p.id and er.estado = 'Pendiente' limit 1) pendiente on true
    where (p.nombre ilike '%' || v_q || '%' or p.sku_interno ilike '%' || v_q || '%')
    order by p.nombre, p.id limit 20) x;
  return v_resultado;
end $$;
revoke all on function public.tienda_buscar_productos(text) from public, anon;
grant execute on function public.tienda_buscar_productos(text) to authenticated, service_role;

create function public.tienda_reportar_encontrado(
  p_producto_id bigint, p_ranura_id bigint, p_mueble_id bigint,
  p_cantidad_observada numeric default null, p_nota text default null
) returns bigint language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_id bigint; v_zona bigint := gemelo.tienda_zona();
begin
  perform gemelo.tienda_exigir(array['admin', 'gerente', 'almacenero', 'reponedor'], 'No tienes acceso a reportes de tienda.', true);
  if auth.uid() is null then raise exception 'Debes iniciar sesión.' using errcode = '42501'; end if;
  if (p_ranura_id is null) = (p_mueble_id is null) then raise exception 'Indica una ranura o un mueble.' using errcode = '22023'; end if;
  if p_cantidad_observada is not null and p_cantidad_observada < 0 then raise exception 'La cantidad debe ser igual o mayor que 0.' using errcode = '22023'; end if;
  if p_ranura_id is not null then
    perform 1 from public.exhibicion_ranura r join public.mueble m on m.id = r.mueble_id
      where r.id = p_ranura_id and m.zona_id = v_zona;
    if not found then raise exception 'Esa ranura no pertenece a la Tienda.' using errcode = '22023'; end if;
  else
    perform 1 from public.mueble where id = p_mueble_id and zona_id = v_zona;
    if not found then raise exception 'Ese mueble no pertenece a la Tienda.' using errcode = '22023'; end if;
  end if;
  if exists (select 1 from public.exhibicion_producto ep
      join public.exhibicion_ranura r on r.id = ep.ranura_id join public.mueble m on m.id = r.mueble_id
      where ep.producto_id = p_producto_id and m.zona_id = v_zona) then
    raise exception 'Ese producto ya está registrado en la exhibición de la Tienda.' using errcode = '23505';
  end if;
  insert into public.exhibicion_reporte (producto_id, ranura_id, mueble_id, cantidad_observada, nota, reportado_por)
  values (p_producto_id, p_ranura_id, p_mueble_id, p_cantidad_observada, nullif(btrim(p_nota), ''), auth.uid())
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Ya existe un reporte pendiente para ese producto.' using errcode = '23505';
end $$;
revoke all on function public.tienda_reportar_encontrado(bigint, bigint, bigint, numeric, text) from public, anon;
grant execute on function public.tienda_reportar_encontrado(bigint, bigint, bigint, numeric, text) to authenticated, service_role;

create function public.tienda_resolver_reporte(p_reporte_id bigint, p_accion text, p_motivo text default null, p_ranura_id bigint default null)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v public.exhibicion_reporte%rowtype; v_ranura bigint; v_zona bigint := gemelo.tienda_zona();
begin
  perform gemelo.tienda_exigir(array['admin', 'gerente', 'almacenero'], 'Solo admin, gerente o almacenero puede resolver reportes.', false);
  if p_accion not in ('aprobar', 'rechazar') then raise exception 'Acción inválida.' using errcode = '22023'; end if;
  select * into v from public.exhibicion_reporte where id = p_reporte_id for update;
  if not found then raise exception 'El reporte ya no existe.' using errcode = 'P0002'; end if;
  if v.estado <> 'Pendiente' then return; end if;
  if p_accion = 'aprobar' then
    v_ranura := coalesce(v.ranura_id, p_ranura_id);
    if v_ranura is null then raise exception 'Elige la ranura donde se encontró el producto.' using errcode = '22023'; end if;
    perform 1 from public.exhibicion_ranura r join public.mueble m on m.id = r.mueble_id
      where r.id = v_ranura and m.zona_id = v_zona and (v.mueble_id is null or m.id = v.mueble_id);
    if not found then raise exception 'La ranura no corresponde al mueble reportado.' using errcode = '22023'; end if;
    if exists (select 1 from public.exhibicion_producto ep join public.exhibicion_ranura r on r.id = ep.ranura_id
      join public.mueble m on m.id = r.mueble_id where ep.producto_id = v.producto_id and m.zona_id = v_zona) then
      raise exception 'El producto ya está registrado en la exhibición de la Tienda.' using errcode = '23505';
    end if;
    perform 1 from gemelo.tienda_ranura(v_ranura, true);
    if exists (select 1 from public.exhibicion_producto where producto_id = v.producto_id and ranura_id = v_ranura) then
      raise exception 'El producto ya se exhibe en esa ranura.' using errcode = '23505';
    end if;
    perform gemelo.tienda_colocar_producto(v.producto_id, v_ranura);
    update public.exhibicion_reporte set ranura_id = v_ranura, mueble_id = null, estado = 'Aprobado',
      resuelto_por = auth.uid(), resuelto_en = now() where id = v.id;
  else
    update public.exhibicion_reporte set estado = 'Rechazado', motivo_rechazo = nullif(btrim(p_motivo), ''),
      resuelto_por = auth.uid(), resuelto_en = now() where id = v.id;
  end if;
end $$;
revoke all on function public.tienda_resolver_reporte(bigint, text, text, bigint) from public, anon;
grant execute on function public.tienda_resolver_reporte(bigint, text, text, bigint) to authenticated, service_role;

create function public.tienda_reportes_pendientes(p_limite int default 200)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_zona bigint := gemelo.tienda_zona(); v_pendientes jsonb; v_historial jsonb; v_total bigint;
begin
  perform gemelo.tienda_exigir(array['admin', 'gerente', 'almacenero', 'reponedor'], 'No tienes acceso a reportes de tienda.', false);
  select count(*) into v_total from public.exhibicion_reporte r join public.mueble m on m.id = coalesce(r.mueble_id, (select rr.mueble_id from public.exhibicion_ranura rr where rr.id = r.ranura_id)) where m.zona_id = v_zona and r.estado = 'Pendiente';
  select coalesce(jsonb_agg(to_jsonb(x) order by x.reportado_en, x.id), '[]'::jsonb) into v_pendientes from (
    select r.id, r.producto_id, p.nombre as producto_nombre, p.sku_interno as sku, r.ranura_id, r.mueble_id,
      m.letra as mueble, r.cantidad_observada, r.nota, r.estado, r.motivo_rechazo,
      r.reportado_por, coalesce(pr.nombre, r.reportado_por::text) as reportado_por_nombre,
      r.reportado_en, r.resuelto_por, coalesce(ps.nombre, r.resuelto_por::text) as resuelto_por_nombre, r.resuelto_en,
      case when r.ranura_id is null then coalesce(m.nombre, 'Mueble ' || m.letra)
        else gemelo.tienda_codigo(m.letra, m.caras, s.cara, s.nivel, s.ranura) end as lugar
    from public.exhibicion_reporte r join public.producto p on p.id = r.producto_id
      join public.mueble m on m.id = coalesce(r.mueble_id, (select rr.mueble_id from public.exhibicion_ranura rr where rr.id = r.ranura_id))
      left join public.exhibicion_ranura s on s.id = r.ranura_id
      left join public.perfil pr on pr.id = r.reportado_por
      left join public.perfil ps on ps.id = r.resuelto_por
    where m.zona_id = v_zona and r.estado = 'Pendiente'
    order by r.reportado_en, r.id limit greatest(1, least(coalesce(p_limite, 200), 200))
  ) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.resuelto_en desc, x.id desc), '[]'::jsonb) into v_historial from (
    select r.id, r.producto_id, p.nombre as producto_nombre, p.sku_interno as sku, r.ranura_id, r.mueble_id,
      m.letra as mueble, r.cantidad_observada, r.nota, r.estado, r.motivo_rechazo,
      r.reportado_por, coalesce(pr.nombre, r.reportado_por::text) as reportado_por_nombre,
      r.reportado_en, r.resuelto_por, coalesce(ps.nombre, r.resuelto_por::text) as resuelto_por_nombre, r.resuelto_en,
      case when r.ranura_id is null then coalesce(m.nombre, 'Mueble ' || m.letra)
        else gemelo.tienda_codigo(m.letra, m.caras, s.cara, s.nivel, s.ranura) end as lugar
    from public.exhibicion_reporte r join public.producto p on p.id = r.producto_id
      join public.mueble m on m.id = coalesce(r.mueble_id, (select rr.mueble_id from public.exhibicion_ranura rr where rr.id = r.ranura_id))
      left join public.exhibicion_ranura s on s.id = r.ranura_id
      left join public.perfil pr on pr.id = r.reportado_por
      left join public.perfil ps on ps.id = r.resuelto_por
    where m.zona_id = v_zona and r.estado <> 'Pendiente'
    order by r.resuelto_en desc, r.id desc limit 10
  ) x;
  return jsonb_build_object('pendientes', v_pendientes, 'total_pendientes', v_total, 'historial', v_historial);
end $$;
revoke all on function public.tienda_reportes_pendientes(int) from public, anon;
grant execute on function public.tienda_reportes_pendientes(int) to authenticated, service_role;

create function public.tienda_por_validar(p_limite int default 100, p_offset int default 0)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_tienda bigint := gemelo.tienda_sucursal(); v_piso bigint := (gemelo.tienda_piso()).id; v jsonb; v_total bigint;
begin
  perform gemelo.tienda_exigir(array['admin', 'gerente', 'almacenero', 'reponedor'], 'No tienes acceso a reportes de tienda.', false);
  with stock as materialized (
    select s.producto_id, sum(s.cantidad_base) cantidad from public.stock_actual s where s.ubicacion_id = v_piso group by s.producto_id
  ), colocados as materialized (select distinct producto_id from public.exhibicion_producto)
  select count(*) into v_total from stock s join public.producto p on p.id = s.producto_id
    where s.cantidad > 0 and not exists (select 1 from colocados c where c.producto_id = p.id);
  with stock as materialized (
    select s.producto_id, sum(s.cantidad_base) cantidad from public.stock_actual s where s.ubicacion_id = v_piso group by s.producto_id
  ), colocados as materialized (select distinct producto_id from public.exhibicion_producto)
  select coalesce(jsonb_agg(to_jsonb(x) order by x.cantidad desc, x.nombre, x.producto_id), '[]'::jsonb) into v
  from (select p.id as producto_id, p.nombre, p.sku_interno as sku, s.cantidad, pendiente.id as reporte_pendiente_id
    from stock s join public.producto p on p.id = s.producto_id
    left join lateral (select er.id from public.exhibicion_reporte er where er.producto_id = p.id and er.estado = 'Pendiente' limit 1) pendiente on true
    where s.cantidad > 0 and not exists (select 1 from colocados c where c.producto_id = p.id)
    order by s.cantidad desc, p.nombre, p.id limit greatest(1, least(coalesce(p_limite, 100), 200)) offset greatest(0, coalesce(p_offset, 0))) x;
  return jsonb_build_object('items', v, 'total', v_total);
end $$;
revoke all on function public.tienda_por_validar(int, int) from public, anon;
grant execute on function public.tienda_por_validar(int, int) to authenticated, service_role;

-- ── ENSAYO de comportamiento (laboratorio, con la migración ya aplicada) ─────
-- Copiar sin el comentario, reemplazar los ids por datos de prueba y revisar el error resultante.
/*
do $ensayo_en_tienda$
declare v_reporte bigint; v_k0 bigint; v_k1 bigint; v_s0 numeric; v_s1 numeric; v_slot bigint;
begin
  select id into v_slot from exhibicion_ranura order by id limit 1;
  select count(*) into v_k0 from kardex_transacciones;
  select coalesce(sum(cantidad_base), 0) into v_s0 from stock_actual;
  perform set_config('request.jwt.claim.sub', '<UUID_REPONEDOR_DE_PRUEBA>', true);
  v_reporte := tienda_reportar_encontrado(<PRODUCTO_DE_PRUEBA>, v_slot, null, 2, 'ensayo en tienda');
  perform set_config('request.jwt.claim.sub', '<UUID_ALMACENERO_DE_PRUEBA>', true);
  perform tienda_resolver_reporte(v_reporte, 'aprobar', null, null);
  perform tienda_resolver_reporte(v_reporte, 'aprobar', null, null);
  select count(*) into v_k1 from kardex_transacciones;
  select coalesce(sum(cantidad_base), 0) into v_s1 from stock_actual;
  raise exception 'ENSAYO En tienda: reporte %; Kardex % -> %; stock % -> % (sin cambios)',
    v_reporte, v_k0, v_k1, v_s0, v_s1;
end $ensayo_en_tienda$;
*/
