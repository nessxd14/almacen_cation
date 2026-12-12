# Conteo de Total Tienda — 12/12/2026

Implementada la opción A aprobada. No se consultó ni modificó ninguna base externa, ni se hizo commit o push. Referencia de muebles leída solamente. Eliminada la propuesta de consolidación PISO.

## SQL preparado

`db/migrations/2026-12-12_tienda_total_firmado.sql` parte de las definiciones indicadas por el dueño como verificadas en producción. Reemplaza los consumidores de PISO por la suma CON SIGNO de todas las ubicaciones activas de sucursal 2, sin excluir las marcadas excluye_disponible. No redefine traslado_autorizar ni reinstala migraciones históricas.

Reparto: sobrante aumenta SALÓN 27 incluso si tenía saldo negativo. Faltante reduce exclusivamente saldos positivos: 27,63,64,65,66 y otras activas por id; los negativos existentes permanecen intactos en reducciones. La RPC inserta AJUSTE en kardex con delta = saldo_final − saldo_antes. No llama a registrar_ajuste: conserva sus restricciones de rol y de objetivo no negativo. El dueño de la RPC es explícitamente postgres, con SECURITY DEFINER, search_path fijo y autorización previa admin/reponedor limitada a Tienda activa. El movimiento usa referencia GEMELO TIENDA, motivo Conteo Total Tienda, app_usuario(null) y fecha_efectiva CURRENT_DATE (igual al default p_fecha de la firma versionada de registrar_ajuste). Se comprueba el total final; cualquier error revierte toda la llamada.

Corregido tras revisión: eliminados completamente tienda_proteger_conteo y su función, la columna auxiliar transaccion_tienda y todos los LOCK TABLE y bloqueos explícitos de ubicacion. No se agrega código al camino de escritura del Seller.

Antes de leer, el conteo toma gemelo.bloquear para el producto en cada ubicación activa, por id ascendente. Esa función usa pg_advisory_xact_lock(hashtextextended(producto || ':' || ubicación,0)); NO bloquea stock_actual y solo coordina escritores que comparten el convenio. Luego bloquea FOR UPDATE exclusivamente las filas existentes de stock_actual del producto en Tienda, por ubicación ascendente. Eliminada toda escritura directa en stock_actual: únicamente el trigger de kardex materializa o actualiza saldos, sin filas cero artificiales.

El dueño confirmó por lectura de producción que ambos registrar_ajuste rechazan objetivos negativos y el wrapper público excluye reponedor. La RPC protegida escribe el delta firmado directamente en kardex para resolver ambos problemas, sin ampliar el wrapper ni permisos sobre Almacén. La RLS kardex_sin_ajuste_directo sigue intacta; la escritura ocurre bajo el dueño postgres. No se cambian los triggers existentes (kardex_mantiene_stock, conteo_proteger_kardex, auditoria_marcar_movimiento, prohibiciones update/delete). El upsert aditivo del trigger de stock bloquea la fila afectada, no toda la tabla; una sesión CAPTURA/REVISION/APLICANDO puede rechazar el ajuste y revertir el conteo completo.

Límites de concurrencia: ventas del mismo producto/ubicación pueden esperar por filas existentes. Los advisory locks no protegen frente a escritores que no compartan la clave. Una ubicación sin fila no tiene bloqueo FOR UPDATE: un movimiento simultáneo puede crearla; el delta se suma mediante el trigger, pero la lectura usada para repartir puede quedar desactualizada. La comprobación de suma final aborta el CONTEO si detecta el desvío. No garantiza detectar movimientos posteriores a esa comprobación, ni mantiene el total igual después del commit. Tampoco impide activar/crear ubicaciones concurrentemente. Ventas que validaron disponibilidad antes pueden continuar con esa lectura anterior; la migración no les agrega rechazo ni reintento. No se afirma serialización global ni ausencia de carreras con escritores ajenos al convenio; falta validar esos escenarios con conexiones reales PostgreSQL.

El encabezado gemelo_conteo tiene alcance TIENDA, ubicacion_id y kardex_id nulos; no atribuye movimientos globales a SALÓN. tienda_conteo_detalle registra todas las ubicaciones, saldos antes/final y kardex real de cada ajuste, con RLS y lectura para roles operativos. La tabla original admite ahora ubicación nula para estos encabezados.

Compatibilidad JSON: stock_tienda y stock_piso significan Total Tienda con signo. piso_id y piso_ubicacion_id conservan 27 como referencia compatible, nunca como alcance del total ni sesión global. ultimo_conteo_en consulta encabezados globales. gemelo.tienda_piso permanece sin uso en los consumidores reemplazados.

Los conteos cíclicos por mueble solo guardan el envío y completan el registro; no crean diferencias ni ajustes. tienda_tarea_vincular_conteo rechaza el vínculo por ubicación. Materialización ya no cierra diferencias por sesiones enlazadas: supervisión las resuelve mediante tienda_tarea_diferencia_resolver. No se modifican automáticamente las tareas existentes; revisar individualmente las diferencias y previsualizar materialización antes de ejecutarla.

## Interfaz

Se conservan los accesos móviles previos en App, SelectorSucursal y ReponedorRetirar. ConteoTiendaMovil muestra filas solo al buscar, máximo 50, mensaje sin coincidencias, botones comunes de ancho completo y aviso de saldo negativo. sin_ubicacion se calcula agrupando exclusivamente filas de stock en ubicaciones activas de Tienda, con HAVING SUM(cantidad_base) <> 0, y excluye exhibidos. Incluye saldos negativos, no catálogo sin stock ni totales cero. No ejecuta tienda_saldo por cada producto del catálogo. El escritorio muestra el valor negativo y el aviso «Saldo negativo»; móvil conserva su búsqueda limitada. Un producto con total cero y sin exhibición queda fuera de esta lista. Se retira el botón de vínculo controlado en tareas y se cambia el texto de EnTienda.

Pendiente en la rama de muebles: actualizar textos PISO de MiMuebleTienda.jsx a Total Tienda y añadir aviso negativo. No se editó esa rama.

## Validación

PGlite: pasan 10/8/7 contado 12 → 0/5/7; -5/8/7 contado 4 → -5/2/7; -20/8/7 contado 3 → -12/8/7; contado cero; igualdad; rollback por error inducido en el segundo movimiento. Verifica además detalle por ubicación, fila ausente sin escritura directa de stock, movimiento SALIDA normal después de un conteo, ausencia del trigger eliminado y lista agregada (negativo incluido, cero/sin stock en Tienda excluidos). Ejecuta también el ensayo completo, comprueba su RAISE final y verifica que el DDL se deshaga con ROLLBACK. Los cinco repartos se invocan como authenticated con JWT de reponedor; se comprueban delta, fecha, referencia, motivo y actor. El wrapper real versionado de registrar_ajuste se prueba como authenticated, con núcleo sustituto que rechaza objetivos negativos y usa el candado advisory; rechaza al reponedor incluso en Almacén. Vendedor/cajero no pueden contar. Incluye trigger aditivo de stock y confirma que la RPC no llama al wrapper ni escribe stock directamente. Usa esquema mínimo del patrón de pruebas existente; no reproduce todos los objetos de muebles ni los triggers productivos.

Vitest con --maxWorkers=2: 96 archivos y 885 pruebas aprobadas (71,01 s). npm run build aprobado. git diff --check aprobado.

No verificado: producción, roles/JWT reales, RLS con usuarios reales, ventas simultáneas en PostgreSQL, esperas por fila, layout en navegador real ni ejecución completa de Mi mueble. PGlite no demuestra concurrencia entre conexiones.

## Aplicación por personal autorizado

1. Respaldar definiciones, permisos, stock y tareas; probar la migración NUEVA en una copia con esquema de producción y rama de muebles ya instalada.
2. Ejecutar db/tests/2026-12-12_ENSAYO_tienda_total_firmado.sql completo en una copia donde la nueva migración aún no esté instalada: incluye BEGIN, todo el DDL y simula request.jwt.claims con un reponedor activo de Tienda y selecciona un producto con SALÓN negativo; su RAISE EXCEPTION final muestra valores y aborta intencionalmente. Emitir ROLLBACK si el cliente se detiene en el error.
3. Validar reparto, detalle, permisos, sesiones activas y ventas simultáneas incluyendo una venta que haya leído antes del bloqueo. Revisar las esperas por producto y la ventana documentada y los consumidores del historial que esperan ubicación no nula.
4. En ventana coordinada ejecutar la migración nueva completa, ahora delimitada por BEGIN/COMMIT; desplegar interfaz y verificar conteo con admin/reponedor, lectura, tareas y reportes. No crear PISO ni mover stock. Revisar tareas existentes mediante supervisión.

## Estado al 2026-12-12

La migración `2026-12-12_tienda_total_firmado.sql` está APLICADA en producción. Las menciones anteriores a que estaba sin aplicar quedan sin efecto.
