-- Solo laboratorio local con esquema previo. La excepción final es intencional.
begin;
-- Plano isométrico por zona. Solo geometría, sin modificar el plano porcentual, stock ni kardex.
-- Requiere gemelo_digital, gemelo_mejoras (08/12) y gemelo_tienda (09/12), aplicadas según
-- el historial del repo. Confirmar en destino. Esta migración NO está aplicada. Bloquea el guardado.
-- La tabla y las RPC usan nombres nuevos deliberadamente. No reemplazar firmas existentes.
do $$
declare v_firmas text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into v_firmas
  from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('gemelo_iso_leer', 'gemelo_iso_guardar');
  if v_firmas is not null then raise exception 'Revisar funciones ya existentes: %', v_firmas; end if;
end $$;

create table gemelo.iso_plano (
  zona_id bigint primary key references public.almacen_zona(id) on delete cascade,
  revision bigint not null check (revision > 0),
  superficie jsonb not null,
  modificado_por uuid not null,
  modificado_en timestamptz not null default now()
);
create table gemelo.iso_posicion (
  mueble_id bigint primary key references public.mueble(id) on delete cascade,
  zona_id bigint not null references gemelo.iso_plano(zona_id) on delete cascade,
  figura jsonb not null
);
create index iso_posicion_zona on gemelo.iso_posicion(zona_id);
alter table gemelo.iso_plano enable row level security;
alter table gemelo.iso_posicion enable row level security;
revoke all on gemelo.iso_plano, gemelo.iso_posicion from anon, public, authenticated, service_role;

create function public.gemelo_iso_leer(p_zona_id bigint)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp as $$
begin
  if p_zona_id = gemelo.tienda_zona() then
    perform gemelo.tienda_exigir_lectura();
  elsif exists (select 1 from public.almacen_zona
                where id = p_zona_id and sucursal_id = (gemelo.por_ubicar()).sucursal_id) then
    perform gemelo.exigir_lectura();
  else
    raise exception 'Zona no disponible' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'revision', coalesce((select revision from gemelo.iso_plano where zona_id = p_zona_id), 0),
    'superficie', (select superficie from gemelo.iso_plano where zona_id = p_zona_id),
    'muebles', coalesce((select jsonb_agg(p.figura order by p.mueble_id)
      from gemelo.iso_posicion p join public.mueble m on m.id = p.mueble_id and m.zona_id = p.zona_id
      where p.zona_id = p_zona_id), '[]'::jsonb)
  );
end $$;
revoke all on function public.gemelo_iso_leer(bigint) from anon, public;
grant execute on function public.gemelo_iso_leer(bigint) to authenticated, service_role;

create function public.gemelo_iso_guardar(
  p_zona_id bigint, p_revision bigint, p_superficie jsonb, p_muebles jsonb
) returns bigint language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare
  v_revision bigint;
  v_ancho int;
  v_fondo int;
  v_tiles jsonb;
  v_celda record;
  v_item jsonb;
  v_id bigint;
  v_x int;
  v_y int;
  v_w int;
  v_d int;
  v_libres int;
  v_ocupacion boolean[] := array_fill(false,array[3600]);
  v_indice int;
  v_ids bigint[];
  v_recibidos bigint[];
begin
  if p_zona_id = gemelo.tienda_zona() then
    perform gemelo.tienda_exigir_estructura();
  elsif exists (select 1 from public.almacen_zona
                where id = p_zona_id and sucursal_id = (gemelo.por_ubicar()).sucursal_id) then
    perform gemelo.exigir_estructura();
  else
    raise exception 'Zona no disponible' using errcode = '42501';
  end if;

  if p_superficie is null or p_muebles is null or jsonb_typeof(p_superficie) <> 'object'
     or jsonb_typeof(p_muebles) <> 'array' or octet_length(p_superficie::text) > 120000
     or octet_length(p_muebles::text) > 200000 then
    raise exception 'Formato de plano inválido';
  end if;
  v_ancho := (p_superficie->>'w')::int;
  v_fondo := (p_superficie->>'d')::int;
  v_tiles := p_superficie->'tiles';
  if v_ancho is null or v_fondo is null or v_ancho not between 5 and 60 or v_fondo not between 5 and 60
     or jsonb_typeof(v_tiles) is distinct from 'object'
     or p_superficie <> jsonb_build_object('w',v_ancho,'d',v_fondo,'tiles',v_tiles) then
    raise exception 'Superficie inválida';
  end if;
  v_libres := v_ancho * v_fondo;
  for v_celda in select * from jsonb_each_text(v_tiles) loop
    if v_celda.key !~ '^(0|[1-9][0-9]?),(0|[1-9][0-9]?)$'
       or split_part(v_celda.key,',',1)::int >= v_ancho or split_part(v_celda.key,',',2)::int >= v_fondo
       or v_celda.value is null or v_celda.value not in ('cut','wall','post','aisle','entry') then
      raise exception 'Celda de superficie inválida';
    end if;
    if v_celda.value = 'cut' then v_libres := v_libres - 1; end if;
  end loop;
  if v_libres = 0 then raise exception 'La superficie debe tener piso'; end if;

  -- Serializar también la primera versión y bloquear cambios de estructura durante el guardado.
  perform 1 from public.almacen_zona where id = p_zona_id and estado = 'activo' for update;
  if not found then raise exception 'Zona inexistente o con borrado pendiente'; end if;
  select revision into v_revision from gemelo.iso_plano where zona_id = p_zona_id;
  if p_revision is distinct from coalesce(v_revision,0) then
    raise exception 'GEMELO_ISO_CAMBIO: otra persona guardó este plano. Vuelve a abrirlo.';
  end if;
  select array_agg(id order by id) into v_ids
    from (select id from public.mueble where zona_id = p_zona_id order by id for share) m;
  select array_agg((e->>'id')::bigint order by (e->>'id')::bigint) into v_recibidos
    from jsonb_array_elements(p_muebles) e;
  if v_ids is distinct from v_recibidos then
    raise exception 'GEMELO_ISO_CAMBIO: cambió la lista de muebles. Vuelve a abrir el plano.';
  end if;

  for v_item in select value from jsonb_array_elements(p_muebles) loop
    v_id := (v_item->>'id')::bigint;
    if jsonb_typeof(v_item) <> 'object' or not (v_item ?& array['id','x','y','w','d','h','type','turn','off'])
       or v_item - array['id','x','y','w','d','h','type','turn','off'] <> '{}'::jsonb
       or jsonb_typeof(v_item->'turn') <> 'boolean' or jsonb_typeof(v_item->'off') <> 'boolean'
       or jsonb_typeof(v_item->'type') <> 'string'
       or v_item->>'type' not in ('estante','gondola','pared','vitrina','exhibidor','mostrador','pallet','libros','mesa','rack')
       or exists (select 1 from jsonb_each(v_item) where key in ('id','x','y','w','d','h')
                  and (jsonb_typeof(value) <> 'number' or value::text !~ '^(0|[1-9][0-9]*)$'))
       or (v_item->>'w')::int not between 2 and 14 or (v_item->>'d')::int not between 1 and 8
       or (v_item->>'h')::int not between 50 and 400 or (v_item->>'h')::int % 10 <> 0 then
      raise exception 'Figura inválida para el mueble %', v_id;
    end if;
    v_x := (v_item->>'x')::int;
    v_y := (v_item->>'y')::int;
    if (v_item->>'off')::boolean then
      if v_x <> 0 or v_y <> 0 then raise exception 'Posición inválida para mueble sin colocar'; end if;
      continue;
    end if;
    if (v_item->>'turn')::boolean then
      v_w := (v_item->>'d')::int; v_d := (v_item->>'w')::int;
    else
      v_w := (v_item->>'w')::int; v_d := (v_item->>'d')::int;
    end if;
    if v_x + v_w > v_ancho or v_y + v_d > v_fondo then
      raise exception 'Mueble % fuera de la superficie', v_id;
    end if;
    for x in v_x..(v_x + v_w - 1) loop
      for y in v_y..(v_y + v_d - 1) loop
        v_indice := 1 + y * v_ancho + x;
        if v_ocupacion[v_indice] or v_tiles ? (x::text || ',' || y::text) then
          raise exception 'Mueble % sobre otra figura o celda reservada', v_id;
        end if;
        v_ocupacion[v_indice] := true;
      end loop;
    end loop;
  end loop;

  insert into gemelo.iso_plano(zona_id,revision,superficie,modificado_por)
    values(p_zona_id, p_revision+1, p_superficie, auth.uid())
    on conflict(zona_id) do update set revision = excluded.revision, superficie = excluded.superficie,
      modificado_por = excluded.modificado_por, modificado_en = clock_timestamp();
  delete from gemelo.iso_posicion where zona_id = p_zona_id;
  insert into gemelo.iso_posicion(mueble_id,zona_id,figura)
    select (value->>'id')::bigint,p_zona_id,value from jsonb_array_elements(p_muebles);
  return p_revision + 1;
end $$;
revoke all on function public.gemelo_iso_guardar(bigint,bigint,jsonb,jsonb) from anon, public;
grant execute on function public.gemelo_iso_guardar(bigint,bigint,jsonb,jsonb) to authenticated, service_role;
do $$
declare
  v_admin uuid;
  v_zona bigint := gemelo.tienda_zona();
  v_muebles jsonb;
  v_resultado jsonb;
begin
  select id into strict v_admin from public.perfil where activo and rol = 'admin'
    and (sucursal_id is null or sucursal_id = (select sucursal_id from public.almacen_zona where id = v_zona))
    order by id limit 1;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'x',0,'y',0,'w',4,'d',2,'h',160,
    'type','estante','turn',false,'off',true) order by id),'[]') into v_muebles
    from public.mueble where zona_id = v_zona;
  perform public.gemelo_iso_guardar(v_zona,0,'{"w":24,"d":20,"tiles":{"0,0":"entry"}}',v_muebles);
  v_resultado := public.gemelo_iso_leer(v_zona);
  if v_resultado->'muebles' is distinct from v_muebles or v_resultado->>'revision' is distinct from '1' then
    raise exception 'Error de lectura: %', v_resultado;
  end if;
  raise exception 'ENSAYO OK zona %, revisión %, muebles %, superficie %', v_zona,
    v_resultado->>'revision', jsonb_array_length(v_muebles), v_resultado->'superficie';
end $$;
rollback;
