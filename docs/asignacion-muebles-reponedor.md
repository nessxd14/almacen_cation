# Asignación de muebles a reponedores

## Modelo y turnos

La migración `db/migrations/2026-12-11_asignacion_muebles_reponedor.sql` es nueva y **NO APLICADA**. Debe instalarse después de `2026-12-10_tareas_reposicion_tienda.sql`, que depende de las migraciones aplicadas del 9 y 10 de diciembre.

El turno operativo se guarda como fecha local de Bolivia más código `MANANA` o `TARDE`. Se usa horario de `America/La_Paz`: mañana 07:30–12:30 y tarde 14:30–21:30. El esquema `reportes_almacen.turno` no se reutiliza porque representa reportes de conteo y entrega de almacén por sucursal, no cobertura diaria de un equipo de tienda. `tienda_asignacion_plantilla` conserva una plantilla semanal por día/turno; `tienda_asignacion_plantilla_aplicar` copia sus filas a una fecha y no reemplaza asignaciones diarias que ya existan. Las asignaciones directas añadidas después son overrides aditivos.

`tienda_sector` agrupa muebles. `tienda_sector_mueble.mueble_id` es clave primaria, así que un mueble pertenece a cero o un sector. `tienda_asignacion` acepta exactamente un sector o un mueble por fila. Una asignación directa puede coexistir con una de sector; varios reponedores pueden compartir un mueble. La cobertura efectiva es la unión de muebles de sector y muebles directos.

Las asignaciones diarias copian la plantilla de forma aditiva. `tienda_asignacion_quitar(p_id bigint)` elimina con auditoría una fila de una fecha, para ajustar cobertura del día. La plantilla semanal todavía no tiene borrado de fila independiente.

## Tareas y existencias

La tarea usa la exhibición de producto en uno o más muebles. Si uno o más reponedores tienen esos muebles asignados al turno local actual, solo esas personas ven y pueden tomar la tarea durante `tarea_reposicion_config.minutos_pool` (15 por defecto). Transcurrida esa ventana, se agrega al pool general. Si no hay asignación vigente para esos muebles, va al pool inmediatamente. La toma se vuelve a validar en el servidor. No hay trigger en ventas ni en Seller y se conserva la liberación por inactividad de 15 minutos de las tareas existentes.

El saldo mostrado es el total único de Tienda PISO, compartido por todos los muebles. `tienda_mi_mueble` devuelve productos exhibidos, estado `OK`/`Bajo`/`Agotado`, el umbral derivado con la misma regla de reposición y los identificadores de tarea. `tienda_reportar_no_hay` crea o reutiliza una tarea; la pantalla deriva al flujo existente de conteo y reposición. Este RPC no escribe stock ni Kardex.

## Conteos cíclicos

La frecuencia se configura en `tarea_reposicion_config.frecuencia_conteo_dias` (7 por defecto). Al abrir Mi mueble se materializan filas idempotentes para muebles asignados ese día/turno cuando la fecha cae en el ciclo semanal desde el lunes 2000-01-03. Cada tarea es por mueble y conserva una lista de productos exhibidos. El reponedor envía un entero no negativo por producto. El sistema compara cada declaración con el PISO vigente y crea tareas de reposición en estado `DIFERENCIA` para discrepancias, disponibles para el Conteo controlado existente. El ciclo solo registra declaraciones y tareas; nunca modifica `stock_actual` ni Kardex. La materialización es perezosa; no requiere cron.

## RPCs

- `tienda_sector_guardar(p_id bigint, p_nombre text, p_muebles bigint[])`: crea/edita sector y reemplaza su membresía.
- `tienda_asignacion_guardar(p_reponedor uuid, p_fecha date, p_turno text, p_sector bigint, p_mueble bigint)`: asignación directa diaria, idempotente.
- `tienda_asignacion_plantilla_guardar(p_dia smallint, p_turno text, p_reponedor uuid, p_sector bigint, p_mueble bigint)` y `tienda_asignacion_plantilla_aplicar(p_fecha date,p_turno text)`: plantilla y copia a fecha.
- `tienda_asignacion_catalogo(p_fecha date,p_turno text)`: catálogo y cobertura para supervisión.
- `tienda_muebles_asignados(p_fecha date,p_turno text)` y `tienda_mi_mueble()`: mapa de cobertura y lista propia.
- `tienda_tareas_listar()` y `tienda_tarea_tomar(p_tarea_id bigint)`: lectura y toma con prioridad por asignación; se reemplazan con guardas contra drift de `pg_get_functiondef`.
- `tienda_reportar_no_hay(p_producto bigint)`: crea/retorna la tarea de ese producto asignado.
- `tienda_conteos_ciclicos_materializar(p_fecha date,p_turno text)`, `tienda_conteo_ciclico_listar()`, `tienda_conteo_ciclico_tomar(p_id bigint)` y `tienda_conteo_ciclico_enviar(p_id bigint,p_productos jsonb)`.
- `tienda_reponedor_indicadores(p_desde date,p_hasta date)`: resumen acotado a 366 días con tomas, completadas, medianas, escaladas, diferencias y reposiciones.

## Permisos y auditoría

Las tablas tienen RLS y grants de lectura solamente. Reponedores consultan sus asignaciones, ciclos y métricas; admin, gerente y almacenero consultan el conjunto. Los cambios pasan por RPC `SECURITY DEFINER` con `search_path` fijo y rol comprobado en servidor. Los cambios de sector/asignación y copia de plantilla dejan actor, acción, detalle y fecha en `tienda_asignacion_auditoria`. La migración no modifica Seller, existencias ni movimientos.

## Interfaz

Mi mueble se abre desde `/operaciones` (`src/ReponedorRetirar.jsx`, `src/MiMuebleTienda.jsx`) con tarjetas mobile-first. Sectores, asignación por fecha/turno, copia de plantilla y cobertura se abren desde Gemelo digital · Tienda (`src/gemelo/tienda/GemeloTienda.jsx`, `src/gemelo/tienda/AsignacionesTienda.jsx`). Ambas pantallas usan regreso con flecha accesible. Mi mueble conserva el texto del estado y usa chips verde (OK), naranja (Bajo), rojo (Agotado) y gris (otros). El diálogo supervisor apila formularios en teléfonos de 360 px, permite crear/editar sectores, asignar y quitar cobertura diaria y aplicar la plantilla. Los controles móviles de tareas y conteos tienen al menos 44 px de alto. El selector actual ofrece muebles por lista; la integración con selección espacial directa sobre cada mueble del plano queda pendiente.

El contador de la tarea tomada parte de `segundos_para_liberar`, se actualiza localmente cada 30 segundos y se sincroniza con cada consulta. Abrir la pantalla no registra actividad. La interacción renueva el plazo solo tras una respuesta exitosa del RPC de actividad; la consulta periódica cada 60 segundos (también al volver a la aplicación o actualizar) confirma la liberación y muestra un aviso, incluso si otra persona ya tomó la tarea. Llegar a cero muestra que se está comprobando el estado, sin afirmar una liberación antes de confirmarla.

La migración conserva una única definición final de `tienda_reponedor_indicadores`; sus permisos siguen excluyendo `public` y `anon`, con ejecución para `authenticated` y `service_role` y filtro propio para reponedores.

## PASO 0 y ensayo

Antes de aplicar, ejecutar únicamente las consultas comentadas en el encabezado de la migración. Verificar que las tres migraciones previas existan, que el catálogo corresponde a Tienda y comparar las definiciones reales de `tienda_tareas_listar` y `tienda_tarea_tomar` con las esperadas. Si los marcadores no coinciden, detenerse y revisar la definición completa. No se reemplaza `tienda_tareas_materializar`.

Para laboratorio, descomentar el bloque ENSAYO del final y ejecutarlo con fixtures descartables: `RAISE EXCEPTION` revierte intencionalmente el bloque. Las pruebas locales usan PGlite y datos sintéticos, nunca una base real. `node db/tests/gemelo-tienda.integration.mjs` comprueba membresía exclusiva, plantilla, autorización y la integración previa de tareas. La frecuencia de ciclo no crea trabajo hasta abrir la consulta del reponedor; `pg_cron` es opcional y no está configurado.

## Pendientes del producto

- Las asignaciones manuales son aditivas; se puede retirar una asignación diaria. Falta una acción para borrar una fila de plantilla semanal.
- Confirmar quién debe ver indicadores: hoy supervisión ve todos; el RPC permite al reponedor consultar los propios, pero su pantalla no los muestra. El desglose actual es por reponedor/mueble/sector en el rango consultado; falta decidir paginación.
- Los conteos cíclicos son una tarjeta básica por mueble; no guardan fotografías, marcas por producto ni motivo de imposibilidad de conteo.
- Confirmar si el corte semanal anclado al lunes 2000-01-03 es suficiente o si la fecha de último conteo debe ser la referencia por mueble.

- Confirmar la definición de turno: ventanas actuales 07:30–12:30 y 14:30–21:30, zona America/La_Paz; ¿se mantienen y qué cobertura corresponde fuera de ellas?
- Confirmar frecuencia predeterminada de conteo: hoy 7 días; ¿debe ser global o configurable por mueble?
- Confirmar minutos antes de pasar al pool general: hoy 15 desde creación, independientes de los 15 minutos de liberación por inactividad.
