import { ChevronRight, LockKeyhole, Plus } from "lucide-react";

export default function ResumenRanura({ codigo, bloqueo, total, visibles, destino, onAbrir }) {
  return <button type="button" className="gemelo-hueco" aria-label={"Ranura " + codigo} onClick={onAbrir}>
    <span className="font-semibold">{codigo}</span>
    {bloqueo ? <span className="gemelo-bloqueo"><LockKeyhole size={12} />Bloqueada · {bloqueo}</span>
      : destino ? <span>{destino}</span>
      : !total && <Plus size={17} aria-hidden="true"/>}
    {total > visibles && <span className="gd-mas-productos">+{total - visibles}<ChevronRight size={12}/></span>}
  </button>;
}
