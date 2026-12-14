# Gemelo digital · plano isométrico

El plano isométrico es la entrada principal de Gemelo digital en Almacén y Tienda, también en celular. La barra del plano permite alternar entre isométrico, planta y lista de muebles. El menú superior reúne las acciones de estructura, navegación y acceso al modo de escaneo o conteo móvil. El botón de pantalla completa expande el documento cuando el navegador lo permite y sigue activo al cambiar de almacén, sucursal o flujo dentro del Gemelo. Mostrar u ocultar el menú conserva su preferencia anterior. La pantalla completa del navegador solo se activa por interacción del usuario.

## Vistas y flujos

- El plano abre la ficha actual por ID de mueble. Las operaciones de cajas, conteo, reposición, QR, caras y estructura se abren desde el espacio de trabajo nuevo mediante los contratos existentes. Por defecto se utiliza un solo panel de detalle. La ventana rápida sigue disponible como opción.
- Al salir del frente de un mueble, el foco vuelve a su figura en el plano o a su entrada en la lista. Al cerrar el detalle de un producto o una ranura, el foco vuelve a la posición correspondiente del mueble.
- El dibujo resume el contenido. Una ranura con más de cuatro productos muestra tres y el número de restantes. Al abrir un producto de la lista, puedes volver a la misma ranura y el foco regresa a su fila. En Tienda cada fila muestra el total de ese producto en toda la tienda y su unidad base.
- En el frente del mueble, la búsqueda o el pedido da prioridad a sus referencias incluso cuando la ranura muestra «+N». En Tienda se muestran las miniaturas disponibles y un icono cuando falta la foto. El plano isométrico usa los niveles y ranuras de ambas caras para dibujar los muebles de estantes con dos lados.
- **Escanear** permite usar la cámara o introducir un código de la etiqueta. Si el código de ranura se repite entre almacenes, se elige la zona antes de abrirla. Puedes imprimir el QR de la ranura desde su lista o desde el producto seleccionado. El QR de la ficha de producto en Almacén está rotulado por separado.
- El administrador edita el contorno y las dimensiones en celdas de 0,5 m, con muros, entradas, columnas y pasillos. Una superficie mide entre 2,5 y 30 m por lado. El tamaño inicial de 12 × 10 m es una sugerencia. Hay que medir cada espacio antes de guardar una distribución definitiva.
- En el editor, **Mover vista** permite arrastrar el plano con el dedo o el ratón sin cambiar el dibujo. Con el plano enfocado, las flechas también desplazan la vista.
- En Almacén, **Nuevo almacén → Crear y dibujar superficie** abre directamente el editor de la zona recién creada. Cerrar el editor conserva el almacén y permite dibujar el plano más tarde. La **Vista compacta** de Almacén y Tienda reduce la altura de las tarjetas en el frente del mueble.
- La primera vista de Tienda proyecta el plano porcentual existente. Las figuras sin posición o que no caben pasan a «Sin colocar». En Almacén se propone una distribución inicial. Los muebles creados fuera del editor aparecen sin colocar después del primer guardado de la zona. Cambiar la representación visual conserva el tipo operativo y las dimensiones del plano porcentual.
- En el editor se pueden crear muebles desde el catálogo visual, duplicar las caras, niveles y ranuras de un mueble sin sus productos ni bloqueos y marcar para eliminar muebles vacíos. También permite configurar niveles, ranuras, caras y orientación de muebles existentes. Las modificaciones se guardan con el plano y admiten deshacer y rehacer mientras están en borrador.
- Desde el primer guardado, cada nivel de un mueble nuevo puede tener una cantidad distinta de ranuras. En Tienda, los niveles y las ranuras se configuran por cara. Al añadir una segunda cara, se usa la primera como punto de partida.
- El editor pide confirmación antes de marcar un mueble vacío para eliminar y cuando se intenta salir con cambios sin guardar. Las bajas marcadas aparecen en el borrador, pueden deshacerse y se ejecutan al guardar el plano.
- **Modo edición** y **Editar plano** abren el editor isométrico. Desde **Sin colocar** puedes abrir la lista o comenzar a ubicar los muebles pendientes. El plano isométrico y el porcentual guardan sus posiciones de forma independiente y consumen el mismo inventario. En Tienda, los administradores acceden al plano porcentual mediante **Administrar estructura → Distribución histórica (%)**.
- **Ubicar en el plano** abre las propiedades isométricas de un mueble sin posición. El alta rápida de Tienda crea el mueble en **Sin colocar**. Las posiciones porcentuales se crean y editan dentro de la distribución histórica.
- Los resúmenes de zona, tienda y mueble permiten abrir la ranura bloqueada o el producto con un desfase o hueco. Las capas del plano siguen disponibles para ver la distribución de los avisos.
- **Actividad de la sesión** reúne operaciones confirmadas al pasar entre Almacén y Tienda durante la misma visita al Gemelo. Se abre desde el resumen, el menú superior o el modo celular. El historial de cada ranura sigue mostrando sus registros del servidor.
- Los pedidos y ventas directas tienen un recorrido opcional por almacén y mueble. Conserva el número original de cada línea, permite saltar a su ranura y lista por separado los productos sin ubicación.
- En Almacén, el traslado entre ranuras muestra el origen, el destino y la cantidad antes de confirmar, también en el modo de escaneo móvil. Se puede mover todo, mover una parte o asignar el destino sin cambiar existencias. Una cantidad parcial conserva el saldo restante y la ubicación principal en origen.
- **Por ubicar** y **Ubicaciones anteriores** permiten confirmar una cantidad parcial o solo asignar una ranura. La confirmación muestra el origen y el destino elegidos.
- En Tienda, mover o añadir una exhibición requiere confirmar el producto y la ranura destino. Antes de confirmar un traslado puedes elegir otra ranura.
- El modo celular muestra SKU y avisos junto a cada referencia de la ranura. El conteo acepta cantidades decimales y muestra el saldo anterior y el contado antes de confirmar el ajuste. Al volver a la ranura, el foco regresa al control de la referencia seleccionada.
- En la ficha de Tienda, **Contar esta exhibición** abre el lugar seleccionado y respeta las asignaciones de turno. El conteo por exhibición conserva la cobertura de todos los lugares para revisar el saldo total. **Contar total de Tienda** abre el conteo directo existente para todos sus lugares.

## Validación pendiente en destino

- Falta verificar el guardado con una sesión autenticada tras aplicar las migraciones pendientes, y contrastar la geometría con las medidas físicas. Chromium permite probar con datos de ejemplo la generación de etiquetas en PDF y el escáner con una cámara virtual. La cámara y el papel físicos requieren la comprobación de campo.

## Contrato y compatibilidad

La búsqueda por código de ranura de Almacén consulta todos los almacenes de la sucursal central. Los códigos repetidos se presentan con el nombre de cada zona y se pueden abrir incluso si están vacíos. La migración [20261213000100_gemelo_buscar_ranura.sql](../supabase/migrations/20261213000100_gemelo_buscar_ranura.sql) habilita esta búsqueda. Mientras esté pendiente de aplicar, se muestran solo resultados de la zona abierta y se indica la limitación. Incluye [ensayo local](../supabase/ensayos/20261213000100_gemelo_buscar_ranura_ENSAYO.sql) y [verificación de permisos](../supabase/tests/20261213000100_gemelo_buscar_ranura_VERIFICAR.sql).

El resumen de Tienda presenta hasta tres sugerencias con su código, motivo y foto cuando existe. Puedes abrir una sugerencia o iniciar la secuencia completa. El flujo de Conteo relee los lugares al abrirse, conserva la cobertura completa por producto y solicita confirmación antes de ajustar el saldo. Prioriza los lugares sin conteo, con movimientos posteriores y con conteo antiguo.

La [migración 20261213223000_gemelo_tienda_conteo_hoy.sql](../supabase/migrations/20261213223000_gemelo_tienda_conteo_hoy.sql) habilita el resumen en el plano y corrige una referencia ambigua que impedía enviar conteos cíclicos en turno. Comprueba los permisos y asignaciones existentes. Hasta aplicarla, **Ver todo** sigue abriendo el Conteo por mueble. Incluye [ensayo local](../supabase/ensayos/20261213223000_gemelo_tienda_conteo_hoy_ENSAYO.sql) y [verificación de permisos](../supabase/tests/20261213223000_gemelo_tienda_conteo_hoy_VERIFICAR.sql).

`gemelo_iso_leer(p_zona_id)` devuelve un objeto con revisión, superficie y figuras del plano. Usa los permisos de lectura existentes para la sucursal. Con la migración pendiente, el error de PostgREST PGRST202 habilita una vista previa sin guardado. Los demás errores de lectura bloquean el editor.

`gemelo_iso_guardar(p_zona_id, p_revision, p_superficie, p_muebles)` exige permisos de estructura, valida la zona y el conjunto exacto de IDs, y devuelve la nueva revisión. Rechaza una revisión anterior, muebles superpuestos, celdas reservadas y campos ajenos a la geometría. Ante un conflicto, conserva el borrador en memoria hasta salir de la edición. Hay que actualizar la zona antes de reintentar. No hay fusión automática.

`gemelo_iso_guardar_estructura` guarda altas, bajas y geometría en una sola transacción. Si el plano queda inválido, cambió la revisión o la estructura de origen, o el mueble a eliminar tiene productos o bloqueos, la operación se revierte. La [migración 20261213220500_gemelo_iso_altas.sql](../supabase/migrations/20261213220500_gemelo_iso_altas.sql) está pendiente en destino y habilita el guardado de estructura desde el editor. El guardado exclusivo de geometría sigue usando su contrato existente. Se incluyen [ensayo local](../supabase/ensayos/20261213220500_gemelo_iso_altas_ENSAYO.sql) y [verificación de permisos](../supabase/tests/20261213220500_gemelo_iso_altas_VERIFICAR.sql).

`gemelo_iso_guardar_distribucion` incorpora cambios de estructura a la misma transacción. Compara el estado anterior de cada mueble para detectar ediciones concurrentes. Las ranuras conservadas mantienen su identidad y sus productos. Quitar un nivel o ranura exige que las posiciones afectadas estén vacías y desbloqueadas. Cambiar el número de caras exige vaciar y desbloquear el mueble completo porque cambia su codificación. Requiere la [migración 20261213222000_gemelo_iso_ajustes.sql](../supabase/migrations/20261213222000_gemelo_iso_ajustes.sql), pendiente en destino, y la de altas y bajas. Se incluyen [ensayo de niveles](../supabase/ensayos/20261213222000_gemelo_iso_ajustes_ENSAYO.sql) y [verificación de permisos](../supabase/tests/20261213222000_gemelo_iso_ajustes_VERIFICAR.sql).

La [migración 20261214120000_gemelo_mover_parcial.sql](../supabase/migrations/20261214120000_gemelo_mover_parcial.sql) añade el traslado parcial entre ranuras. Las cantidades completas siguen usando la función anterior, incluidos los saldos cero o negativos. Se incluyen [ensayo](../supabase/ensayos/20261214120000_gemelo_mover_parcial_ENSAYO.sql) y [verificación](../supabase/tests/20261214120000_gemelo_mover_parcial_VERIFICAR.sql).

La [migración 20261214120500_gemelo_copia_orientacion.sql](../supabase/migrations/20261214120500_gemelo_copia_orientacion.sql) conserva las orientaciones al duplicar muebles de Tienda y permite editarlas en borradores nuevos antes de guardar. La firma de guardado se mantiene. Se incluyen [ensayo](../supabase/ensayos/20261214120500_gemelo_copia_orientacion_ENSAYO.sql) y [verificación](../supabase/tests/20261214120500_gemelo_copia_orientacion_VERIFICAR.sql).

Las tablas privadas `gemelo.iso_plano` y `gemelo.iso_posicion` contienen el diseño, su versión y metadatos. Las claves externas retiran la representación al eliminar un mueble o zona desde los flujos existentes. Guardar la geometría del plano no cambia el stock. El traslado parcial registra sus movimientos previstos en el kardex.

## Estado de Supabase y orden de aplicación

El 14 de diciembre de 2026 se ejecutó en el proyecto que usa la app local la [verificación de la migración base](../supabase/tests/20261212230000_gemelo_isometrico_VERIFICAR.sql). Las dos funciones están instaladas con ruta fija y ejecución para `authenticated` y `service_role`. El rol `anon` carece de ejecución y ambas tablas son privadas. La migración [20261212230000_gemelo_isometrico.sql](../supabase/migrations/20261212230000_gemelo_isometrico.sql) no figura en el historial de migraciones del proyecto, pero el catálogo confirma que está instalada. También están presentes las funciones históricas de lectura de Almacén y Tienda y las de conteo por lugar y revisión del total.

Las seis migraciones siguientes siguen pendientes según el catálogo del proyecto. Se comprobó la presencia de las funciones y tablas que utilizan como prerrequisitos, incluidas las dos columnas de orientación de muebles. Aplicar por orden de versión.

| Versión | Qué habilita | Ensayo | Verificación |
| --- | --- | --- | --- |
| [20261213000100](../supabase/migrations/20261213000100_gemelo_buscar_ranura.sql) | Buscar ranuras en todos los almacenes | [SQL](../supabase/ensayos/20261213000100_gemelo_buscar_ranura_ENSAYO.sql) | [SQL](../supabase/tests/20261213000100_gemelo_buscar_ranura_VERIFICAR.sql) |
| [20261213220500](../supabase/migrations/20261213220500_gemelo_iso_altas.sql) | Crear, duplicar y eliminar muebles vacíos desde el editor | [SQL](../supabase/ensayos/20261213220500_gemelo_iso_altas_ENSAYO.sql) | [SQL](../supabase/tests/20261213220500_gemelo_iso_altas_VERIFICAR.sql) |
| [20261213222000](../supabase/migrations/20261213222000_gemelo_iso_ajustes.sql) | Editar niveles, ranuras y caras | [SQL](../supabase/ensayos/20261213222000_gemelo_iso_ajustes_ENSAYO.sql) | [SQL](../supabase/tests/20261213222000_gemelo_iso_ajustes_VERIFICAR.sql) |
| [20261213223000](../supabase/migrations/20261213223000_gemelo_tienda_conteo_hoy.sql) | Sugerir conteos y corregir el envío del conteo cíclico | [SQL](../supabase/ensayos/20261213223000_gemelo_tienda_conteo_hoy_ENSAYO.sql) | [SQL](../supabase/tests/20261213223000_gemelo_tienda_conteo_hoy_VERIFICAR.sql) |
| [20261214120000](../supabase/migrations/20261214120000_gemelo_mover_parcial.sql) | Trasladar una parte del saldo o asignar el destino | [SQL](../supabase/ensayos/20261214120000_gemelo_mover_parcial_ENSAYO.sql) | [SQL](../supabase/tests/20261214120000_gemelo_mover_parcial_VERIFICAR.sql) |
| [20261214120500](../supabase/migrations/20261214120500_gemelo_copia_orientacion.sql) | Copiar y editar las notas de orientación de Tienda | [SQL](../supabase/ensayos/20261214120500_gemelo_copia_orientacion_ENSAYO.sql) | [SQL](../supabase/tests/20261214120500_gemelo_copia_orientacion_VERIFICAR.sql) |

Ness revisa los ensayos y aplica las migraciones pendientes o autoriza expresamente su aplicación. Después se ejecutan las verificaciones en otra sesión y se comprueban los flujos con los roles operativos en la app.

## Comprobaciones locales

- `npm run build`, `npm run lint` y `npm test`.
- `node db/tests/gemelo-digital.integration.mjs` y `node db/tests/gemelo-mejoras.integration.mjs` cubren los flujos anteriores.
- `node db/tests/gemelo-tienda.integration.mjs` ejecuta también las pruebas del plano en PGlite. Incluye permisos, sobrecargas, revisiones, colisiones, rechazo de escrituras ajenas al plano, borrado y comparación de muebles, stock y kardex antes y después.
- `node db/tests/conteo-mueble.integration.mjs` comprueba el conteo por lugar, la revisión de saldos, las sugerencias con permiso por mueble y el envío del conteo cíclico cuando hay turno activo.
