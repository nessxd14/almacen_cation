# Tareas de reposición de Tienda

## Alcance y generación

El ledger PISO es una referencia de control para exhibición y revisión; las ventas del Seller siguen siendo libres. La migración no instala triggers ni agrega trabajo al camino de venta. `tienda_tareas_materializar()` calcula tareas al abrir/actualizar la bandeja y al tomar una tarea. Una espera o caída de este flujo no puede impedir una venta.

Solo se incluyen productos de `exhibicion_producto`. El umbral se guarda en unidades base: `producto_sucursal.stock_min` de Tienda cuando es mayor que cero; en otro caso `max(tarea_reposicion_config.umbral_base_default, factor_unidad_base de la presentación activa con mayor factor)`. El valor inicial configurable es 5. Sin presentación no base activa se usa factor 1. La comparación es estricta: saldo PISO `< umbral`; igualdad no genera tarea. La tarea y la tarjeta muestran el umbral y su origen, por ejemplo `mínimo configurado` o `por presentación: Caja x10`.

Revisé las migraciones de presentaciones (`2026-07-12_presentaciones_paquete.sql`, `2026-07-14_presentacion_activo.sql`), el flag `producto_sucursal.se_vende` y el paso de `presentacion_id` del POS/Caja a las líneas de venta (por ejemplo `supabase/migrations/20261017140005_caja_almacen_operacion_unica.sql`). `presentacion` es catálogo por producto; no encontramos una presentación preferida por sucursal/Tienda. La línea de venta conserva la presentación que seleccionó el operador, por eso usamos la presentación activa de mayor factor como aproximación conservadora para tareas. Si Tienda vende habitualmente un empaque menor que otro activo del catálogo, conviene añadir una preferencia explícita por sucursal.

Esto se alinea con `tienda_gemelo()` cuando `para_reponer` evalúa saldo menor que un mínimo positivo. El gemelo también prioriza huecos y no crea alertas sin mínimo; las tareas añaden el umbral derivado de presentación y no exigen que exista un reporte de hueco.

## Estados y vencimiento

`DISPONIBLE` → `TOMADA` → `CONFIRMADO` → `PEDIDA`, o desde `TOMADA` a `DIFERENCIA`. Una recuperación sobre el umbral, la retirada de exhibición o el traslado terminado cierra como `OBSOLETA` o `REPUESTA`. La diferencia queda abierta mientras supervisión investiga. El índice único parcial mantiene como máximo una tarea activa por producto.

Tomar, contar, pedir y `tienda_tarea_actividad` actualizan `ultima_actividad_en`. El cliente limita el touch a una llamada por minuto y lo manda al abrir o editar el formulario. Tras 15 minutos sin actividad, `TOMADA` vuelve a `DISPONIBLE`. Una `CONFIRMADO` sin traslado también vuelve a disponible y exige un conteo nuevo, porque las ventas pudieron cambiar el ledger. El conteo anterior se agrega a `historial_conteos`; `liberaciones` y `liberada_en` registran la liberación. La expiración es perezosa y se procesa al materializar, listar o tomar, sin cron. Supervisión puede liberar manualmente con motivo.

Un conteo `cantidad_contada <= stock_sistema` es `CONFIRMADO`; una cantidad superior es `DIFERENCIA` para supervisión. Ninguno cambia `stock_actual` ni Kardex. Desde una diferencia, supervisión abre Conteo Controlado como verificación parcial del producto en Tienda PISO usando el `operar_conteo` existente. La tarea guarda el id y muestra el estado de la sesión. Solo cuando la sesión queda `APLICADA` la tarea se cierra automáticamente al listar. Si se cancela, la diferencia permanece para reintentar el conteo o cerrar con nota. Solo el flujo controlado y sus aprobaciones pueden cambiar stock.

El motor de Conteo Controlado ya admite admin, gerente y almacenero, ubicaciones físicas y alcance parcial, sujeto a la sucursal del perfil. Un almacenero asignado a otra sucursal no puede iniciar el conteo de Tienda; la UI lo indica y pide a un gerente/administrador (o almacenero asignado a Tienda) que lo abra. El cambio mínimo futuro sería una migración nueva que ajuste solo esa validación para permitir a almacenero abrir verificación parcial en PISO, conservando las reglas actuales de aprobación/aplicación. Esta entrega no modifica el motor controlado aplicado.

## Reposición y permisos

La cantidad sugerida apunta a `2 × umbral - cantidad_contada`, redondeada hacia arriba a una presentación completa y limitada a paquetes completos disponibles en Almacén. Si no alcanza para un paquete entero, la sugerencia es cero; se puede editar. El RPC recibe `p_cantidad_base`, porque `crear_solicitud_traslado` guarda esa unidad. Así se conserva la preparación, QR y retiro existentes.

El rol reponedor no recibe permiso general de traslado. `tienda_tarea_pedir_reposicion` verifica que el actor sea reponedor, la tarea esté confirmada por ese mismo usuario, el destino sea Tienda, exista disponible suficiente y no haya otro traslado abierto del producto. Inserta un contexto no accesible al cliente, llama a `crear_solicitud_traslado` existente y borra ese contexto dentro de la misma transacción. La nueva versión de `traslado_autorizar` admite al reponedor solo si ese contexto interno liga al actor, la tarea confirmada y Tienda; una llamada directa al RPC de traslados sigue rechazada. El traslado conserva su preparación, QR y retiro existentes.

## RPCs

- `tienda_tareas_materializar() returns integer`: libera reservas vencidas, cierra tareas recuperadas y crea tareas bajo umbral.
- `tienda_tareas_listar() returns jsonb`: materializa perezosamente y devuelve tareas, traslados abiertos, indicadores, Tienda y PISO.
- `tienda_tarea_tomar(p_tarea_id bigint) returns void`: solo reponedor; toma exclusiva.
- `tienda_tarea_actividad(p_tarea_id bigint) returns void`: solo el reponedor titular.
- `tienda_tarea_contar(p_tarea_id bigint, p_cantidad integer) returns text`: reporte entero no negativo; responde `confirmado` o `diferencia`.
- `tienda_tarea_pedir_reposicion(p_tarea_id bigint, p_cantidad_base numeric) returns bigint`: permiso de traslado acotado a tarea confirmada.
- `tienda_tarea_liberar(p_tarea_id bigint, p_motivo text) returns void`: admin, gerente o almacenero.
- `tienda_tarea_vincular_conteo(p_tarea_id bigint, p_sesion_id bigint) returns void`: supervisor; verifica producto, estado de sesión, Tienda y PISO.
- `tienda_tarea_diferencia_resolver(p_tarea_id bigint, p_nota text) returns void`: cierre manual sin cambiar existencias.

Tablas con RLS de lectura por rol, sin escritura directa del cliente. Los RPCs `SECURITY DEFINER` fijan `search_path`, validan actor/rol y revocan ejecución a `public`/`anon`.

## Instalación y pruebas

Aplicar `db/migrations/2026-12-10_tareas_reposicion_tienda.sql` después de `2026-12-10_en_tienda_reportes.sql` (y de `2026-12-09_gemelo_tienda.sql`, ya aplicada). El bloque ENSAYO final termina en `RAISE EXCEPTION` intencional para revertir; ejecutarlo solo en laboratorio. No requiere cron.

`node db/tests/gemelo-tienda.integration.mjs` usa PGlite con datos sintéticos para umbrales, exclusividad, vencimiento, permisos, conteo enlazado y ausencia de cambios en stock/Kardex. `src/TareasReposicionTienda.test.jsx` prueba el flujo móvil, sugerencia por presentación, rol supervisor y objetivos de 44px/ajuste móvil. La suite Vitest completa cubre regresiones del frontend; no se conecta a una base real.
