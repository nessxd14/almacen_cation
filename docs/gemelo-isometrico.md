# Gemelo digital · plano isométrico

El plano isométrico es la entrada principal de Gemelo digital en Almacén y Tienda, también en celular. La barra del plano permite alternar entre isométrico, planta y lista de muebles. El menú superior reúne las acciones de estructura, navegación y acceso al modo de escaneo o conteo móvil. El botón de pantalla completa expande el documento cuando el navegador lo permite. Mostrar u ocultar el menú conserva su preferencia anterior. La pantalla completa del navegador solo se activa por interacción del usuario.

## Vistas y flujos

- El plano abre la ficha actual por ID de mueble. Las operaciones de cajas, conteo, reposición, QR, caras y estructura se abren desde el espacio de trabajo nuevo mediante los contratos existentes. Por defecto se utiliza un solo panel de detalle. La ventana rápida sigue disponible como opción.
- El dibujo resume el contenido. Una ranura con más de cuatro productos muestra tres y el número de restantes. La ficha sigue siendo la referencia para consultar la totalidad de productos y caras.
- El administrador edita el contorno y las dimensiones en celdas de 0,5 m, con muros, entradas, columnas y pasillos. Una superficie mide entre 2,5 y 30 m por lado. El tamaño inicial de 12 × 10 m es una sugerencia. Hay que medir cada espacio antes de guardar una distribución definitiva.
- La primera vista de Tienda proyecta el plano porcentual existente. Las figuras sin posición o que no caben pasan a «Sin colocar». En Almacén se propone una distribución inicial. Después del primer guardado, cada mueble nuevo empieza sin colocar. Cambiar la representación visual no cambia el tipo operativo ni las dimensiones del plano porcentual.
- El plano es una capa independiente. Las posiciones posteriores en el plano porcentual y el isométrico no se sincronizan. Las dos vistas consumen el mismo inventario. Los administradores acceden al plano porcentual mediante **Modo edición → Distribución histórica (%)**.

## Diferencias pendientes frente a la maqueta

- Crear y eliminar muebles, cambiar niveles, ranuras o caras y editar la orientación en Tienda pasan por los controles de estructura. El editor geométrico tiene un acceso directo. Tienda permite elegir el tipo desde el catálogo visual al crear un mueble. La duplicación de una estructura vacía y el guardado conjunto de estructura y geometría requieren un contrato específico.
- La búsqueda directa de código de ranura en Almacén se limita a la zona seleccionada. La búsqueda de productos y la apertura por QR siguen resolviendo sus ubicaciones según sus contratos.
- Para contar hoy permite iniciar la secuencia sugerida en Almacén. Tienda abre sus flujos actuales de conteo por mueble y conteo total. La lista sugerida de la maqueta para Tienda requiere una fuente de prioridades con permisos y actualización de saldos.
- Falta validar la cámara, la impresión de QR, las medidas físicas y el guardado desde la aplicación con una sesión autenticada en el entorno de destino.

## Contrato y compatibilidad

`gemelo_iso_leer(p_zona_id)` devuelve un objeto con revisión, superficie y figuras del plano. Usa los permisos de lectura existentes para la sucursal. Con la migración pendiente, el error de PostgREST PGRST202 habilita una vista previa sin guardado. Los demás errores de lectura bloquean el editor.

`gemelo_iso_guardar(p_zona_id, p_revision, p_superficie, p_muebles)` exige permisos de estructura, valida la zona y el conjunto exacto de IDs, y devuelve la nueva revisión. Rechaza una revisión anterior, muebles superpuestos, celdas reservadas y campos ajenos a la geometría. Ante un conflicto, conserva el borrador en memoria hasta salir de la edición. Hay que actualizar la zona antes de reintentar. No hay fusión automática.

Las tablas privadas `gemelo.iso_plano` y `gemelo.iso_posicion` solo contienen el diseño, su versión y metadatos. Las claves externas retiran la representación al eliminar un mueble o zona desde los flujos existentes. No hay funciones reemplazadas, triggers nuevos ni escrituras en stock o kardex.

## Bloqueo para integrar

**Verificación en destino.** Ness informó que aplicó la migración y ejecutó la consulta de verificación. La migración [20261212230000_gemelo_isometrico.sql](../supabase/migrations/20261212230000_gemelo_isometrico.sql) bloquea la integración con guardado compartido. Verificar que estén aplicadas las migraciones históricas de gemelo digital, mejoras y tienda del 8 y 9 de diciembre de 2026. Revisar las firmas presentes en destino antes de aplicar.

1. El [ensayo](../supabase/ensayos/20261212230000_gemelo_isometrico_ENSAYO.sql) se ejecuta en laboratorio desechable con los prerrequisitos y una cuenta de administrador de prueba. La excepción final es intencional. En la prueba local de Tienda se obtuvo revisión 1, dos muebles y una superficie de 24 × 20 celdas con una entrada. Tras el rollback se verificó la ausencia de la tabla nueva.
2. Ness revisa los resultados. La aplicación en destino queda a cargo de Ness o requiere su autorización explícita.
3. En otra sesión, ejecutar la [consulta de verificación](../supabase/tests/20261212230000_gemelo_isometrico_VERIFICAR.sql). Se esperan dos firmas, ambas con ruta fija, tablas privadas, sin acceso anónimo y con ejecución para authenticated y service_role. Verificar lectura por roles, edición como administrador y conservación del plano original antes del merge.

## Comprobaciones locales

- `npm run build`, `npm run lint` y `npm test`.
- `node db/tests/gemelo-digital.integration.mjs` y `node db/tests/gemelo-mejoras.integration.mjs` cubren los flujos anteriores.
- `node db/tests/gemelo-tienda.integration.mjs` ejecuta también las pruebas del plano en PGlite. Incluye permisos, sobrecargas, revisiones, colisiones, rechazo de escrituras ajenas al plano, borrado y comparación de muebles, stock y kardex antes y después.
