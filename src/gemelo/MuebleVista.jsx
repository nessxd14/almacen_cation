import { ChevronLeft, QrCode } from "lucide-react";
import Ranura from "./Ranura";
import { Boton } from "./ui";
import { nombreNivel, ranurasDe, resumenMueble } from "../lib/gemelo";

export default function MuebleVista({
  zona, mueble, origenZoom, editando, ocupado, compacto, seleccion, moviendo, filtro,
  onVolver, onRanura, onCaja, onEstructura, onEliminar, onEtiquetas,
}) {
  const resumen = resumenMueble(mueble);
  const ranuras = ranurasDe(mueble);
  const niveles = [...mueble.niveles].sort((a, b) => b.nivel - a.nivel);

  return (
    <section className="gemelo-panel gemelo-acercar p-4" style={{ transformOrigin: origenZoom }} aria-label={`Mueble ${mueble.letra}`}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Boton onClick={onVolver} aria-label="Volver a la vista general"><ChevronLeft size={16} />Vista general</Boton>
        <div className="gemelo-numero flex h-14 w-14 items-center justify-center rounded-xl bg-slate-800 text-3xl text-white">{mueble.letra}</div>
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="gemelo-numero text-xl text-slate-800">Mueble {mueble.letra}</h2>
          <div className="text-[13px] text-slate-500">
            {zona.codigo} · {resumen.filas} filas × {resumen.columnas} columnas · {resumen.ocupacion}% ocupado
          </div>
        </div>
        <Boton onClick={() => onEtiquetas(mueble)}><QrCode size={15} aria-hidden="true" />Etiquetas QR</Boton>
        {editando && (
          <div className="gemelo-aparecer flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white py-1 pl-3 pr-1 text-[13px] font-semibold">
              Filas
              <Boton className="w-10 !px-0" disabled={ocupado} aria-label="Quitar fila (nivel superior)"
                onClick={() => onEstructura("gemelo_nivel_quitar", { p_mueble_id: mueble.id })}>−</Boton>
              <span className="gemelo-numero min-w-6 text-center text-base">{resumen.filas}</span>
              <Boton className="w-10 !px-0" disabled={ocupado} aria-label="Agregar fila (nivel)"
                onClick={() => onEstructura("gemelo_nivel_agregar", { p_mueble_id: mueble.id })}>+</Boton>
            </span>
            <Boton tono="peligro" disabled={ocupado} onClick={() => onEliminar(mueble)}>Eliminar mueble</Boton>
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-fit rounded-t-lg border-x-[10px] border-[#8fa3bf] bg-[#f7faff] px-2 pt-1">
          {niveles.map((nivel) => (
            <div key={nivel.nivel} className="flex items-stretch gap-2">
              <div className="flex w-11 flex-none flex-col items-center justify-end pb-3">
                <span className="gemelo-numero text-[22px] leading-none text-slate-800">{nivel.nivel}</span>
                <span className="text-[10px] uppercase tracking-wider text-slate-500">{nombreNivel(nivel.nivel)}</span>
              </div>
              <div className={`grid min-w-0 flex-1 gap-2 pt-2 ${nivel.nivel === 0 ? "border-b-4 border-[#8fa3bf]" : "border-b-[7px] border-[#a9b9cf]"}`}
                style={{ gridTemplateColumns: `repeat(${nivel.ranuras.length}, minmax(52px, 1fr))` }}>
                {ranuras.filter((r) => r.nivel === nivel.nivel).map((ranura) => (
                  <Ranura key={ranura.ubicacion_id} ranura={ranura} compacto={compacto} seleccion={seleccion}
                    moviendo={moviendo} filtro={filtro} onRanura={onRanura} onCaja={onCaja} />
                ))}
              </div>
              {editando && (
                <div className="gemelo-aparecer flex flex-col justify-center gap-1.5">
                  <Boton className="w-10 !px-0" disabled={ocupado} aria-label={`Agregar ranura al nivel ${nivel.nivel}`}
                    onClick={() => onEstructura("gemelo_ranura_agregar", { p_mueble_id: mueble.id, p_nivel: nivel.nivel })}>+</Boton>
                  <Boton className="w-10 !px-0" disabled={ocupado} aria-label={`Quitar ranura del nivel ${nivel.nivel}`}
                    onClick={() => onEstructura("gemelo_ranura_quitar", { p_mueble_id: mueble.id, p_nivel: nivel.nivel })}>−</Boton>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="h-2.5 min-w-fit rounded-b-md bg-[#6b7f9c]" />
      </div>
    </section>
  );
}
