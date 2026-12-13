-- Busca códigos exactos en todos los almacenes centrales, incluso ranuras vacías.
-- Requiere 2026-12-08_gemelo_mejoras.sql. Pendiente de aplicar en destino.
create function public.gemelo_buscar_ranura(p_codigo text)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp as $$
declare
  v_partes text[];
  v_sucursal bigint;
begin
  perform gemelo.exigir_lectura();
  v_partes := regexp_match(upper(btrim(p_codigo)), '^([A-Z]{1,2})-([0-9]{1,2})-([0-9]{1,2})$');
  if v_partes is null then return '[]'::jsonb; end if;
  v_sucursal := (gemelo.por_ubicar()).sucursal_id;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'ubicacion_id', u.id, 'zona_id', z.id, 'zona', z.codigo, 'mueble_id', m.id,
      'codigo', m.letra || '-' || u.mueble_nivel || '-' || u.mueble_ranura
    ) order by z.orden, z.codigo, u.id)
    from public.mueble m
    join public.almacen_zona z on z.id = m.zona_id
    join public.ubicacion u on u.mueble_id = m.id
    where m.letra = v_partes[1]
      and z.sucursal_id = v_sucursal and u.sucursal_id = v_sucursal
      and u.activo and u.mueble_nivel = v_partes[2]::int and u.mueble_ranura = v_partes[3]::int
  ), '[]'::jsonb);
end $$;
revoke all on function public.gemelo_buscar_ranura(text) from anon, public;
grant execute on function public.gemelo_buscar_ranura(text) to authenticated, service_role;
