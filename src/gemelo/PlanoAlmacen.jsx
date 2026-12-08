import { AlertTriangle } from "lucide-react";
import { Boton } from "./ui";
import { fechaCorta, peorAntiguedad, plural, resalte, resumenMueble } from "../lib/gemelo";

function claseCelda(ranura, filtro) {
  const bloqueada = ranura.bloqueo_motivo ? " is-bloqueada" : "";
  return `${colorCelda(ranura, filtro)}${bloqueada}`;
}

function colorCelda(ranura, filtro) {
  if (filtro.pedido) {
    return ranura.cajas.some((c) => filtro.pedido.has(`${ranura.ubicacion_id}:${c.producto_id}`)) ? "is-pedido" : "is-atenuada";
  }
  if (filtro.antiguedad && !filtro.texto.trim()) {
    const edad = peorAntiguedad(ranura.cajas);
    return edad ? `is-edad-${edad}` : "";
  }
  const filtrando = filtro.texto.trim() || filtro.soloDesfases;
  if (filtrando) return ranura.cajas.some((c) => resalte(c, filtro)) ? "is-hallada" : "is-atenuada";
  if (ranura.cajas.some((c) => c.conteo_pendiente)) return "is-desfase";
  return ranura.cajas.length ? "is-ocupada" : "";
}

const Leyenda = ({ color, texto }) => (
  <span className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-3 rounded-sm ${color}`} />{texto}</span>
);

export default function PlanoAlmacen({ zona, esAdmin, esGerente, ocupado, filtro, onAbrir, onBorrado }) {
  const pendiente = zona.estado === "borrado_pendiente";
  const cajas = zona.muebles.reduce((s, m) => s + resumenMueble(m).cajas, 0);

  return (
    <section className="gemelo-panel gemelo-alejar p-4" aria-label={`Almacén ${zona.codigo}`}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="gemelo-numero text-xl text-slate-800">Almacén {zona.codigo}</h2>
          <div className="text-[13px] text-slate-500">Vista general · toca un mueble para acercarte y ver sus ranuras.</div>
        </div>
        {esAdmin && !pendiente && (
          <Boton tono="peligro" disabled={ocupado} onClick={() => onBorrado("solicitar")}>Solicitar borrado del almacén</Boton>
        )}
        <div className="flex flex-wrap gap-3 text-xs text-slate-500">
          <Leyenda color="bg-[#e3ebf6]" texto="Vacía" />
          {!filtro.antiguedad && (
            <>
              <Leyenda color="bg-[#d6b183]" texto="Con cajas" />
              <Leyenda color="bg-[#f97316]" texto="Con desfase" />
            </>
          )}
        </div>
      </div>

      {pendiente && (
        <div className="gemelo-aparecer mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-orange-200 bg-orange-50 p-3">
          <AlertTriangle size={20} className="text-orange-700" aria-hidden="true" />
          <div className="min-w-0 flex-1 basis-64">
            <div className="text-sm font-bold text-orange-800">Borrado pendiente de aprobación del gerente</div>
            <div className="mt-0.5 text-[13px] text-orange-900">
              El admin solicitó borrar {zona.codigo} ({fechaCorta(zona.solicitado_en)}). Al aprobarse se eliminan sus{" "}
              {plural(zona.muebles.length, "mueble", "muebles")} y sus {plural(cajas, "caja pasa", "cajas pasan")} a Por ubicar: el stock no se pierde.
            </div>
          </div>
          {esGerente && (
            <div className="flex gap-2">
              <Boton tono="rojo" disabled={ocupado} onClick={() => onBorrado("aprobar")}>Aprobar borrado</Boton>
              <Boton disabled={ocupado} onClick={() => onBorrado("rechazar")}>Rechazar</Boton>
            </div>
          )}
          {esAdmin && <Boton disabled={ocupado} onClick={() => onBorrado("cancelar")}>Cancelar solicitud</Boton>}
        </div>
      )}

      {zona.muebles.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 px-5 py-10 text-center">
          <div className="text-[15px] font-semibold text-slate-800">Este almacén todavía no tiene muebles</div>
          <div className="mt-1 text-[13px] text-slate-500">Agrégalos con «+ Agregar mueble» y ajusta sus filas y ranuras.</div>
        </div>
      )}

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))" }}>
        {zona.muebles.map((mueble, i) => {
          const r = resumenMueble(mueble);
          const niveles = [...mueble.niveles].sort((a, b) => b.nivel - a.nivel);
          const altoCelda = Math.max(6, Math.floor(110 / Math.max(r.filas, 1)) - 5);
          return (
            <button key={mueble.id} type="button" aria-label={`Abrir mueble ${mueble.letra}`}
              className="gemelo-tarjeta flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 text-left"
              style={{ animationDelay: `${i * 60}ms` }} onClick={(e) => onAbrir(mueble.id, e.currentTarget)}>
              <span className="flex items-center gap-2.5">
                <span className="gemelo-numero flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-slate-800 text-xl text-white">{mueble.letra}</span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[13px] font-semibold">{mueble.nombre || `Mueble ${mueble.letra}`}</span>
                  <span className="text-[11px] text-slate-500">{r.filas} filas × {r.columnas} columnas</span>
                </span>
              </span>
              <span className="flex h-32 flex-col justify-end rounded-t border-x-[5px] border-[#8fa3bf] bg-[#f7faff] px-1.5 pt-1">
                {niveles.map((nivel) => (
                  <span key={nivel.nivel} className="grid gap-[3px] border-b-2 border-[#a9b9cf] pt-[3px]"
                    style={{ gridTemplateColumns: `repeat(${nivel.ranuras.length}, minmax(0, 1fr))` }}>
                    {nivel.ranuras.map((ranura) => (
                      <span key={ranura.ubicacion_id} className={`gemelo-celda ${claseCelda(ranura, filtro)}`} style={{ height: altoCelda }} />
                    ))}
                  </span>
                ))}
              </span>
              <span className="flex flex-wrap justify-between gap-1 text-xs text-slate-500">
                <span>{r.ocupacion}% ocupado · {plural(r.cajas, "caja", "cajas")}</span>
                <span className={`font-bold ${r.desfases ? "text-orange-700" : "text-emerald-700"}`}>
                  {r.desfases ? plural(r.desfases, "desfase", "desfases") : "Cuadra"}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
