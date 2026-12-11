-- VERIFICACIÓN (SOLO LECTURA). No es una migración: no crea ni modifica nada.
--
-- Pegar todo en SQL Editor y ejecutar. Devuelve una fila por objeto con existe=true/false.
-- Lectura: antes de aplicar 2026-12-11_asignacion_muebles_reponedor.sql, todos los
-- prerrequisitos deben estar en true y todas las filas asignacion_muebles en false.
-- Después de aplicarla correctamente, todas las filas deben estar en true.
-- Las filas tipo guard comprueban que las RPC vigentes todavía contienen los
-- marcadores de definición que la migración exige antes de renombrar/reemplazar.

with esperado(migracion, tipo, objeto) as (values
  -- Prerrequisitos: tareas de reposición
  ('prerrequisito', 'tabla', 'public.tarea_reposicion_tienda'),
  ('prerrequisito', 'funcion', 'public.tienda_tareas_materializar'),
  ('prerrequisito', 'funcion', 'public.tienda_tareas_listar'),
  ('prerrequisito', 'funcion', 'public.tienda_tarea_tomar'),
  ('prerrequisito', 'funcion', 'public.tienda_tarea_pedir_reposicion'),
  ('prerrequisito', 'tabla', 'public.tarea_reposicion_config'),
  ('prerrequisito', 'columna', 'public.tarea_reposicion_config.umbral_base_default'),
  ('prerrequisito', 'dato', 'fila id=true en public.tarea_reposicion_config'),
  ('prerrequisito', 'esquema', 'tienda_privado'),
  ('prerrequisito', 'tabla', 'tienda_privado.contexto_reposicion'),
  ('prerrequisito', 'funcion', 'public.traslado_autorizar'),
  ('prerrequisito', 'funcion', 'public.crear_solicitud_traslado'),
  -- Prerrequisitos: helpers gemelo usados por las funciones nuevas
  ('prerrequisito', 'funcion', 'gemelo.tienda_exigir'),
  ('prerrequisito', 'funcion', 'gemelo.saldo'),
  ('prerrequisito', 'funcion', 'gemelo.tienda_piso'),
  ('prerrequisito', 'funcion', 'gemelo.tienda_sucursal'),
  ('prerrequisito', 'funcion', 'gemelo.por_ubicar'),
  ('prerrequisito', 'funcion', 'gemelo.tienda_codigo'),
  ('prerrequisito', 'funcion', 'public.app_rol_actual'),
  ('prerrequisito', 'funcion', 'auth.uid'),
  -- Prerrequisitos: conteo controlado referenciado por las RPC de tareas
  ('prerrequisito', 'tabla', 'inventario_control.sesion'),
  ('prerrequisito', 'columna', 'inventario_control.sesion.id'),
  ('prerrequisito', 'columna', 'inventario_control.sesion.ubicacion_id'),
  ('prerrequisito', 'columna', 'inventario_control.sesion.sucursal_id'),
  ('prerrequisito', 'columna', 'inventario_control.sesion.estado'),
  ('prerrequisito', 'tabla', 'inventario_control.producto'),
  ('prerrequisito', 'columna', 'inventario_control.producto.sesion_id'),
  ('prerrequisito', 'columna', 'inventario_control.producto.producto_id'),
  -- Guardas de drift (mismos marcadores que el DO de la migración)
  ('prerrequisito', 'guard', 'public.tienda_tareas_listar()'),
  ('prerrequisito', 'guard', 'public.tienda_tarea_tomar(bigint)'),
  ('asignacion_muebles', 'funcion', 'public.tienda_tareas_listar_base_20261210'),
  -- Columnas de configuración creadas por esta migración
  ('asignacion_muebles', 'columna', 'public.tarea_reposicion_config.minutos_pool'),
  ('asignacion_muebles', 'columna', 'public.tarea_reposicion_config.frecuencia_conteo_dias'),
  -- Tablas nuevas
  ('asignacion_muebles', 'tabla', 'public.tienda_sector'),
  ('asignacion_muebles', 'tabla', 'public.tienda_sector_mueble'),
  ('asignacion_muebles', 'tabla', 'public.tienda_asignacion'),
  ('asignacion_muebles', 'tabla', 'public.tienda_asignacion_plantilla'),
  ('asignacion_muebles', 'tabla', 'public.tienda_asignacion_auditoria'),
  ('asignacion_muebles', 'tabla', 'public.tienda_conteo_ciclico'),
  -- Índices nuevos
  ('asignacion_muebles', 'indice', 'public.ix_tienda_asignacion_turno'),
  ('asignacion_muebles', 'indice', 'public.ix_tienda_asignacion_sector'),
  ('asignacion_muebles', 'indice', 'public.ix_tienda_asignacion_mueble'),
  ('asignacion_muebles', 'indice', 'public.ix_tienda_conteo_ciclico_fecha'),
  -- Políticas nuevas
  ('asignacion_muebles', 'politica', 'tienda_asignacion_lectura'),
  ('asignacion_muebles', 'politica', 'tienda_asignacion_plantilla_lectura'),
  ('asignacion_muebles', 'politica', 'tienda_sector_lectura'),
  ('asignacion_muebles', 'politica', 'tienda_sector_mueble_lectura'),
  ('asignacion_muebles', 'politica', 'tienda_conteo_ciclico_lectura'),
  ('asignacion_muebles', 'politica', 'tienda_asignacion_auditoria_lectura'),
  -- Funciones/RPC nuevas o reemplazadas
  ('asignacion_muebles', 'funcion', 'public.tienda_asignacion_exigir_supervisor'),
  ('asignacion_muebles', 'funcion', 'public.tienda_sector_guardar'),
  ('asignacion_muebles', 'funcion', 'public.tienda_asignacion_guardar'),
  ('asignacion_muebles', 'funcion', 'public.tienda_asignacion_quitar'),
  ('asignacion_muebles', 'funcion', 'public.tienda_asignacion_catalogo'),
  ('asignacion_muebles', 'funcion', 'public.tienda_asignacion_plantilla_guardar'),
  ('asignacion_muebles', 'funcion', 'public.tienda_asignacion_plantilla_aplicar'),
  ('asignacion_muebles', 'funcion', 'public.tienda_turno_actual'),
  ('asignacion_muebles', 'funcion', 'public.tienda_muebles_asignados'),
  ('asignacion_muebles', 'funcion', 'public.tienda_tarea_asignada'),
  ('asignacion_muebles', 'funcion', 'public.tienda_mi_mueble'),
  ('asignacion_muebles', 'funcion', 'public.tienda_reportar_no_hay'),
  ('asignacion_muebles', 'reemplazo', 'public.tienda_tareas_listar()'),
  ('asignacion_muebles', 'reemplazo', 'public.tienda_tarea_tomar(bigint)'),
  ('asignacion_muebles', 'funcion', 'public.tienda_conteos_ciclicos_materializar'),
  ('asignacion_muebles', 'funcion', 'public.tienda_conteo_ciclico_listar'),
  ('asignacion_muebles', 'funcion', 'public.tienda_conteo_ciclico_tomar'),
  ('asignacion_muebles', 'funcion', 'public.tienda_conteo_ciclico_enviar'),
  ('asignacion_muebles', 'funcion', 'public.tienda_reponedor_indicadores')
)
select e.migracion, e.tipo, e.objeto,
  case e.tipo
    when 'columna' then exists (
      select 1 from information_schema.columns c
      where c.table_schema = split_part(e.objeto, '.', 1)
        and c.table_name = split_part(e.objeto, '.', 2)
        and c.column_name = split_part(e.objeto, '.', 3))
    when 'tabla' then to_regclass(e.objeto) is not null
    when 'indice' then to_regclass(e.objeto) is not null
    when 'esquema' then exists (select 1 from pg_namespace n where n.nspname = e.objeto)
    when 'politica' then exists (
      select 1 from pg_policies p where p.schemaname = 'public' and p.policyname = e.objeto)
    when 'dato' then case e.objeto
      when 'fila id=true en public.tarea_reposicion_config' then to_regclass('public.tarea_reposicion_config') is not null
        and (xpath('/row/n/text()', query_to_xml(
          $q$select count(*) as n from public.tarea_reposicion_config where id=true$q$, false, true, '')))[1]::text::int > 0
    end
    when 'funcion' then exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = split_part(e.objeto, '.', 1)
        and p.proname = split_part(e.objeto, '.', 2))
    when 'reemplazo' then case e.objeto
      when 'public.tienda_tareas_listar()' then (xpath('/row/n/text()', query_to_xml(
        $q$select case when to_regprocedure('public.tienda_tareas_listar()') is null then 0
          else strpos(pg_get_functiondef(to_regprocedure('public.tienda_tareas_listar()')),
            'tienda_tarea_asignada') end as n$q$, false, true, '')))[1]::text::int > 0
      when 'public.tienda_tarea_tomar(bigint)' then (xpath('/row/n/text()', query_to_xml(
        $q$select case when to_regprocedure('public.tienda_tarea_tomar(bigint)') is null then 0
          else strpos(pg_get_functiondef(to_regprocedure('public.tienda_tarea_tomar(bigint)')),
            'tienda_tarea_asignada') end as n$q$, false, true, '')))[1]::text::int > 0
    end
    when 'guard' then case e.objeto
      when 'public.tienda_tareas_listar()' then exists (
        select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'tienda_tareas_listar' and p.pronargs = 0)
        and (xpath('/row/n/text()', query_to_xml(
          $q$select case when coalesce(to_regprocedure('public.tienda_tareas_listar_base_20261210()'),
              to_regprocedure('public.tienda_tareas_listar()')) is null then 0
            else strpos(pg_get_functiondef(coalesce(to_regprocedure('public.tienda_tareas_listar_base_20261210()'),
              to_regprocedure('public.tienda_tareas_listar()'))),
              'public.tienda_tareas_materializar()') end as n$q$, false, true, '')))[1]::text::int > 0
        and (xpath('/row/n/text()', query_to_xml(
          $q$select case when coalesce(to_regprocedure('public.tienda_tareas_listar_base_20261210()'),
              to_regprocedure('public.tienda_tareas_listar()')) is null then 0
            else strpos(pg_get_functiondef(coalesce(to_regprocedure('public.tienda_tareas_listar_base_20261210()'),
              to_regprocedure('public.tienda_tareas_listar()'))),
              'reposiciones_abiertas') end as n$q$, false, true, '')))[1]::text::int > 0
      when 'public.tienda_tarea_tomar(bigint)' then exists (
        select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'tienda_tarea_tomar' and p.pronargs = 1
          and pg_get_function_identity_arguments(p.oid) = 'p_tarea_id bigint')
        and (xpath('/row/n/text()', query_to_xml(
          $q$select case when to_regprocedure('public.tienda_tarea_tomar(bigint)') is null then 0
            else strpos(pg_get_functiondef(to_regprocedure('public.tienda_tarea_tomar(bigint)')),
              'public.tienda_tareas_materializar()') end as n$q$, false, true, '')))[1]::text::int > 0
        and (xpath('/row/n/text()', query_to_xml(
          $q$select case when to_regprocedure('public.tienda_tarea_tomar(bigint)') is null then 0
            else strpos(pg_get_functiondef(to_regprocedure('public.tienda_tarea_tomar(bigint)')),
              'estado=''TOMADA''') end as n$q$, false, true, '')))[1]::text::int > 0
    end
  end as existe
from esperado e
order by existe, e.migracion, e.tipo, e.objeto;
