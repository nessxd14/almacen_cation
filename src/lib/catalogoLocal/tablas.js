// Tables served by catalogo_snapshot() / catalogo_delta(). Self-contained: no app imports,
// so this folder can be copied unchanged into other apps that use the same RPCs.

export const SCHEMA = 1;

export const TABLAS = ['productos', 'presentaciones', 'identificadores', 'ubicaciones', 'familias', 'sucursales'];

// catalogo_borrado.tabla holds the Postgres table name (TG_TABLE_NAME).
export const TABLA_DE_BORRADO = {
  producto: 'productos',
  presentacion: 'presentaciones',
  identificador: 'identificadores',
  ubicacion: 'ubicaciones',
  familia: 'familias',
  sucursal: 'sucursales',
};

export const tablaDeBorrado = t => TABLA_DE_BORRADO[t] ?? (TABLAS.includes(t) ? t : null);

export const datosVacios = () => Object.fromEntries(TABLAS.map(t => [t, []]));
