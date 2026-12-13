import { useState } from "react";
import { AlertTriangle, LockKeyhole } from "lucide-react";

export default function Ocupacion({ muebles, tienda, alertas, onAlertas, onAbrir }) {
  const [ver, mostrar] = useState(false);
  const bloqueadas = [];
  let ocupadas = 0, total = 0, libres = 0;
  for (const m of muebles) {
    for (const lado of m.lados ?? [m]) {
      for (const nivel of lado.niveles) {
        for (const r of nivel.ranuras) {
          total++;
          if ((r.cajas ?? r.productos).length) ocupadas++;
          else if (!r.bloqueo_motivo) libres++;
          if (r.bloqueo_motivo) bloqueadas.push({ id: m.id, codigo: r.codigo ?? [m.letra, nivel.nivel, r.ranura].join("-"), motivo: r.bloqueo_motivo });
        }
      }
    }
  }
  const porcentaje = total ? Math.round(ocupadas * 100 / total) : 0;
  return <section className="gd-resumen">
    <h2>{tienda ? "Resumen de tienda" : "Resumen de zona"}</h2>
    <div className="gd-medidas">
      <div className="gd-anillo" style={{ "--ocupado": porcentaje + "%" }}>
        <b>{porcentaje}%</b><small>Ocupación</small>
      </div>
      <dl>{[["Ranuras", total], ["Ocupadas", ocupadas], ["Libres", libres]].map(([k, v]) =>
        <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </div>
    <button type="button" onClick={onAlertas}><AlertTriangle size={16}/>{tienda ? "Huecos" : "Desfases"}<b>{alertas}</b></button>
    <button type="button" onClick={() => mostrar(!ver)} aria-expanded={ver} disabled={!bloqueadas.length}><LockKeyhole size={16}/>Ranuras bloqueadas<b>{bloqueadas.length}</b></button>
    {ver && bloqueadas.map(r => <button key={r.codigo} type="button" onClick={() => onAbrir(r.id)}>{r.codigo} · {r.motivo}</button>)}
  </section>;
}
