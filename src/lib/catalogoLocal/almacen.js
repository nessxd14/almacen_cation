import { TABLAS, datosVacios } from './tablas.js';

// Storage backends. Both expose the same async interface:
//   leer()                              -> { meta, datos } | null
//   reemplazar(datos, meta)             -> replaces every table and meta in one transaction
//   aplicar({ cambios, borrados }, meta) -> upserts/deletes rows and writes meta in one transaction
//   cerrar()
// Meta is written in the same transaction as the rows, so a stored version never
// describes data that was not written.

const META = 'meta';

const comoPromesa = req => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

const transaccionTerminada = tx => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error ?? new Error('Transacción del catálogo abortada'));
});

export function crearAlmacenIdb(nombre, idb = globalThis.indexedDB) {
  if (!idb) return null;
  let abierta = null;
  const abrir = () => {
    abierta ??= new Promise((resolve, reject) => {
      const req = idb.open(nombre, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const t of TABLAS) if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      };
      req.onsuccess = () => {
        const db = req.result;
        // Another tab upgrading the schema: let it proceed and reopen on next use.
        db.onversionchange = () => { db.close(); abierta = null; };
        resolve(db);
      };
      req.onerror = () => { abierta = null; reject(req.error); };
      req.onblocked = () => { abierta = null; reject(new Error('Base local del catálogo bloqueada por otra pestaña')); };
    });
    return abierta;
  };
  const escribir = async (llenar, meta) => {
    const db = await abrir();
    const tx = db.transaction([...TABLAS, META], 'readwrite');
    const fin = transaccionTerminada(tx);
    llenar(tx);
    tx.objectStore(META).put(meta, META);
    await fin;
  };
  return {
    async leer() {
      const db = await abrir();
      const tx = db.transaction([...TABLAS, META], 'readonly');
      const [meta, ...filas] = await Promise.all([
        comoPromesa(tx.objectStore(META).get(META)),
        ...TABLAS.map(t => comoPromesa(tx.objectStore(t).getAll())),
      ]);
      if (!meta) return null;
      return { meta, datos: Object.fromEntries(TABLAS.map((t, i) => [t, filas[i]])) };
    },
    reemplazar(datos, meta) {
      return escribir(tx => {
        for (const t of TABLAS) {
          const store = tx.objectStore(t);
          store.clear();
          for (const fila of datos[t] ?? []) store.put(fila);
        }
      }, meta);
    },
    aplicar({ cambios, borrados }, meta) {
      return escribir(tx => {
        for (const { tabla, id } of borrados) tx.objectStore(tabla).delete(id);
        for (const t of TABLAS) {
          const store = tx.objectStore(t);
          for (const fila of cambios[t] ?? []) store.put(fila);
        }
      }, meta);
    },
    async cerrar() {
      if (!abierta) return;
      const db = await abierta.catch(() => null);
      db?.close();
      abierta = null;
    },
  };
}

// In-memory backend: tests, and browsers without IndexedDB (private mode in some engines).
export function crearAlmacenMemoria() {
  let guardado = null;
  const copiar = v => structuredClone(v);
  return {
    async leer() { return guardado ? copiar(guardado) : null; },
    async reemplazar(datos, meta) {
      guardado = { meta: copiar(meta), datos: { ...datosVacios(), ...copiar(datos) } };
    },
    async aplicar({ cambios, borrados }, meta) {
      if (!guardado) guardado = { meta: null, datos: datosVacios() };
      const mapas = Object.fromEntries(TABLAS.map(t => [t, new Map(guardado.datos[t].map(f => [f.id, f]))]));
      for (const { tabla, id } of borrados) mapas[tabla].delete(id);
      for (const t of TABLAS) for (const fila of cambios[t] ?? []) mapas[t].set(fila.id, copiar(fila));
      guardado = { meta: copiar(meta), datos: Object.fromEntries(TABLAS.map(t => [t, [...mapas[t].values()]])) };
    },
    async cerrar() {},
  };
}
