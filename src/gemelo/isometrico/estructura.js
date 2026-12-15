export function coordenadas(mueble) {
  return mueble.cells.map(c => [c.face, c.level, c.slot])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
}

function estadoEstructura(mueble) {
  return {
    caras: mueble.caras,
    nombre: mueble.nombreBorrador,
    nota1: mueble.nota1,
    nota2: mueble.nota2,
    ranuras: coordenadas(mueble),
  };
}

export function diferenciasEstructura(iniciales, actuales) {
  const anteriores = new Map(iniciales.map(m => [m.dbId, m]));
  return actuales.filter(m => anteriores.has(m.dbId)).flatMap(m => {
    const antes = estadoEstructura(anteriores.get(m.dbId));
    const despues = estadoEstructura(m);
    return JSON.stringify(antes) === JSON.stringify(despues) ? [] : [{ id: m.dbId, antes, despues }];
  });
}

export const tieneContenido = c => Boolean(c.p || c.bloqueada);
