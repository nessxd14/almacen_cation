-- Laboratorio desechable. La excepción final es intencional.
begin;
-- Guarda cambios de niveles, ranuras y caras junto a las figuras del plano.
-- Requiere 20261213220500_gemelo_iso_altas.sql. Pendiente de aplicar en destino.
-- Las ranuras que conservan sus coordenadas conservan su identidad y contenido.
create function public.gemelo_iso_guardar_distribucion(
  p_zona_id bigint, p_revision bigint, p_superficie jsonb, p_muebles jsonb,
  p_altas jsonb, p_bajas jsonb, p_ajustes jsonb
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare
  v_tienda boolean := coalesce(p_zona_id = gemelo.tienda_zona(), false);
  v_revision bigint;
  v_ajuste jsonb;
  v_previo jsonb;
  v_final jsonb;
  v_ranuras jsonb;
  v_original jsonb;
  v_retirar bigint[];
  v_id bigint;
  v_mueble public.mueble%rowtype;
  v_caras int;
begin
  if v_tienda then
    perform gemelo.tienda_exigir_estructura();
  elsif exists (select 1 from public.almacen_zona
                where id=p_zona_id and sucursal_id=(gemelo.por_ubicar()).sucursal_id) then
    perform gemelo.exigir_estructura();
  else
    raise exception 'Zona no disponible' using errcode = '42501';
  end if;

  if jsonb_typeof(p_ajustes) is distinct from 'array' or octet_length(p_ajustes::text) > 3000000
     or jsonb_typeof(p_bajas) is distinct from 'array' or jsonb_typeof(p_muebles) is distinct from 'array' then
    raise exception 'Formato de ajustes inválido';
  end if;

  perform 1 from public.almacen_zona where id=p_zona_id and estado='activo' for update;
  if not found then raise exception 'Zona inexistente o con borrado pendiente'; end if;
  select revision into v_revision from gemelo.iso_plano where zona_id=p_zona_id;
  if p_revision is distinct from coalesce(v_revision,0) then
    raise exception 'GEMELO_ISO_CAMBIO: la revisión del plano cambió.';
  end if;

  perform 1 from public.mueble where zona_id=p_zona_id order by id for update;
  if exists(select 1 from jsonb_array_elements(p_ajustes) a group by a->>'id' having count(*)>1) then
    raise exception 'No se permiten ajustes repetidos sobre un mueble';
  end if;

  for v_ajuste in select value from jsonb_array_elements(p_ajustes) loop
    if jsonb_typeof(v_ajuste) <> 'object' or not (v_ajuste ?& array['id','antes','despues'])
       or v_ajuste - array['id','antes','despues'] <> '{}'::jsonb
       or jsonb_typeof(v_ajuste->'id') <> 'number' or v_ajuste->>'id' !~ '^[1-9][0-9]*$' then
      raise exception 'Ajuste de mueble inválido';
    end if;
    v_id := (v_ajuste->>'id')::bigint;
    select * into v_mueble from public.mueble where id=v_id and zona_id=p_zona_id;
    if not found then raise exception 'GEMELO_ISO_CAMBIO: el mueble ya no pertenece a esta zona.'; end if;
    if p_bajas @> jsonb_build_array(v_id) then raise exception 'No se puede editar y eliminar el mismo mueble'; end if;
    v_previo := v_ajuste->'antes';
    v_final := v_ajuste->'despues';

    if v_tienda then
      perform 1 from public.exhibicion_ranura where mueble_id=v_id order by id for update;
      select coalesce(jsonb_agg(jsonb_build_array(cara,nivel,ranura) order by cara,nivel,ranura),'[]')
        into v_original from public.exhibicion_ranura where mueble_id=v_id;
    else
      perform 1 from public.ubicacion where mueble_id=v_id and activo order by id for update;
      select coalesce(jsonb_agg(jsonb_build_array(1,mueble_nivel,mueble_ranura) order by mueble_nivel,mueble_ranura),'[]')
        into v_original from public.ubicacion where mueble_id=v_id and activo;
    end if;

    if v_previo is distinct from jsonb_build_object('caras',v_mueble.caras,'nombre',v_mueble.nombre,
       'nota1',v_mueble.cara1_nota,'nota2',v_mueble.cara2_nota,'ranuras',v_original) then
      raise exception 'GEMELO_ISO_CAMBIO: otra persona cambió la estructura del mueble %.', v_mueble.letra;
    end if;

    if jsonb_typeof(v_final) <> 'object' or not (v_final ?& array['caras','nombre','nota1','nota2','ranuras'])
       or v_final - array['caras','nombre','nota1','nota2','ranuras'] <> '{}'::jsonb
       or v_final->'caras' not in ('1'::jsonb,'2'::jsonb)
       or jsonb_typeof(v_final->'nombre') not in ('null','string')
       or jsonb_typeof(v_final->'nota1') not in ('null','string')
       or jsonb_typeof(v_final->'nota2') not in ('null','string')
       or jsonb_typeof(v_final->'ranuras') <> 'array' then
      raise exception 'Estructura final inválida';
    end if;
    if exists (
      select 1 from unnest(array['nombre','nota1','nota2']) atributo
      where v_final->atributo is distinct from v_previo->atributo and char_length(v_final->>atributo)>100
    ) then raise exception 'El nombre y las orientaciones admiten hasta 100 caracteres'; end if;
    v_caras := (v_final->>'caras')::int;
    if (not v_tienda and (v_caras<>1 or v_final->'nota1' is distinct from v_previo->'nota1'
        or v_final->'nota2' is distinct from v_previo->'nota2'))
       or (v_tienda and v_caras=1 and v_final->>'nota2' is not null) then
      raise exception 'Orientación o número de caras inválido';
    end if;

    v_ranuras := v_final->'ranuras';
    if v_ranuras is distinct from v_original then
      if jsonb_array_length(v_ranuras) not between 1 and 160 or exists (
        select 1 from jsonb_array_elements(v_ranuras) r where r::text !~ '^\[[12], [0-9], [1-8]\]$'
      ) then raise exception 'Coordenadas de ranura inválidas'; end if;
      if (select count(distinct (r->>0)::int) from jsonb_array_elements(v_ranuras) r)<>v_caras
         or exists(select 1 from jsonb_array_elements(v_ranuras) r where (r->>0)::int>v_caras)
         or (select count(distinct r) from jsonb_array_elements(v_ranuras) r)<>jsonb_array_length(v_ranuras)
         or exists(select 1 from jsonb_array_elements(v_ranuras) r
                   group by r->>0 having max((r->>1)::int)+1<>count(distinct r->>1))
         or exists(select 1 from jsonb_array_elements(v_ranuras) r
                   group by r->>0,r->>1 having max((r->>2)::int)<>count(*)) then
        raise exception 'Los niveles y ranuras deben ser consecutivos y corresponder a sus caras';
      end if;

      if v_tienda then
        -- Renumerar caras cambia los códigos incluso de las ranuras que se conservan.
        if v_caras<>v_mueble.caras and exists (
          select 1 from public.exhibicion_ranura r where r.mueble_id=v_id
          and (r.bloqueo_motivo is not null or exists(select 1 from public.exhibicion_producto e where e.ranura_id=r.id))
        ) then raise exception 'Vacía y desbloquea el mueble antes de cambiar sus caras'; end if;

        if exists (
          select 1 from public.exhibicion_ranura r where r.mueble_id=v_id and r.bloqueo_motivo is not null
            and not exists (select 1 from jsonb_array_elements(v_ranuras) destino where destino=jsonb_build_array(r.cara,r.nivel,r.ranura))
        ) then raise exception 'Desbloquea las ranuras que quieres quitar'; end if;
        select coalesce(array_agg(id),'{}') into v_retirar from public.exhibicion_ranura
          where mueble_id=v_id and not exists (select 1 from jsonb_array_elements(v_ranuras) destino where destino=jsonb_build_array(cara,nivel,ranura));
        if not gemelo.tienda_vacias(v_retirar) then raise exception 'Quita los productos de las ranuras afectadas'; end if;

        delete from public.exhibicion_ranura where id=any(v_retirar);
        insert into public.exhibicion_ranura(mueble_id,cara,nivel,ranura)
          select v_id,(r->>0)::smallint,(r->>1)::smallint,(r->>2)::smallint
          from jsonb_array_elements(v_ranuras) r where not exists (select 1 from jsonb_array_elements(v_original) previo where previo=r);
      else
        if exists (
          select 1 from public.ubicacion u where u.mueble_id=v_id and u.activo and u.bloqueo_motivo is not null
            and not exists (select 1 from jsonb_array_elements(v_ranuras) destino where destino=jsonb_build_array(1,u.mueble_nivel,u.mueble_ranura))
        ) then raise exception 'Desbloquea las ranuras que quieres quitar'; end if;
        select coalesce(array_agg(id),'{}') into v_retirar from public.ubicacion
          where mueble_id=v_id and activo
            and not exists (select 1 from jsonb_array_elements(v_ranuras) destino where destino=jsonb_build_array(1,mueble_nivel,mueble_ranura));
        if not gemelo.vacias(v_retirar) then raise exception 'Quita las cajas de las ranuras afectadas'; end if;

        perform gemelo.retirar(id) from unnest(v_retirar) id;
        perform gemelo.crear_ranura(v_id,(r->>1)::int,(r->>2)::int)
          from jsonb_array_elements(v_ranuras) r where not exists (select 1 from jsonb_array_elements(v_original) previo where previo=r);
      end if;
    elsif v_caras<>v_mueble.caras then
      raise exception 'El número de caras debe corresponder a las ranuras';
    end if;

    update public.mueble set caras=v_caras,
      nombre=case when v_final->'nombre'=v_previo->'nombre' then nombre else nullif(btrim(v_final->>'nombre'),'') end,
      cara1_nota=case when v_final->'nota1'=v_previo->'nota1' then cara1_nota else nullif(btrim(v_final->>'nota1'),'') end,
      cara2_nota=case when v_final->'nota2'=v_previo->'nota2' then cara2_nota else nullif(btrim(v_final->>'nota2'),'') end
    where id=v_id;
  end loop;

  return public.gemelo_iso_guardar_estructura(p_zona_id,p_revision,p_superficie,p_muebles,p_altas,p_bajas);
end $$;
revoke all on function public.gemelo_iso_guardar_distribucion(bigint,bigint,jsonb,jsonb,jsonb,jsonb,jsonb) from anon, public;
grant execute on function public.gemelo_iso_guardar_distribucion(bigint,bigint,jsonb,jsonb,jsonb,jsonb,jsonb) to authenticated, service_role;

do $$
declare
  v_admin uuid;
  v_zona bigint;
  v_id bigint;
  v_ranura bigint;
  v_revision bigint;
  v_estado jsonb;
begin
  select id into strict v_admin from public.perfil
    where activo and rol='admin' and (sucursal_id is null or sucursal_id=(gemelo.por_ubicar()).sucursal_id)
    order by id limit 1;
  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  v_zona := public.gemelo_zona_crear('ENSAYO ISO NIVELES');
  v_id := public.gemelo_mueble_crear(v_zona,'Ensayo',1,1);
  select id into strict v_ranura from public.ubicacion where mueble_id=v_id;
  v_estado := '{"caras":1,"nombre":"Ensayo","nota1":null,"nota2":null,"ranuras":[[1,0,1]]}';
  v_revision := (public.gemelo_iso_guardar_distribucion(v_zona,0,'{"w":12,"d":10,"tiles":{}}',
    jsonb_build_array(jsonb_build_object('id',v_id,'x',1,'y',1,'w',4,'d',2,'h',180,'type','rack','turn',false,'off',false)),
    '[]','[]',jsonb_build_array(jsonb_build_object('id',v_id,'antes',v_estado,
      'despues',v_estado || '{"ranuras":[[1,0,1],[1,1,1]]}')))->>'revision')::bigint;

  if v_revision<>1 or not exists(select 1 from public.ubicacion where id=v_ranura and mueble_id=v_id)
     or (select count(*) from public.ubicacion where mueble_id=v_id and activo)<>2 then
    raise exception 'No se conservaron las ranuras esperadas';
  end if;
  raise exception 'ENSAYO OK · revisión %, niveles 2, ranura original preservada',v_revision;
end $$;
rollback;
