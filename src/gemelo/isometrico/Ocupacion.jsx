import { useState } from "react";
import { AlertTriangle, LockKeyhole } from "lucide-react";
import { BotonActividad } from "../ActividadSesion";

export default function Ocupacion({ muebles, tienda, titulo, onAbrirRanura }) {
  const [lista, mostrar] = useState(null);
  const bloqueadas = [];
  const avisos = [];
  let ocupadas = 0, total = 0, libres = 0;
  for (const m of muebles) {
    for (const lado of m.lados ?? [m]) {
      for (const nivel of lado.niveles) {
        for (const r of nivel.ranuras) {
          const productos = r.cajas ?? r.productos;
          const lugar = {
            muebleId: m.id, ubicacionId: r.ubicacion_id ?? r.id,
            codigo: r.codigo ?? [m.letra, nivel.nivel, r.ranura].join("-"),
          };
          total++;
          if (productos.length) ocupadas++;
          else if (!r.bloqueo_motivo) libres++;
          if (r.bloqueo_motivo) bloqueadas.push({ ...lugar, detalle: r.bloqueo_motivo });
          for (const p of productos) {
            if (tienda ? p.hueco : p.conteo_pendiente) {
              avisos.push({ ...lugar, productoId: p.producto_id ?? p.id, detalle: p.nombre });
            }
          }
        }
      }
    }
  }
  const porcentaje = total ? Math.round(ocupadas * 100 / total) : 0;
  const grupos = [
    { id: "avisos", nombre: tienda ? "Huecos" : "Desfases", filas: avisos, Icono: AlertTriangle },
    { id: "bloqueos", nombre: "Ranuras bloqueadas", filas: bloqueadas, Icono: LockKeyhole },
  ];
  return <section className="gd-resumen">
    <div className="flex items-center justify-between gap-2">
      <h2>{titulo || (tienda ? "Resumen de tienda" : "Resumen de zona")}</h2>
      <BotonActividad compacto />
    </div>
    <div className="gd-medidas">
      <div className="gd-anillo" style={{ "--ocupado": porcentaje + "%" }}>
        <b>{porcentaje}%</b><small>Ocupación</small>
      </div>
      <dl>{[["Ranuras", total], ["Ocupadas", ocupadas], ["Libres", libres]].map(([k, v]) =>
        <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </div>
    {grupos.map(({ id, nombre, filas, Icono }) => <div className={"gd-tareas gd-" + id} key={id}>
      <button type="button" aria-expanded={lista === id} disabled={!filas.length}
        onClick={() => mostrar(v => v === id ? null : id)}><Icono size={16} aria-hidden="true" />{nombre}<b>{filas.length}</b></button>
      {lista === id && filas.length > 0 && <ul aria-label={nombre}>
        {filas.map(r => <li key={`${r.ubicacionId}:${r.productoId ?? ""}`}>
          <button type="button" onClick={() => onAbrirRanura(r)}>
            <span className="gemelo-numero">{r.codigo}</span><span>{r.detalle}</span>
          </button>
        </li>)}
      </ul>}
    </div>)}
  </section>;
}
