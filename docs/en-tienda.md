# En tienda

`En tienda` permite reportar un producto que el reponedor encontró físicamente en la Tienda y que todavía no figura en la exhibición digital. El reporte contiene un mueble, opcionalmente una ranura, cantidad observada y nota. Admin, gerente y almacenero revisan los reportes y pueden aprobarlos o rechazarlos con motivo opcional. La lista `Por validar` también muestra productos con stock positivo en PISO sin una exhibición registrada. La función no modifica stock ni Kardex.

## Migración

La migración está aplicada desde 2026-12-10, según la verificación documentada en `db/migrations/2026-12-10_VERIFICAR_gemelo_tienda_y_en_tienda.sql`.

## RPC

- `tienda_buscar_productos(p_texto text)`: búsqueda del catálogo desde dos caracteres, máximo 20 coincidencias. Cada producto incluye `estado_tienda` (`exhibido`, `reporte_pendiente` o `libre`), `lugares` y `reporte_pendiente_id` cuando corresponda.
- `tienda_reportar_encontrado(p_producto_id bigint, p_ranura_id bigint, p_mueble_id bigint, p_cantidad_observada numeric, p_nota text)`: crea un reporte pendiente; recibe ranura o solo mueble.
- `tienda_resolver_reporte(p_reporte_id bigint, p_accion text, p_motivo text, p_ranura_id bigint)`: aprueba o rechaza. Para un reporte a nivel de mueble, la aprobación requiere elegir una ranura de ese mueble.
- `tienda_reportes_pendientes(p_limite int default 200)`: devuelve `{pendientes, total_pendientes, historial}`. La cola incluye hasta 200 pendientes en orden de antigüedad ascendente; el total cuenta todos los pendientes. `historial` contiene las diez decisiones más recientes e incluye nombres de reportero/resolutor y marcas de tiempo.
- `tienda_por_validar(p_limite int default 100, p_offset int default 0)`: devuelve `{items, total}` para productos con stock PISO positivo y sin exhibición. Cada ítem incluye `reporte_pendiente_id` cuando ya tiene un reporte abierto.

Solo puede existir un reporte pendiente por producto en toda la Tienda, aunque el producto se haya reportado en lugares distintos.

Las tablas tienen RLS de solo lectura desde el cliente; las escrituras usan RPC `SECURITY DEFINER` con `search_path` fijo y validación de perfil en servidor. Reportar está habilitado para reponedor, admin, gerente y almacenero. Resolver está habilitado para admin, gerente y almacenero. La aprobación escribe `exhibicion_producto` y el trigger vigente incrementa `exhibicion_version`.

## Entrada

El reponedor abre la sección desde `/operaciones`. Los aprobadores tienen un acceso de revisión en la portada móvil de Operaciones y un panel pequeño en la vista Gemelo digital · Tienda. Las acciones siguen siendo dentro del gemelo de Tienda; no se crea otra ubicación de stock.

## Prueba de base local

`node db/tests/gemelo-tienda.integration.mjs` usa PGlite y ahora incluye pruebas de permisos, duplicados, aprobación idempotente y ausencia de cambios en stock/Kardex.
