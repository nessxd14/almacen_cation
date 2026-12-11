-- VERIFICACIÓN (SOLO LECTURA). No es una migración: no crea ni modifica nada.
--
-- Para qué: saber qué partes de 2026-12-09_gemelo_tienda.sql ya existen en la base
-- (al aplicarla salió «column "gemelo_modo" of relation "sucursal" already exists»)
-- y confirmar que 2026-12-10_en_tienda_reportes.sql todavía NO está aplicada.
--
-- Cómo: pegar todo en el SQL Editor de la base a revisar y ejecutar. Es UNA sola consulta,
-- así que el editor muestra todo en una tabla: una fila por objeto, con existe = true/false.
-- Lectura del resultado:
--   · Todas las filas de «gemelo_tienda» en true  → esa migración ya está completa: NO volver a correrla.
--   · Alguna fila de «gemelo_tienda» en false     → quedó a medias: no aplicar nada y avisar.
--   · Las filas de «en_tienda» deberían salir en false (migración nueva, aún no aplicada).

with esperado(migracion, tipo, objeto) as (values
  -- Columnas
  ('gemelo_tienda', 'columna', 'sucursal.gemelo_modo'),
  ('gemelo_tienda', 'columna', 'mueble.tipo'),
  ('gemelo_tienda', 'columna', 'mueble.caras'),
  ('gemelo_tienda', 'columna', 'mueble.plano_x'),
  ('gemelo_tienda', 'columna', 'mueble.plano_y'),
  ('gemelo_tienda', 'columna', 'mueble.plano_w'),
  ('gemelo_tienda', 'columna', 'mueble.plano_h'),
  ('gemelo_tienda', 'columna', 'mueble.cara1_nota'),
  ('gemelo_tienda', 'columna', 'mueble.cara2_nota'),
  -- Tablas
  ('gemelo_tienda', 'tabla', 'public.exhibicion_ranura'),
  ('gemelo_tienda', 'tabla', 'public.exhibicion_producto'),
  ('gemelo_tienda', 'tabla', 'public.exhibicion_hueco'),
  ('gemelo_tienda', 'tabla', 'public.exhibicion_version'),
  -- Índices
  ('gemelo_tienda', 'indice', 'public.ix_exhibicion_producto_producto'),
  ('gemelo_tienda', 'indice', 'public.ux_exhibicion_hueco_abierto'),
  -- Políticas RLS
  ('gemelo_tienda', 'politica', 'exhibicion_ranura_lectura'),
  ('gemelo_tienda', 'politica', 'exhibicion_producto_lectura'),
  ('gemelo_tienda', 'politica', 'exhibicion_hueco_lectura'),
  ('gemelo_tienda', 'politica', 'exhibicion_version_lectura'),
  -- Triggers
  ('gemelo_tienda', 'trigger', 'exhibicion_version_mueble'),
  ('gemelo_tienda', 'trigger', 'exhibicion_version_producto'),
  ('gemelo_tienda', 'trigger', 'exhibicion_version_ranura'),
  ('gemelo_tienda', 'trigger', 'tienda_sin_ubicaciones'),
  ('gemelo_tienda', 'trigger', 'tienda_zona_fija'),
  -- Funciones internas (esquema gemelo)
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_codigo'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_exigir'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_exigir_estructura'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_exigir_lectura'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_exigir_operacion'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_mueble'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_piso'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_plano'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_ranura'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_resolver_hueco'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_sin_ubicaciones'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_sucursal'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_tocar_version'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_vacias'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_zona'),
  ('gemelo_tienda', 'funcion', 'gemelo.tienda_zona_fija'),
  -- RPC públicas
  ('gemelo_tienda', 'funcion', 'public.tienda_conteo_registrar'),
  ('gemelo_tienda', 'funcion', 'public.tienda_exhibir'),
  ('gemelo_tienda', 'funcion', 'public.tienda_gemelo'),
  ('gemelo_tienda', 'funcion', 'public.tienda_mapa'),
  ('gemelo_tienda', 'funcion', 'public.tienda_marcar_hueco'),
  ('gemelo_tienda', 'funcion', 'public.tienda_mover_exhibicion'),
  ('gemelo_tienda', 'funcion', 'public.tienda_mueble_crear'),
  ('gemelo_tienda', 'funcion', 'public.tienda_mueble_editar'),
  ('gemelo_tienda', 'funcion', 'public.tienda_mueble_eliminar'),
  ('gemelo_tienda', 'funcion', 'public.tienda_mueble_plano'),
  ('gemelo_tienda', 'funcion', 'public.tienda_nivel_agregar'),
  ('gemelo_tienda', 'funcion', 'public.tienda_nivel_quitar'),
  ('gemelo_tienda', 'funcion', 'public.tienda_quitar_exhibicion'),
  ('gemelo_tienda', 'funcion', 'public.tienda_quitar_hueco'),
  ('gemelo_tienda', 'funcion', 'public.tienda_ranura_agregar'),
  ('gemelo_tienda', 'funcion', 'public.tienda_ranura_bloquear'),
  ('gemelo_tienda', 'funcion', 'public.tienda_ranura_desbloquear'),
  ('gemelo_tienda', 'funcion', 'public.tienda_ranura_quitar'),
  -- Datos iniciales
  ('gemelo_tienda', 'dato', 'sucursal Tienda en modo exhibicion'),
  ('gemelo_tienda', 'dato', 'zona TIENDA de la sucursal en exhibicion'),
  ('gemelo_tienda', 'dato', 'fila única en exhibicion_version'),
  -- Migración nueva (deberían salir en false)
  ('en_tienda', 'tabla', 'public.exhibicion_reporte'),
  ('en_tienda', 'funcion', 'gemelo.tienda_colocar_producto'),
  ('en_tienda', 'funcion', 'public.tienda_buscar_productos'),
  ('en_tienda', 'funcion', 'public.tienda_reportar_encontrado'),
  ('en_tienda', 'funcion', 'public.tienda_resolver_reporte'),
  ('en_tienda', 'funcion', 'public.tienda_reportes_pendientes'),
  ('en_tienda', 'funcion', 'public.tienda_por_validar')
)
select e.migracion, e.tipo, e.objeto,
  case e.tipo
    when 'columna' then exists (
      select 1 from information_schema.columns c
      where c.table_schema = 'public'
        and c.table_name = split_part(e.objeto, '.', 1)
        and c.column_name = split_part(e.objeto, '.', 2))
    when 'tabla' then to_regclass(e.objeto) is not null
    when 'indice' then to_regclass(e.objeto) is not null
    when 'politica' then exists (select 1 from pg_policies p where p.schemaname = 'public' and p.policyname = e.objeto)
    when 'trigger' then exists (select 1 from pg_trigger t where not t.tgisinternal and t.tgname = e.objeto)
    when 'funcion' then exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = split_part(e.objeto, '.', 1) and p.proname = split_part(e.objeto, '.', 2))
    when 'dato' then case e.objeto
      when 'sucursal Tienda en modo exhibicion' then exists (
        select 1 from information_schema.columns c
        where c.table_schema = 'public' and c.table_name = 'sucursal' and c.column_name = 'gemelo_modo')
        and (xpath('/row/n/text()', query_to_xml(
          $q$select count(*) as n from public.sucursal where nombre = 'Tienda' and gemelo_modo = 'exhibicion'$q$, false, true, '')))[1]::text::int > 0
      when 'zona TIENDA de la sucursal en exhibicion' then exists (
        select 1 from information_schema.columns c
        where c.table_schema = 'public' and c.table_name = 'sucursal' and c.column_name = 'gemelo_modo')
        and (xpath('/row/n/text()', query_to_xml(
          $q$select count(*) as n from public.almacen_zona z join public.sucursal s on s.id = z.sucursal_id
             where z.codigo = 'TIENDA' and s.gemelo_modo = 'exhibicion'$q$, false, true, '')))[1]::text::int > 0
      when 'fila única en exhibicion_version' then to_regclass('public.exhibicion_version') is not null
        and (xpath('/row/n/text()', query_to_xml(
          $q$select count(*) as n from public.exhibicion_version where id = 1$q$, false, true, '')))[1]::text::int = 1
    end
  end as existe
from esperado e
order by e.migracion desc, existe, e.tipo, e.objeto;
