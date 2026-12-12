# B1: conteos por lugar y ajuste del total

La migracion 2026-12-12_conteo_por_mueble.sql ya esta aplicada. No se modifica.
Nueva migracion pendiente: db/migrations/2026-12-12b_conteo_mueble_ajuste.sql, con begin/commit y privilegios explicitos.

Cada captura conserva su historial. Cero es valido. El servidor suma los ultimos conteos no anulados de todas las exhibiciones actuales del producto. Exige fecha de hoy en Bolivia y ausencia de movimientos en Tienda posteriores al conteo mas antiguo. Devuelve instrucciones para completar o recontar; nunca ajusta sumas parciales.

Si coincide, queda confirmado automaticamente. Si difiere, la interfaz ofrece confirmar o no actualizar. La confirmacion vuelve a comprobar los conteos y saldo esperado. Usa tienda_conteo_registrar con su reparto firmado, kardex y detalle atomicos, incluidos saldos negativos previos. tienda_conteo_mueble_revision vincula los IDs de capturas con gemelo_conteo y evita duplicar el ajuste al reenviar una revision.

Criterio de permisos: admin o reponedor con permiso vigente para contar al menos un lugar del producto. Los demas lugares deben tener capturas validas, aunque las haya realizado otro usuario. No se agregan triggers ni validaciones a ventas. Se usan los bloqueos existentes del conteo Total sobre stock y un bloqueo exclusivo entre capturas/revisiones del producto; no se cambia el convenio de ventas.

Gemelo y Mi mueble comparten ConteoMuebles: guardan, revisan y ofrecen confirmar diferencias. El conteo ciclico conserva las capturas y confirma coincidencias en servidor; tras enviarlo, revisa automaticamente cada producto y ofrece confirmar sus diferencias. Tambien permite Revisar total contado. La ficha queda de solo lectura. Despues de confirmar se muestra Stock actualizado a Y.

Prueba local: node db/tests/conteo-mueble.integration.mjs. Solo PGlite en memoria, sin .env ni conexiones externas. Incluye ensayo separado db/tests/ENSAYO_conteo_mueble_ajuste.sql con excepciones y rollback.

Validacion de esta entrega: PGlite ejecutado correctamente. Vitest --maxWorkers=2: 100 archivos y 919 pruebas aprobados. Build aprobado, con advertencias de importacion dinamica inefectiva y chunks mayores de 500 kB. git diff --check sin errores. No probado contra produccion ni en dispositivo fisico. La concurrencia real de transacciones de venta requiere un ensayo en un entorno aislado con el esquema completo; PGlite valida secuencias de venta intermedia y saldo esperado.
