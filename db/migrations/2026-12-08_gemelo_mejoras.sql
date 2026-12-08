-- Gemelo digital, segunda tanda: antigüedad del conteo, avance, historial, pedidos,
-- ubicación principal, ranuras bloqueadas y control de cambios simultáneos.
--
-- BLOQUEA EL PR: la pestaña llama a estas RPC. Aplicar ANTES del merge.
-- Requiere 2026-12-08_gemelo_digital.sql (ya aplicada).
-- NO APLICADA. La aplica Ness con el ritual: PASO 0, ensayo, laboratorio (VM) y producción.
--
-- ATENCIÓN: en el SQL Editor, BEGIN … ROLLBACK **no deshace de forma fiable**
-- CREATE [OR REPLACE] FUNCTION. Ensayar este archivo en el laboratorio y detenerse
-- antes de la sección 2 para confirmar contra qué base se está ejecutando. El ensayo
-- del final es solo DML y termina en RAISE EXCEPTION.
--
-- La app anterior sigue funcionando con esta migración aplicada: gemelo_mover y
-- gemelo_quitar aceptan las llamadas sin p_saldo_esperado, y gemelo_conteo_registrar
-- conserva su firma (p_sistema_visto es el «saldo esperado»).
--
-- ─── PASO 0 (solo lectura) ──────────────────────────────────────────────────
-- select producto_id, count(*) from public.producto_ubicacion where es_principal group by 1 having count(*) > 1;
-- select indexdef from pg_indexes where tablename = 'producto_ubicacion';
-- select p.oid::regprocedure::text from pg_proc p where p.proname in ('gemelo_mover', 'gemelo_quitar');
--
-- Resultado en producción (2026-12-08): 0 productos con dos principales y el índice
-- único parcial ux_producto_ubicacion_principal YA existe (no se crea ninguno).
-- Firmas: gemelo_mover(bigint,bigint,bigint), gemelo_quitar(bigint,bigint).

-- ─── 1. Tabla y columnas ────────────────────────────────────────────────────
-- Hechos que no son movimientos de Kardex. Los conteos siguen en gemelo_conteo
-- (CONTEO_OK queda admitido pero estas RPC no lo duplican aquí).
create table public.gemelo_evento (
  id bigint generated always as identity primary key,
  ubicacion_id bigint not null references public.ubicacion(id),
  producto_id bigint references public.producto(id) on delete cascade,
  tipo text not null check (tipo in
    ('CONTEO_OK', 'BLOQUEO', 'DESBLOQUEO', 'PRINCIPAL', 'ASIGNACION', 'QUITA_ASIGNACION')),
  detalle text,
  usuario text,
  creado_en timestamptz not null default now()
);
create index ix_gemelo_evento_ubicacion on public.gemelo_evento (ubicacion_id, creado_en desc);

alter table public.gemelo_evento enable row level security;
revoke all on public.gemelo_evento from anon, authenticated;
grant select on public.gemelo_evento to authenticated;
grant all on public.gemelo_evento to service_role;
create policy gemelo_evento_lectura on public.gemelo_evento for select to authenticated using (true);

alter table public.ubicacion
  add column bloqueo_motivo text check (bloqueo_motivo in ('Rota', 'Reservada', 'En limpieza')),
  add column bloqueo_por text,
  add column bloqueo_en timestamptz;

-- ─── 2. Funciones internas ──────────────────────────────────────────────────
create function gemelo.anotar(p_ubicacion_id bigint, p_producto_id bigint, p_tipo text, p_detalle text default null)
returns void language sql
set search_path = pg_catalog, public, pg_temp as $$
  insert into public.gemelo_evento (ubicacion_id, producto_id, tipo, detalle, usuario)
  values (p_ubicacion_id, p_producto_id, p_tipo, p_detalle, public.app_usuario(null))
$$;
revoke all on function gemelo.anotar(bigint, bigint, text, text) from public, anon;
grant execute on function gemelo.anotar(bigint, bigint, text, text) to authenticated, service_role;

-- El candado compartido sobre la fila impide que la bloqueen a mitad de la operación.
create function gemelo.exigir_libre(p_ubicacion_id bigint)
returns void language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
declare v_motivo text;
begin
  select bloqueo_motivo into v_motivo from public.ubicacion where id = p_ubicacion_id for share;
  if v_motivo is not null then
    raise exception 'Ranura bloqueada: %', v_motivo using errcode = '22023';
  end if;
end $$;
revoke all on function gemelo.exigir_libre(bigint) from public, anon;
grant execute on function gemelo.exigir_libre(bigint) to authenticated, service_role;

-- Se llama con el candado del par ya tomado. Sin saldo esperado no comprueba nada.
create function gemelo.exigir_sin_cambios(p_producto_id bigint, p_ubicacion_id bigint, p_saldo_esperado numeric)
returns void language plpgsql
set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_saldo_esperado is null then return; end if;
  if p_saldo_esperado <> gemelo.saldo(p_producto_id, p_ubicacion_id)
    or not exists (select 1 from gemelo.caja where producto_id = p_producto_id and ubicacion_id = p_ubicacion_id) then
    raise exception 'GEMELO_CAMBIO: Esta caja cambió recién (otra persona la movió o contó).'
      using errcode = 'P0001';
  end if;
end $$;
revoke all on function gemelo.exigir_sin_cambios(bigint, bigint, numeric) from public, anon;
grant execute on function gemelo.exigir_sin_cambios(bigint, bigint, numeric) to authenticated, service_role;

-- El más reciente entre: conteo del gemelo, evento CONTEO_OK y sesiones de Conteo.
create function gemelo.contado_en(p_producto_id bigint, p_ubicacion_id bigint)
returns timestamptz language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select greatest(
    (select max(g.creado_en) from public.gemelo_conteo g
      where g.producto_id = p_producto_id and g.ubicacion_id = p_ubicacion_id),
    (select max(e.creado_en) from public.gemelo_evento e
      where e.producto_id = p_producto_id and e.ubicacion_id = p_ubicacion_id and e.tipo = 'CONTEO_OK'),
    (select max(c.capturado_en) from public.conteo_fisico_inicial c
      join public.presentacion pr on pr.id = c.presentacion_id
      where c.ubicacion_id = p_ubicacion_id and pr.producto_id = p_producto_id and not c.es_no_catalogado))
$$;
revoke all on function gemelo.contado_en(bigint, bigint) from public, anon;
grant execute on function gemelo.contado_en(bigint, bigint) to authenticated, service_role;

-- Nunca contada, o hace más de 30 días calendario (hora de Bolivia).
create function gemelo.atrasada(p_contado_en timestamptz)
returns boolean language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select p_contado_en is null
    or (now() at time zone 'America/La_Paz')::date - (p_contado_en at time zone 'America/La_Paz')::date > 30
$$;
revoke all on function gemelo.atrasada(timestamptz) from public, anon;
grant execute on function gemelo.atrasada(timestamptz) to authenticated, service_role;

-- Texto de una ubicación para el historial. Sirve también para ranuras archivadas.
create function gemelo.nombre_lugar(p_ubicacion_id bigint)
returns text language sql stable
set search_path = pg_catalog, public, pg_temp as $$
  select case
      when u.es_recepcion and u.codigo_zona = 'POR UBICAR' then 'Por ubicar'
      when u.estante = 'Mueble' then u.codigo_zona || ' · ' || u.nivel || '-' || u.compartimiento
      else concat_ws(' · ', u.codigo_zona, nullif(u.estante, ''), nullif(u.nivel, ''), nullif(u.compartimiento, ''))
    end
  from public.ubicacion u where u.id = p_ubicacion_id
$$;
revoke all on function gemelo.nombre_lugar(bigint) from public, anon;
grant execute on function gemelo.nombre_lugar(bigint) to authenticated, service_role;

-- Líneas que faltan sacar de un pedido o de una venta directa abierta, en unidad base.
create view gemelo.pendiente as
select 'pedido'::text as tipo, p.id as documento_id, p.numero::text as numero, p.creado_en,
       coalesce(nullif(btrim(p.referencia), ''), c.nombre)::text as cliente,
       l.id as linea_id, l.producto_id, l.cantidad_base - coalesce(l.cantidad_despachada, 0) as pendiente_base
from public.pedido p
join public.pedido_linea l on l.pedido_id = p.id
left join public.cliente c on c.id = p.cliente_id
where p.estado::text = 'ABIERTO' and l.estado::text in ('PENDIENTE', 'POR_DESPACHAR')
  and l.producto_id is not null and l.cantidad_base - coalesce(l.cantidad_despachada, 0) > 0
union all
select 'vtd', v.id, v.numero::text, v.creado_en, c.nombre::text, l.id, l.producto_id, l.cantidad
from public.venta v
join public.venta_linea l on l.venta_id = v.id
left join public.cliente c on c.id = v.cliente_id
where v.estado::text = 'ABIERTA' and v.numero like 'VTD-%'
  and l.producto_id is not null and l.kardex_transaccion_id is null and l.cantidad > 0;

-- ─── 3. Lectura ─────────────────────────────────────────────────────────────
-- Igual que antes, más: bloqueo por ranura y, por caja, ultimo_conteo_en,
-- es_principal y lugares (sin contar Por ubicar).
create or replace function public.gemelo_zona(p_zona_id bigint)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_zona public.almacen_zona;
  v_pu public.ubicacion;
begin
  perform gemelo.exigir_lectura();
  select * into v_zona from public.almacen_zona where id = p_zona_id;
  if not found then
    raise exception 'Ese almacén ya no existe.' using errcode = 'P0002';
  end if;
  v_pu := gemelo.por_ubicar();

  return jsonb_build_object(
    'id', v_zona.id, 'codigo', v_zona.codigo, 'estado', v_zona.estado,
    'solicitado_por', v_zona.borrado_solicitado_por, 'solicitado_en', v_zona.borrado_solicitado_en,
    'muebles', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', m.id, 'letra', m.letra, 'nombre', m.nombre,
          'niveles', coalesce((
            select jsonb_agg(jsonb_build_object('nivel', n.mueble_nivel, 'ranuras', n.ranuras) order by n.mueble_nivel)
            from (
              select u.mueble_nivel, jsonb_agg(jsonb_build_object(
                  'ranura', u.mueble_ranura, 'ubicacion_id', u.id,
                  'bloqueo_motivo', u.bloqueo_motivo, 'bloqueo_por', u.bloqueo_por, 'bloqueo_en', u.bloqueo_en,
                  'cajas', coalesce((
                    select jsonb_agg(jsonb_build_object(
                        'producto_id', p.id, 'nombre', p.nombre, 'sku_interno', p.sku_interno,
                        'tipo', p.tipo, 'unidad_base', p.unidad_base, 'tamano_caja', p.tamano_caja,
                        'imagen_miniatura_url', p.imagen_miniatura_url,
                        'cantidad_base', c.cantidad_base, 'asignada', c.asignada,
                        'conteo_pendiente', gemelo.conteo_pendiente(p.id, u.id),
                        'ultimo_conteo', (
                          select jsonb_build_object('fecha', g.creado_en, 'usuario', g.usuario, 'resultado', g.resultado)
                          from public.gemelo_conteo g
                          where g.producto_id = p.id and g.ubicacion_id = u.id
                          order by g.creado_en desc, g.id desc limit 1),
                        'ultimo_conteo_en', gemelo.contado_en(p.id, u.id),
                        'es_principal', exists (select 1 from public.producto_ubicacion pu
                          where pu.producto_id = p.id and pu.ubicacion_id = u.id and pu.es_principal),
                        'lugares', (select count(*) from gemelo.caja o
                          join public.ubicacion ou on ou.id = o.ubicacion_id
                          where o.producto_id = p.id and ou.activo and not ou.excluye_disponible
                            and ou.sucursal_id = v_zona.sucursal_id and ou.id <> v_pu.id)
                      ) order by p.nombre, p.id)
                    from gemelo.caja c join public.producto p on p.id = c.producto_id
                    where c.ubicacion_id = u.id), '[]'::jsonb)
                ) order by u.mueble_ranura) as ranuras
              from public.ubicacion u
              where u.mueble_id = m.id and u.activo
              group by u.mueble_nivel
            ) n), '[]'::jsonb)
        ) order by m.orden, char_length(m.letra), m.letra)
      from public.mueble m where m.zona_id = v_zona.id
    ), '[]'::jsonb));
end $$;
revoke all on function public.gemelo_zona(bigint) from public, anon;
grant execute on function public.gemelo_zona(bigint) to authenticated, service_role;

-- Igual que antes, más es_principal en cada lugar.
create or replace function public.gemelo_producto(p_producto_id bigint)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_pu public.ubicacion;
  v_producto jsonb;
begin
  perform gemelo.exigir_lectura();
  v_pu := gemelo.por_ubicar();
  select jsonb_build_object(
      'producto_id', p.id, 'nombre', p.nombre, 'sku_interno', p.sku_interno, 'tipo', p.tipo,
      'unidad_base', p.unidad_base, 'tamano_caja', p.tamano_caja,
      'imagen_url', p.imagen_url, 'imagen_miniatura_url', p.imagen_miniatura_url)
    into v_producto
  from public.producto p where p.id = p_producto_id;
  if v_producto is null then
    raise exception 'Ese producto no existe.' using errcode = 'P0002';
  end if;

  return v_producto || jsonb_build_object(
    'por_ubicar_base', gemelo.saldo(p_producto_id, v_pu.id),
    'lugares', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.orden_tipo, r.zona, r.codigo, r.ubicacion_id)
      from (
        select c.ubicacion_id, c.cantidad_base,
               case when m.id is not null then 'ranura' when u.id = v_pu.id then 'por_ubicar' else 'otra' end as tipo,
               case when m.id is not null then 1 when u.id = v_pu.id then 2 else 3 end as orden_tipo,
               z.id as zona_id, coalesce(z.codigo, u.codigo_zona::text) as zona, m.id as mueble_id,
               m.letra || '-' || u.mueble_nivel || '-' || u.mueble_ranura as codigo,
               u.codigo_zona, u.estante, u.nivel, u.compartimiento,
               exists (select 1 from public.producto_ubicacion pu
                 where pu.producto_id = p_producto_id and pu.ubicacion_id = u.id and pu.es_principal) as es_principal,
               case when m.id is not null then gemelo.conteo_pendiente(p_producto_id, u.id) end as conteo_pendiente
        from gemelo.caja c
        join public.ubicacion u on u.id = c.ubicacion_id and u.activo
        left join public.mueble m on m.id = u.mueble_id
        left join public.almacen_zona z on z.id = m.zona_id
        where c.producto_id = p_producto_id and u.sucursal_id = v_pu.sucursal_id and not u.excluye_disponible
          and (m.id is not null or c.cantidad_base <> 0)
      ) r), '[]'::jsonb));
end $$;
revoke all on function public.gemelo_producto(bigint) from public, anon;
grant execute on function public.gemelo_producto(bigint) to authenticated, service_role;

-- p_zona_id null = todos los almacenes (inicio del modo celular).
create function public.gemelo_contar_hoy(p_zona_id bigint default null, p_limit int default 6)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_resultado jsonb;
begin
  perform gemelo.exigir_lectura();
  with cajas as materialized (
    select c.producto_id, c.ubicacion_id, p.nombre, z.id as zona_id, z.codigo as zona, m.id as mueble_id,
           m.letra || '-' || u.mueble_nivel || '-' || u.mueble_ranura as codigo,
           gemelo.contado_en(c.producto_id, c.ubicacion_id) as ultimo_conteo_en,
           (select count(*) from public.kardex_transacciones k
             where k.producto_id = c.producto_id and k.ubicacion_id = c.ubicacion_id
               and k.creado_en >= now() - interval '30 days') as movimientos
    from public.almacen_zona z
    join public.mueble m on m.zona_id = z.id
    join public.ubicacion u on u.mueble_id = m.id and u.activo
    join gemelo.caja c on c.ubicacion_id = u.id
    join public.producto p on p.id = c.producto_id
    where z.sucursal_id = (gemelo.por_ubicar()).sucursal_id and (p_zona_id is null or z.id = p_zona_id)
  )
  select jsonb_build_object(
    'atrasadas', (select count(*) from cajas where gemelo.atrasada(ultimo_conteo_en)),
    'cajas', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.ultimo_conteo_en asc nulls first, t.movimientos desc, t.zona, t.codigo, t.nombre)
      from (select * from cajas
        order by ultimo_conteo_en asc nulls first, movimientos desc, zona, codigo, nombre
        limit least(greatest(coalesce(p_limit, 6), 1), 100)) t), '[]'::jsonb))
  into v_resultado;
  return v_resultado;
end $$;
revoke all on function public.gemelo_contar_hoy(bigint, int) from public, anon;
grant execute on function public.gemelo_contar_hoy(bigint, int) to authenticated, service_role;

-- Cuánto de Almacén Central ya está en ranuras (en unidades). floor: no dice 100 %
-- mientras quede algo en Por ubicar.
create function public.gemelo_avance()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_pu public.ubicacion;
  v_ranuras numeric;
  v_cajas bigint;
  v_pendiente numeric;
  v_cajas_pendientes bigint;
begin
  perform gemelo.exigir_lectura();
  v_pu := gemelo.por_ubicar();
  select coalesce(sum(greatest(c.cantidad_base, 0)), 0), count(*) into v_ranuras, v_cajas
  from gemelo.caja c
  join public.ubicacion u on u.id = c.ubicacion_id and u.activo and u.mueble_id is not null
  where u.sucursal_id = v_pu.sucursal_id;
  select coalesce(sum(cantidad_base), 0), count(*) into v_pendiente, v_cajas_pendientes
  from public.stock_actual where ubicacion_id = v_pu.id and cantidad_base > 0;

  return jsonb_build_object(
    'unidades_ranuras', v_ranuras, 'cajas_ranuras', v_cajas,
    'unidades_por_ubicar', v_pendiente, 'cajas_por_ubicar', v_cajas_pendientes,
    'porcentaje', case when v_ranuras + v_pendiente = 0 then 0
      else floor(100 * v_ranuras / (v_ranuras + v_pendiente)) end);
end $$;
revoke all on function public.gemelo_avance() from public, anon;
grant execute on function public.gemelo_avance() to authenticated, service_role;

-- Kardex de la ranura + conteos + eventos, del más nuevo al más viejo.
create function public.gemelo_historial_ranura(p_ubicacion_id bigint, p_limit int default 20)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.exigir_lectura();
  if not exists (select 1 from public.ubicacion where id = p_ubicacion_id and mueble_id is not null) then
    raise exception 'Esa ranura ya no existe. Actualiza el plano.' using errcode = 'P0002';
  end if;

  return coalesce((
    with movimientos as (
      select k.id, k.producto_id, k.cantidad, k.cantidad_origen, k.tipo_movimiento::text as tipo,
             k.traslado_grupo_id, k.creado_en, k.creado_por,
             sum(k.cantidad) over (partition by k.producto_id order by k.creado_en, k.id) as saldo
      from public.kardex_transacciones k
      where k.ubicacion_id = p_ubicacion_id
    ), filas as (
      select k.creado_en as en, k.creado_por::text as usuario, k.id as orden,
        case k.tipo
          when 'TRASLADO' then
            -- cantidad_origen negativa = se movió un saldo negativo: los signos van al revés.
            case when (k.cantidad > 0) = (coalesce(k.cantidad_origen, 1) > 0)
              then 'Colocó ' || p.nombre || ' desde ' || coalesce(o.lugar, 'otra ubicación')
              else 'Sacó ' || p.nombre || ' hacia ' || coalesce(o.lugar, 'otra ubicación')
            end
          when 'AJUSTE' then
            case when exists (select 1 from public.gemelo_conteo g where g.kardex_id = k.id)
              then 'Ajuste por conteo · ' else 'Ajuste · ' end
            || p.nombre || ': ' || trim_scale(k.saldo - k.cantidad) || ' → ' || trim_scale(k.saldo)
          when 'ENTRADA' then 'Entrada · ' || p.nombre || ': ' || trim_scale(k.cantidad)
          when 'SALIDA' then 'Salida · ' || p.nombre || ': ' || trim_scale(abs(k.cantidad))
          else initcap(replace(k.tipo, '_', ' ')) || ' · ' || p.nombre || ': ' || trim_scale(k.cantidad)
        end as texto
      from movimientos k
      join public.producto p on p.id = k.producto_id
      left join lateral (
        select gemelo.nombre_lugar(x.ubicacion_id) as lugar from public.kardex_transacciones x
        where k.traslado_grupo_id is not null and x.traslado_grupo_id = k.traslado_grupo_id
          and x.producto_id = k.producto_id and x.ubicacion_id <> p_ubicacion_id
        limit 1
      ) o on true
      union all
      select g.creado_en, g.usuario, g.id, 'Conteo correcto · ' || p.nombre
      from public.gemelo_conteo g join public.producto p on p.id = g.producto_id
      where g.ubicacion_id = p_ubicacion_id and g.resultado = 'CORRECTO'
      union all
      select e.creado_en, e.usuario, e.id,
        case e.tipo
          when 'BLOQUEO' then 'Bloqueó la ranura · ' || coalesce(e.detalle, '')
          when 'DESBLOQUEO' then 'Desbloqueó la ranura'
          when 'PRINCIPAL' then 'Marcó ubicación principal · ' || p.nombre
          when 'ASIGNACION' then 'Asignó ' || p.nombre || ' a la ranura'
          when 'QUITA_ASIGNACION' then 'Quitó ' || p.nombre || ' de la ranura'
          else 'Conteo correcto · ' || p.nombre
        end
      from public.gemelo_evento e left join public.producto p on p.id = e.producto_id
      where e.ubicacion_id = p_ubicacion_id
    )
    select jsonb_agg(jsonb_build_object('en', t.en, 'usuario', t.usuario, 'texto', t.texto) order by t.en desc, t.orden desc)
    from (select * from filas order by en desc, orden desc limit least(greatest(coalesce(p_limit, 20), 1), 100)) t
  ), '[]'::jsonb);
end $$;
revoke all on function public.gemelo_historial_ranura(bigint, int) from public, anon;
grant execute on function public.gemelo_historial_ranura(bigint, int) to authenticated, service_role;

-- Pedidos y ventas directas con líneas pendientes, para «Ubicar pedido».
create function public.gemelo_pedidos_abiertos(p_texto text default null, p_limit int default 30)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_texto text := btrim(coalesce(p_texto, ''));
  v_patron text;
begin
  perform gemelo.exigir_lectura();
  v_patron := '%' || replace(replace(replace(v_texto, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return coalesce((
    select jsonb_agg(to_jsonb(t) order by t.creado_en desc, t.id desc)
    from (
      select x.tipo, x.documento_id as id, x.numero, x.cliente, x.creado_en, count(*) as lineas
      from gemelo.pendiente x
      where v_texto = '' or x.numero ilike v_patron or x.cliente ilike v_patron
      group by x.tipo, x.documento_id, x.numero, x.cliente, x.creado_en
      order by x.creado_en desc, x.documento_id desc
      limit least(greatest(coalesce(p_limit, 30), 1), 100)
    ) t), '[]'::jsonb);
end $$;
revoke all on function public.gemelo_pedidos_abiertos(text, int) from public, anon;
grant execute on function public.gemelo_pedidos_abiertos(text, int) to authenticated, service_role;

-- Dónde sacar cada línea: la ranura principal con stock; si no, la de más stock.
create function public.gemelo_ubicar_pedido(p_tipo text, p_id bigint)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_numero text;
  v_cliente text;
  v_sucursal bigint;
begin
  perform gemelo.exigir_lectura();
  if p_tipo is null or p_tipo not in ('pedido', 'vtd') then
    raise exception 'Tipo de documento inválido.' using errcode = '22023';
  end if;
  v_sucursal := (gemelo.por_ubicar()).sucursal_id;

  if p_tipo = 'pedido' then
    select p.numero, coalesce(nullif(btrim(p.referencia), ''), c.nombre) into v_numero, v_cliente
    from public.pedido p left join public.cliente c on c.id = p.cliente_id where p.id = p_id;
  else
    select v.numero, c.nombre into v_numero, v_cliente
    from public.venta v left join public.cliente c on c.id = v.cliente_id where v.id = p_id;
  end if;
  if v_numero is null then
    raise exception 'Ese pedido no existe.' using errcode = 'P0002';
  end if;

  return jsonb_build_object('tipo', p_tipo, 'id', p_id, 'numero', v_numero, 'cliente', v_cliente,
    'lineas', coalesce((
      select jsonb_agg(jsonb_build_object(
          'n', l.n, 'producto_id', l.producto_id, 'nombre', pr.nombre, 'unidad_base', pr.unidad_base,
          'cantidad_pendiente_base', l.pendiente_base,
          'ubicacion_id', r.ubicacion_id, 'zona_id', r.zona_id, 'zona', r.zona, 'mueble_id', r.mueble_id, 'codigo', r.codigo,
          'cantidad_en_ranura', r.cantidad_base,
          'otras_ubicaciones', greatest(coalesce(r.total, 0) - 1, 0)
        ) order by l.n)
      from (
        select row_number() over (order by x.linea_id) as n, x.producto_id, x.pendiente_base
        from gemelo.pendiente x where x.tipo = p_tipo and x.documento_id = p_id
      ) l
      join public.producto pr on pr.id = l.producto_id
      left join lateral (
        select c.ubicacion_id, c.cantidad_base, z.id as zona_id, z.codigo as zona, m.id as mueble_id,
               m.letra || '-' || u.mueble_nivel || '-' || u.mueble_ranura as codigo,
               count(*) over () as total
        from gemelo.caja c
        join public.ubicacion u on u.id = c.ubicacion_id and u.activo
        join public.mueble m on m.id = u.mueble_id
        join public.almacen_zona z on z.id = m.zona_id
        left join public.producto_ubicacion pu on pu.producto_id = c.producto_id and pu.ubicacion_id = c.ubicacion_id
        where c.producto_id = l.producto_id and z.sucursal_id = v_sucursal
        order by (coalesce(pu.es_principal, false) and c.cantidad_base > 0) desc, c.cantidad_base desc, c.ubicacion_id
        limit 1
      ) r on true
    ), '[]'::jsonb));
end $$;
revoke all on function public.gemelo_ubicar_pedido(text, bigint) from public, anon;
grant execute on function public.gemelo_ubicar_pedido(text, bigint) to authenticated, service_role;

-- Dónde queda una ranura: lo que necesita el celular al leer su QR (GEMELO:U:{id}).
create function public.gemelo_ranura_ver(p_ubicacion_id bigint)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_resultado jsonb;
begin
  perform gemelo.exigir_lectura();
  select jsonb_build_object('ubicacion_id', u.id, 'zona_id', z.id, 'zona', z.codigo, 'mueble_id', m.id,
      'codigo', m.letra || '-' || u.mueble_nivel || '-' || u.mueble_ranura)
    into v_resultado
  from public.ubicacion u
  join public.mueble m on m.id = u.mueble_id
  join public.almacen_zona z on z.id = m.zona_id
  where u.id = p_ubicacion_id and u.activo and z.sucursal_id = (gemelo.por_ubicar()).sucursal_id;
  if v_resultado is null then
    raise exception 'Esa ranura ya no existe. Actualiza el plano.' using errcode = 'P0002';
  end if;
  return v_resultado;
end $$;
revoke all on function public.gemelo_ranura_ver(bigint) from public, anon;
grant execute on function public.gemelo_ranura_ver(bigint) to authenticated, service_role;

-- ─── 4. Cajas y ranuras ─────────────────────────────────────────────────────
create function public.gemelo_ranura_bloquear(p_ubicacion_id bigint, p_motivo text)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.exigir(array['admin'], 'Solo un administrador puede bloquear ranuras');
  if p_motivo is null or p_motivo not in ('Rota', 'Reservada', 'En limpieza') then
    raise exception 'Motivo de bloqueo inválido.' using errcode = '22023';
  end if;
  perform 1 from gemelo.ranura(p_ubicacion_id);
  update public.ubicacion
  set bloqueo_motivo = p_motivo, bloqueo_por = public.app_usuario(null), bloqueo_en = now()
  where id = p_ubicacion_id and bloqueo_motivo is distinct from p_motivo;
  if found then
    perform gemelo.anotar(p_ubicacion_id, null, 'BLOQUEO', p_motivo);
  end if;
end $$;
revoke all on function public.gemelo_ranura_bloquear(bigint, text) from public, anon;
grant execute on function public.gemelo_ranura_bloquear(bigint, text) to authenticated, service_role;

create function public.gemelo_ranura_desbloquear(p_ubicacion_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.exigir(array['admin'], 'Solo un administrador puede bloquear ranuras');
  perform 1 from gemelo.ranura(p_ubicacion_id);
  update public.ubicacion set bloqueo_motivo = null, bloqueo_por = null, bloqueo_en = null
  where id = p_ubicacion_id and bloqueo_motivo is not null;
  if found then
    perform gemelo.anotar(p_ubicacion_id, null, 'DESBLOQUEO');
  end if;
end $$;
revoke all on function public.gemelo_ranura_desbloquear(bigint) from public, anon;
grant execute on function public.gemelo_ranura_desbloquear(bigint) to authenticated, service_role;

create function public.gemelo_marcar_principal(p_producto_id bigint, p_ubicacion_id bigint)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
begin
  perform gemelo.exigir_operacion();
  perform 1 from gemelo.ranura(p_ubicacion_id);
  if not exists (select 1 from gemelo.caja where producto_id = p_producto_id and ubicacion_id = p_ubicacion_id) then
    raise exception 'Esa caja ya no está en la ranura. Actualiza el plano.' using errcode = 'P0002';
  end if;
  perform 1 from public.producto_ubicacion where producto_id = p_producto_id for update;
  if exists (select 1 from public.producto_ubicacion
    where producto_id = p_producto_id and ubicacion_id = p_ubicacion_id and es_principal) then
    return;
  end if;
  perform gemelo.asignar(p_producto_id, p_ubicacion_id, true);
  perform gemelo.anotar(p_ubicacion_id, p_producto_id, 'PRINCIPAL');
end $$;
revoke all on function public.gemelo_marcar_principal(bigint, bigint) from public, anon;
grant execute on function public.gemelo_marcar_principal(bigint, bigint) to authenticated, service_role;

-- Igual que antes, más: rechaza la ranura bloqueada y anota la asignación sin stock.
create or replace function public.gemelo_colocar(
  p_producto_id bigint, p_ubicacion_destino bigint, p_cantidad_base numeric, p_origen bigint default null
) returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_pu public.ubicacion;
  v_origen bigint;
  v_destino record;
  v_principal boolean;
begin
  perform gemelo.exigir_operacion();
  if p_cantidad_base is null or not (p_cantidad_base >= 0 and p_cantidad_base < 'Infinity'::numeric) then
    raise exception 'Indica una cantidad válida (0 o más).' using errcode = '22023';
  end if;
  v_pu := gemelo.por_ubicar();
  v_origen := coalesce(p_origen, v_pu.id);
  select * into v_destino from gemelo.ranura(p_ubicacion_destino);
  perform gemelo.exigir_libre(p_ubicacion_destino);

  if p_cantidad_base > 0 then
    if not exists (select 1 from gemelo.origen where id = v_origen) then
      raise exception 'Desde ese origen no se puede traer stock.' using errcode = '22023';
    end if;
    perform gemelo.trasladar(p_producto_id, v_origen, p_ubicacion_destino, p_cantidad_base,
      'GEMELO ' || v_destino.zona || ' · ' || v_destino.codigo);
    -- Una ubicación anterior que queda en cero deja de ser ubicación del producto,
    -- y si era la principal, la ranura hereda esa marca.
    if v_origen <> v_pu.id and gemelo.saldo(p_producto_id, v_origen) = 0 then
      delete from public.producto_ubicacion where producto_id = p_producto_id and ubicacion_id = v_origen
      returning es_principal into v_principal;
    end if;
  elsif not exists (select 1 from gemelo.caja where producto_id = p_producto_id and ubicacion_id = p_ubicacion_destino) then
    perform gemelo.anotar(p_ubicacion_destino, p_producto_id, 'ASIGNACION');
  end if;
  perform gemelo.asignar(p_producto_id, p_ubicacion_destino, coalesce(v_principal, false));
end $$;
revoke all on function public.gemelo_colocar(bigint, bigint, numeric, bigint) from public, anon;
grant execute on function public.gemelo_colocar(bigint, bigint, numeric, bigint) to authenticated, service_role;

-- Cambia la lista de parámetros: primero DROP (firmas leídas de pg_proc en el PASO 0).
drop function public.gemelo_mover(bigint, bigint, bigint);
create function public.gemelo_mover(
  p_producto_id bigint, p_origen bigint, p_destino bigint, p_saldo_esperado numeric default null
) returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_destino record;
  v_saldo numeric;
  v_principal boolean;
begin
  perform gemelo.exigir_operacion();
  if p_origen = p_destino then
    raise exception 'La caja ya está en esa ranura.' using errcode = '22023';
  end if;
  perform 1 from gemelo.ranura(p_origen);
  select * into v_destino from gemelo.ranura(p_destino);
  perform gemelo.exigir_libre(p_destino);
  perform gemelo.bloquear(p_producto_id, p_origen, p_destino);
  perform gemelo.exigir_sin_cambios(p_producto_id, p_origen, p_saldo_esperado);

  v_saldo := gemelo.saldo(p_producto_id, p_origen);
  select es_principal into v_principal from public.producto_ubicacion
  where producto_id = p_producto_id and ubicacion_id = p_origen;
  if v_principal is null and v_saldo = 0 then
    raise exception 'Esa caja ya no está en la ranura de origen. Actualiza el plano.' using errcode = 'P0002';
  end if;

  perform gemelo.trasladar(p_producto_id, p_origen, p_destino, v_saldo,
    'GEMELO ' || v_destino.zona || ' · ' || v_destino.codigo);
  delete from public.producto_ubicacion where producto_id = p_producto_id and ubicacion_id = p_origen;
  perform gemelo.asignar(p_producto_id, p_destino, coalesce(v_principal, false));
  -- Sin saldo no hay Kardex: el cambio de lugar queda en los eventos.
  if v_saldo = 0 then
    perform gemelo.anotar(p_origen, p_producto_id, 'QUITA_ASIGNACION');
    perform gemelo.anotar(p_destino, p_producto_id, 'ASIGNACION');
  end if;
end $$;
revoke all on function public.gemelo_mover(bigint, bigint, bigint, numeric) from public, anon;
grant execute on function public.gemelo_mover(bigint, bigint, bigint, numeric) to authenticated, service_role;

drop function public.gemelo_quitar(bigint, bigint);
create function public.gemelo_quitar(p_producto_id bigint, p_ubicacion_id bigint, p_saldo_esperado numeric default null)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ranura record;
  v_pu public.ubicacion;
  v_saldo numeric;
begin
  perform gemelo.exigir_operacion();
  select * into v_ranura from gemelo.ranura(p_ubicacion_id);
  v_pu := gemelo.por_ubicar();
  perform gemelo.bloquear(p_producto_id, p_ubicacion_id, v_pu.id);
  perform gemelo.exigir_sin_cambios(p_producto_id, p_ubicacion_id, p_saldo_esperado);
  v_saldo := gemelo.saldo(p_producto_id, p_ubicacion_id);
  perform gemelo.trasladar(p_producto_id, p_ubicacion_id, v_pu.id, v_saldo,
    'GEMELO ' || v_ranura.zona || ' · ' || v_ranura.codigo || ' a POR UBICAR');
  delete from public.producto_ubicacion where producto_id = p_producto_id and ubicacion_id = p_ubicacion_id;
  if found and v_saldo = 0 then
    perform gemelo.anotar(p_ubicacion_id, p_producto_id, 'QUITA_ASIGNACION');
  end if;
end $$;
revoke all on function public.gemelo_quitar(bigint, bigint, numeric) from public, anon;
grant execute on function public.gemelo_quitar(bigint, bigint, numeric) to authenticated, service_role;

-- Misma firma. El cambio de saldo ahora avisa con GEMELO_CAMBIO.
create or replace function public.gemelo_conteo_registrar(
  p_producto_id bigint, p_ubicacion_id bigint, p_contado_base numeric, p_sistema_visto numeric default null
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ranura record;
  v_sistema numeric;
  v_kardex bigint;
  v_resultado text := 'CORRECTO';
begin
  perform gemelo.exigir_operacion();
  if p_contado_base is null or not (p_contado_base >= 0 and p_contado_base < 'Infinity'::numeric) then
    raise exception 'Indica una cantidad contada válida (0 o más).' using errcode = '22023';
  end if;
  select * into v_ranura from gemelo.ranura(p_ubicacion_id);
  perform gemelo.bloquear(p_producto_id, p_ubicacion_id);
  perform gemelo.exigir_sin_cambios(p_producto_id, p_ubicacion_id, p_sistema_visto);
  if not exists (select 1 from gemelo.caja where producto_id = p_producto_id and ubicacion_id = p_ubicacion_id) then
    raise exception 'Esa caja ya no está en la ranura. Actualiza el plano.' using errcode = 'P0002';
  end if;

  v_sistema := gemelo.saldo(p_producto_id, p_ubicacion_id);
  if p_contado_base <> v_sistema then
    v_resultado := 'AJUSTE';
    v_kardex := public.registrar_ajuste(p_producto_id, p_ubicacion_id, p_contado_base,
      'Ajuste por conteo · Gemelo digital', 'GEMELO ' || v_ranura.zona || ' · ' || v_ranura.codigo);
  end if;

  insert into public.gemelo_conteo (
    producto_id, ubicacion_id, cantidad_sistema_base, cantidad_contada_base, resultado, kardex_id, usuario
  ) values (p_producto_id, p_ubicacion_id, v_sistema, p_contado_base, v_resultado, v_kardex, public.app_usuario(null));

  return jsonb_build_object('resultado', v_resultado, 'sistema', v_sistema, 'contado', p_contado_base, 'kardex_id', v_kardex);
end $$;
revoke all on function public.gemelo_conteo_registrar(bigint, bigint, numeric, numeric) from public, anon;
grant execute on function public.gemelo_conteo_registrar(bigint, bigint, numeric, numeric) to authenticated, service_role;

notify pgrst, 'reload schema';

-- ─── ENSAYO de comportamiento (laboratorio, con la migración ya aplicada) ────
-- Copiar sin el comentario. Es solo DML y termina SIEMPRE en RAISE EXCEPTION.
/*
do $ensayo2$
declare
  v_admin uuid; v_zona bigint; v_mueble bigint; v_a bigint; v_b bigint; v_producto bigint; v_pu bigint;
  v_k0 bigint; v_k1 bigint; v_principales bigint; v_e1 text; v_e2 text; v_e3 text; v_avance jsonb;
begin
  select id into v_admin from perfil where rol = 'admin' and activo and sucursal_id is null limit 1;
  select id into v_pu from ubicacion where es_recepcion and codigo_zona = 'POR UBICAR';
  select producto_id into v_producto from stock_actual where ubicacion_id = v_pu and cantidad_base >= 5 limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);
  perform set_config('request.jwt.claim.sub', v_admin::text, true);

  v_zona := gemelo_zona_crear('ENSAYO MEJORAS');
  v_mueble := gemelo_mueble_crear(v_zona, null, 1, 2);
  select id into v_a from ubicacion where mueble_id = v_mueble and mueble_ranura = 1;
  select id into v_b from ubicacion where mueble_id = v_mueble and mueble_ranura = 2;
  perform gemelo_colocar(v_producto, v_a, 5);

  perform gemelo_ranura_bloquear(v_b, 'Rota');
  begin perform gemelo_colocar(v_producto, v_b, 1); exception when others then v_e1 := sqlerrm; end;
  begin perform gemelo_mover(v_producto, v_a, v_b, 5); exception when others then v_e2 := sqlerrm; end;
  perform gemelo_ranura_desbloquear(v_b);

  select count(*) into v_k0 from kardex_transacciones where ubicacion_id in (v_a, v_b);
  begin perform gemelo_mover(v_producto, v_a, v_b, 999); exception when others then v_e3 := sqlerrm; end;
  select count(*) into v_k1 from kardex_transacciones where ubicacion_id in (v_a, v_b);

  perform gemelo_colocar(v_producto, v_b, 0);
  perform gemelo_marcar_principal(v_producto, v_a);
  perform gemelo_marcar_principal(v_producto, v_b);
  select count(*) into v_principales from producto_ubicacion where producto_id = v_producto and es_principal;
  v_avance := gemelo_avance();

  raise exception 'ENSAYO2: colocar «%»; mover «%»; esperado distinto «%»; kardex % -> % (esperado igual); principales % (esperado 1); historial %; contar hoy %; avance %',
    v_e1, v_e2, v_e3, v_k0, v_k1, v_principales,
    jsonb_array_length(gemelo_historial_ranura(v_b)), gemelo_contar_hoy(v_zona)->'atrasadas', v_avance->'porcentaje';
end $ensayo2$;
*/
