import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Boton } from "../ui";
import { coincideTexto, lugarLibre, moverPlano, nombreTipoMueble, ranurasMueble, resumenMuebleTienda } from "../../lib/tienda";
import { plural } from "../../lib/gemelo";

const Insignia = ({ n }) => (
  <span className="gemelo-insignia" aria-label={plural(n, "hueco marcado", "huecos marcados")}>{n}</span>
);

// Vista desde arriba. En modo edición (admin) los bloques se arrastran y se estiran desde la
// esquina, encajando de 2 en 2 %; al soltar se guarda con tienda_mueble_plano.
export default function PlanoTienda({ muebles, filtro, editando, ocupado, onAbrir, onPlano, onNuevo }) {
  const plano = useRef(null);
  const arrastre = useRef(null);
  const [vista, setVista] = useState(null); // { id, plano } mientras se arrastra

  const enPlano = muebles.filter((m) => m.plano);
  const sinPlano = muebles.filter((m) => !m.plano);
  const buscando = filtro.texto.trim();

  function empezar(e, mueble, modo) {
    if (!editando || ocupado) return;
    e.preventDefault();
    e.stopPropagation();
    const caja = plano.current?.getBoundingClientRect();
    if (!caja?.width) return;
    arrastre.current = { id: mueble.id, modo, x: e.clientX, y: e.clientY, ancho: caja.width, alto: caja.height, desde: mueble.plano };
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* sin captura también funciona */ }
  }

  function mover(e) {
    const a = arrastre.current;
    if (!a) return;
    const dx = ((e.clientX - a.x) / a.ancho) * 100;
    const dy = ((e.clientY - a.y) / a.alto) * 100;
    const nuevo = a.modo === "mover" ? moverPlano(a.desde, { dx, dy }) : moverPlano(a.desde, { dw: dx, dh: dy });
    setVista({ id: a.id, plano: nuevo });
  }

  function soltar() {
    const a = arrastre.current;
    arrastre.current = null;
    if (!a) return;
    const final = vista?.id === a.id ? vista.plano : null;
    setVista(null);
    if (final && ["x", "y", "w", "h"].some((k) => final[k] !== a.desde[k])) onPlano(a.id, final);
  }

  return (
    <section className="gemelo-panel gemelo-alejar p-4" aria-label="Plano de la tienda">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2.5">
        <div>
          <h2 className="gemelo-numero text-xl text-slate-800">Plano de la tienda</h2>
          <div className="text-[13px] text-slate-500">
            {editando ? "Modo edición · arrastra un mueble para moverlo y su esquina para cambiar el tamaño" : "Vista desde arriba · toca un mueble para verlo de frente"}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3.5 rounded-sm border-2 border-[#8fa3bf]" />Mueble</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-4 w-4 rounded-full bg-orange-600" />Huecos marcados</span>
          {editando && <Boton tono="primario" disabled={ocupado} onClick={onNuevo}><Plus size={15} aria-hidden="true" />Mueble</Boton>}
        </div>
      </div>

      <div ref={plano} className={`gemelo-plano ${editando ? "is-editando" : ""}`}>
        <div className="gemelo-plano-caja">Caja</div>
        <div className="gemelo-plano-entrada" aria-hidden="true" />
        <div className="gemelo-plano-entrada-texto">Entrada</div>
        {enPlano.map((m, i) => {
          const r = resumenMuebleTienda(m);
          const rect = vista?.id === m.id ? vista.plano : m.plano;
          const hallado = buscando && ranurasMueble(m).some((x) => x.productos.some((p) => coincideTexto(p, buscando)));
          const conHuecos = filtro.huecos && r.huecos > 0;
          const clase = [
            "gemelo-bloque",
            buscando && (hallado ? "is-hallado" : "is-atenuado"),
            !buscando && filtro.huecos && (conHuecos ? "is-hallado" : "is-atenuado"),
            vista?.id === m.id && "is-arrastrando",
          ].filter(Boolean).join(" ");
          return (
            <button key={m.id} type="button" className={clase} data-mueble={m.letra}
              style={{ left: `${rect.x}%`, top: `${rect.y}%`, width: `${rect.w}%`, height: `${rect.h}%`, animationDelay: `${i * 60}ms` }}
              aria-label={editando ? `Mover ${m.nombre || `mueble ${m.letra}`}` : `Abrir ${m.nombre || `mueble ${m.letra}`}`}
              onClick={(e) => { if (!editando) onAbrir(m.id, e.currentTarget); }}
              onPointerDown={(e) => empezar(e, m, "mover")} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}>
              <span className="flex w-full items-center gap-2">
                <span className="gemelo-numero text-xl">{m.letra}</span>
                <span className="min-w-0 flex-1 truncate text-xs font-semibold">{m.nombre || nombreTipoMueble(m.tipo)}</span>
                {r.huecos > 0 && <Insignia n={r.huecos} />}
              </span>
              <span className="text-[11px] text-slate-500">{nombreTipoMueble(m.tipo)} · {plural(r.productos, "producto", "productos")}</span>
              {m.caras > 1 && <span className="gemelo-bloque-eje" aria-hidden="true" />}
              {editando && (
                <span className="gemelo-bloque-esquina" role="presentation" data-esquina={m.letra}
                  onPointerDown={(e) => empezar(e, m, "estirar")} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} />
              )}
            </button>
          );
        })}
      </div>

      {sinPlano.length > 0 && (
        <div className="mt-3 text-xs text-slate-600">
          <p>Sin posición en la distribución histórica</p>
          {editando ? <ul className="mt-2 flex flex-wrap gap-2">
            {sinPlano.map(m => {
              const nombre = m.nombre || `Mueble ${m.letra}`;
              return <li key={m.id}>
                <Boton disabled={ocupado} onClick={() => onPlano(m.id, lugarLibre(muebles))}
                  aria-label={`Ubicar ${nombre} en la distribución histórica`}>{nombre}</Boton>
              </li>;
            })}
          </ul> : <p>{sinPlano.map(m => m.letra).join(", ")}</p>}
        </div>
      )}
    </section>
  );
}
