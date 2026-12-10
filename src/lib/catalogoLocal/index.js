// Self-contained local catalog module (no app-specific imports). See catalogoLocal.js.
export { crearCatalogoLocal, instalarDisparadores, GATE_FOCO_MS, INTERVALO_MS, DESACTUALIZADO_MS } from './catalogoLocal.js';
export { crearAlmacenIdb, crearAlmacenMemoria } from './almacen.js';
export { SCHEMA, TABLAS, TABLA_DE_BORRADO } from './tablas.js';

/** IndexedDB name for a Supabase project: `catalogo:<project ref>`. */
export const nombreBaseCatalogo = supabaseUrl => {
  let ref = 'local';
  try { ref = new URL(supabaseUrl).hostname.split('.')[0] || ref; } catch { /* keep default */ }
  return `catalogo:${ref}`;
};
