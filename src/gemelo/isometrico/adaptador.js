import { diasDesde } from "../../lib/gemelo";
import { fits, models, room, vacant } from "./modelo";

function celdas(mueble) {
  const lados = mueble.lados ?? [{ cara: 1, niveles: mueble.niveles }];
  return lados.flatMap(({ cara, niveles }) => niveles.flatMap(({ nivel, ranuras }) =>
    ranuras.map(r => {
      const uid = r.ubicacion_id ?? r.id;
      const productos = (r.cajas ?? r.productos).map(c => ({
        uid: uid + "-" + (c.producto_id ?? c.id),
        p: { size: { chica: "Chica", mediana: "Mediana", grande: "Grande" }[c.tamano_caja] },
        days: diasDesde(c.ultimo_conteo_en) ?? Infinity,
        alert: Boolean(c.hueco || c.conteo_pendiente),
      }));
      const code = r.codigo ?? [mueble.letra, nivel, r.ranura].join("-");
      return { uid, face: cara, level: nivel, slot: r.ranura ?? Number(code.split("-").at(-1)), code,
        bloqueada: Boolean(r.bloqueo_motivo), ...productos[0], more: productos.slice(1) };
    })
  ));
}

// Las letras son rótulos. El vínculo persistente siempre es mueble.id.
export function armarPlano(muebles, datos, tienda) {
  const s = datos.superficie ?? room();
  const figuras = new Map(datos.muebles.map(f => [f.id, f]));
  const items = [];
  for (const m of muebles) {
    const tipo = tienda ? m.tipo : "rack";
    const [, w, d, h] = models[tipo] ?? models.estante;
    const figura = figuras.get(m.id);
    const item = {
      type: models[tipo] ? tipo : "estante", x: 0, y: 0, w, d, h, turn: false, off: true,
      ...figura, id: m.letra, dbId: m.id, name: m.nombre || "Mueble " + m.letra, cells: celdas(m),
      nombreBorrador: m.nombre ?? null, caras: m.caras ?? 1,
      nota1: m.cara1_nota ?? null, nota2: m.cara2_nota ?? null,
    };
    // Solo en el primer plano. Nunca escribir de vuelta al plano porcentual.
    if (!datos.superficie && tienda && m.plano) {
      const { x, y, w: ancho, h: fondo } = m.plano;
      const horizontal = ancho >= fondo;
      const largo = horizontal ? ancho * s.w : fondo * s.d;
      const corto = horizontal ? fondo * s.d : ancho * s.w;
      Object.assign(item, {
        x: Math.round(x * s.w / 100), y: Math.round(y * s.d / 100), turn: !horizontal,
        w: Math.min(14, Math.max(2, Math.round(largo / 100))),
        d: Math.min(8, Math.max(1, Math.round(corto / 100))),
      });
      item.off = !fits(item, s, items);
    } else if (!datos.superficie && !tienda) {
      const sugerida = { x: 2 + items.length % 2 * 11, y: 2 + Math.floor(items.length / 2) * 5 };
      Object.assign(item, fits({ ...item, ...sugerida }, s, items)
        ? { ...sugerida, off: false } : vacant(item, s, items));
    }
    items.push(item);
  }
  return { s, items };
}

export function parametros(zona, revision, { s, items, bajas = [], ajustes = [] }) {
  const guardarFigura = ({ x, y, w, d, h, type, turn, off }) => ({
    x: off ? 0 : x, y: off ? 0 : y, w, d, h, type, turn, off,
  });
  const altas = items.filter(m => m.dbId == null);
  return {
    p_zona_id: zona, p_revision: revision, p_superficie: s,
    p_muebles: items.filter(m => m.dbId != null).map(m => ({ id: m.dbId, ...guardarFigura(m) })),
    ...(altas.length || bajas.length || ajustes.length ? { p_bajas: bajas, p_altas: altas.map(m => ({
      origen: m.origen ?? null, nombre: m.name,
      figura: guardarFigura(m), ranuras: m.cells.map(c => [c.face, c.level, c.slot]),
      ...m.orientacionesEditadas,
    })) } : {}),
    ...(ajustes.length ? { p_ajustes: ajustes } : {}),
  };
}
