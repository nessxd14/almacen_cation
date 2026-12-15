-- Laboratorio desechable con Tienda y admin de prueba.
begin;
-- Conserva las orientaciones de ambas caras al duplicar un mueble de Tienda.
-- Requiere 20261213220500_gemelo_iso_altas.sql. Misma firma de guardado de estructura.
create or replace function public.gemelo_iso_guardar_estructura(
  p_zona_id bigint, p_revision bigint, p_superficie jsonb, p_muebles jsonb, p_altas jsonb, p_bajas jsonb
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare
  v_tienda boolean := coalesce(p_zona_id = gemelo.tienda_zona(), false);
  v_revision bigint;
  v_muebles jsonb := p_muebles;
  v_alta jsonb;
  v_figura jsonb;
  v_ranuras jsonb;
  v_origen public.mueble%rowtype;
  v_original jsonb;
  v_nombre text;
  v_tipo text;
  v_caras int;
  v_letra text;
  v_id bigint;
  v_creados integer := 0;
  v_baja jsonb;
  v_eliminados integer := 0;
begin
  if v_tienda then
    perform gemelo.tienda_exigir_estructura();
  elsif exists (select 1 from public.almacen_zona
                where id = p_zona_id and sucursal_id = (gemelo.por_ubicar()).sucursal_id) then
    perform gemelo.exigir_estructura();
  else
    raise exception 'Zona no disponible' using errcode = '42501';
  end if;

  if jsonb_typeof(p_altas) is distinct from 'array' or octet_length(p_altas::text) > 1000000
     or jsonb_typeof(p_muebles) is distinct from 'array' or octet_length(p_muebles::text) > 200000 then
    raise exception 'Altas de muebles inválidas';
  end if;

  if jsonb_typeof(p_bajas) is distinct from 'array' or jsonb_array_length(p_bajas) > 702 then
    raise exception 'Bajas de muebles inválidas';
  end if;

  perform 1 from public.almacen_zona where id = p_zona_id and estado = 'activo' for update;
  if not found then raise exception 'Zona inexistente o con borrado pendiente'; end if;
  select revision into v_revision from gemelo.iso_plano where zona_id = p_zona_id;
  if p_revision is distinct from coalesce(v_revision, 0) then
    raise exception 'GEMELO_ISO_CAMBIO: la revisión del plano cambió.';
  end if;

  -- Usa el mismo orden de bloqueo que el guardado geométrico.
  perform 1 from public.mueble where zona_id = p_zona_id order by id for update;

  for v_alta in select value from jsonb_array_elements(p_altas) loop
    if jsonb_typeof(v_alta) <> 'object' or not (v_alta ?& array['origen','nombre','figura','ranuras'])
       or v_alta - array['origen','nombre','figura','ranuras','nota1','nota2'] <> '{}'::jsonb
       or jsonb_typeof(v_alta->'origen') not in ('null','number')
       or jsonb_typeof(v_alta->'figura') <> 'object' or (v_alta->'figura') ? 'id'
       or jsonb_typeof(v_alta->'nombre') <> 'string' or char_length(btrim(v_alta->>'nombre')) > 100
       or jsonb_typeof(v_alta->'ranuras') <> 'array' then
      raise exception 'Alta de mueble inválida';
    end if;

    v_figura := v_alta->'figura';
    v_nombre := nullif(btrim(v_alta->>'nombre'), '');
    if jsonb_array_length(v_alta->'ranuras') not between 1 and 160 then
      raise exception 'El mueble debe tener entre 1 y 160 ranuras';
    end if;

    if exists (
      select 1 from jsonb_array_elements(v_alta->'ranuras') r
      where r::text !~ '^\[[12], [0-9], [1-8]\]$'
    ) then raise exception 'Coordenadas de ranura inválidas'; end if;

    select jsonb_agg(r order by r), max((r->>0)::int) into v_ranuras, v_caras
      from jsonb_array_elements(v_alta->'ranuras') r;
    if (select count(distinct r) from jsonb_array_elements(v_ranuras) r) <> jsonb_array_length(v_ranuras)
       or (not v_tienda and v_caras <> 1)
       or (v_caras = 2 and v_ranuras->0->>0 <> '1') then
      raise exception 'Las ranuras se repiten o no corresponden a las caras permitidas';
    end if;

    if v_alta->>'origen' is not null then
      select * into v_origen from public.mueble where id = (v_alta->>'origen')::bigint and zona_id = p_zona_id;
      if not found then raise exception 'GEMELO_ISO_CAMBIO: no se encontró el mueble original en esta zona.'; end if;
      if v_tienda then
        select jsonb_agg(jsonb_build_array(cara,nivel,ranura) order by cara,nivel,ranura)
          into v_original from public.exhibicion_ranura where mueble_id = v_origen.id;
      else
        select jsonb_agg(jsonb_build_array(1,mueble_nivel,mueble_ranura) order by mueble_nivel,mueble_ranura)
          into v_original from public.ubicacion where mueble_id = v_origen.id and activo;
      end if;
      if v_ranuras is distinct from v_original then
        raise exception 'GEMELO_ISO_CAMBIO: cambió la estructura del mueble original.';
      end if;
      v_tipo := v_origen.tipo;
    else
      if exists (
        select 1 from jsonb_array_elements(v_ranuras) r
        group by r->>0, r->>1 having max((r->>2)::int) <> count(*)
      ) or exists (
        select 1 from jsonb_array_elements(v_ranuras) r
        group by r->>0 having max((r->>1)::int)+1 <> count(distinct r->>1)
      ) then raise exception 'Los niveles y ranuras deben ser consecutivos'; end if;
      v_tipo := case when v_tienda and v_figura->>'type' in ('estante','pallet','gondola','vitrina','exhibidor','pared','mostrador')
                     then v_figura->>'type' else 'estante' end;
    end if;

    if ((v_alta ? 'nota1') or (v_alta ? 'nota2')) and (
      not v_tienda or exists (select 1 from unnest(array['nota1','nota2']) k
        where v_alta ? k and (jsonb_typeof(v_alta->k) not in ('string','null')
          or char_length(v_alta->>k)>100))
      or (v_caras=1 and v_alta->>'nota2' is not null)
    ) then raise exception 'Orientación inválida para este mueble'; end if;

    -- La letra se asigna bajo el bloqueo de zona, igual que en las altas existentes.
    select letras.letra into v_letra
    from (
      select i, case when i <= 26 then chr(64+i)
           else chr(64+(i-1)/26) || chr(65+(i-1)%26) end as letra
      from generate_series(1,702) i
    ) letras
    where not exists (select 1 from public.mueble m where m.zona_id = p_zona_id and m.letra = letras.letra)
    order by letras.i limit 1;
    if v_letra is null then raise exception 'No quedan letras disponibles en esta zona'; end if;

    insert into public.mueble(zona_id,letra,nombre,orden,creado_por,tipo,caras,cara1_nota,cara2_nota)
    values(p_zona_id,v_letra,v_nombre,0,public.app_usuario(null),v_tipo,v_caras,
      case when v_alta ? 'nota1' then nullif(btrim(v_alta->>'nota1'),'')
           when v_tienda and v_alta->>'origen' is not null then v_origen.cara1_nota end,
      case when v_alta ? 'nota2' then nullif(btrim(v_alta->>'nota2'),'')
           when v_tienda and v_alta->>'origen' is not null and v_caras=2 then v_origen.cara2_nota end)
    returning id into v_id;

    if v_tienda then
      insert into public.exhibicion_ranura(mueble_id,cara,nivel,ranura)
      select v_id,(r->>0)::smallint,(r->>1)::smallint,(r->>2)::smallint from jsonb_array_elements(v_ranuras) r;
    else
      perform gemelo.crear_ranura(v_id,(r->>1)::int,(r->>2)::int) from jsonb_array_elements(v_ranuras) r;
    end if;
    v_muebles := v_muebles || jsonb_build_array(v_figura || jsonb_build_object('id',v_id));
    v_creados := v_creados + 1;
  end loop;

  for v_baja in select value from jsonb_array_elements(p_bajas) loop
    if jsonb_typeof(v_baja) <> 'number' or v_baja::text !~ '^[1-9][0-9]*$' then
      raise exception 'ID de mueble inválido para eliminar';
    end if;
    v_id := v_baja::text::bigint;
    if not exists (select 1 from public.mueble where id = v_id and zona_id = p_zona_id) then
      raise exception 'GEMELO_ISO_CAMBIO: el mueble que se quiere eliminar no pertenece a esta zona.';
    end if;

    if v_tienda then
      perform 1 from public.exhibicion_ranura where mueble_id = v_id order by id for update;
      if exists (select 1 from public.exhibicion_ranura where mueble_id = v_id and bloqueo_motivo is not null) then
        raise exception 'Desbloquea las ranuras antes de eliminar el mueble.';
      end if;
      perform public.tienda_mueble_eliminar(v_id);
    else
      perform 1 from public.ubicacion where mueble_id = v_id order by id for update;
      if exists (select 1 from public.ubicacion where mueble_id = v_id and bloqueo_motivo is not null) then
        raise exception 'Desbloquea las ranuras antes de eliminar el mueble.';
      end if;
      perform public.gemelo_mueble_eliminar(v_id);
    end if;
    v_eliminados := v_eliminados + 1;
  end loop;

  v_revision := public.gemelo_iso_guardar(p_zona_id,p_revision,p_superficie,v_muebles);
  return jsonb_build_object('revision',v_revision,'superficie',p_superficie,'muebles',v_muebles,'creados',v_creados,'eliminados',v_eliminados);
end $$;
revoke all on function public.gemelo_iso_guardar_estructura(bigint,bigint,jsonb,jsonb,jsonb,jsonb) from anon, public;
grant execute on function public.gemelo_iso_guardar_estructura(bigint,bigint,jsonb,jsonb,jsonb,jsonb) to authenticated, service_role;

do $$
declare
  v_admin uuid;
  v_zona bigint:=gemelo.tienda_zona();
  v_revision bigint;
  v_id bigint;
  v_copia bigint;
  v_muebles jsonb;
  v_resultado jsonb;
begin
  select id into strict v_admin from public.perfil
    where activo and rol='admin' and (sucursal_id is null or sucursal_id=gemelo.tienda_sucursal())
    order by id limit 1;
  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  v_id:=public.tienda_mueble_crear(null,'Ensayo orientación','gondola',2,1,1);
  perform public.tienda_mueble_editar(v_id,'Ensayo orientación','gondola','Entrada','Caja');
  v_revision:=(public.gemelo_iso_leer(v_zona)->>'revision')::bigint;
  select jsonb_agg(jsonb_build_object('id',m.id,'x',0,'y',0,'w',4,'d',2,'h',180,'type','gondola','turn',false,'off',true))
    into v_muebles from public.mueble m where m.zona_id=v_zona;
  v_resultado:=public.gemelo_iso_guardar_estructura(v_zona,v_revision,'{"w":12,"d":10,"tiles":{}}',v_muebles,
    jsonb_build_array(jsonb_build_object('origen',v_id,'nombre','Ensayo · copia',
      'ranuras','[[1,0,1],[2,0,1]]'::jsonb,'figura','{"x":1,"y":1,"w":4,"d":2,"h":180,"type":"gondola","turn":false,"off":false}'::jsonb)), '[]');
  v_copia:=(v_resultado->'muebles'->-1->>'id')::bigint;
  if not exists(select 1 from public.mueble where id=v_copia and cara1_nota='Entrada' and cara2_nota='Caja') then
    raise exception 'No se copiaron las dos orientaciones';
  end if;
  raise exception 'ENSAYO OK · dos orientaciones conservadas';
end $$;
rollback;
