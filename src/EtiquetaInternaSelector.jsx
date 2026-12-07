import { useEffect, useId, useState } from "react";
import { supabase } from "./supabaseClient";
import CampoSugerido from "./CampoSugerido";
import { ETIQUETAS_INTERNAS } from "./lib/etiquetaInterna";
import { ICONOS_ETIQUETA } from "./lib/iconosEtiqueta";
import "./sugerencias.css";

// «Etiqueta interna»: tres tarjetas y, si es Temporada, cuál. Opcional.
// sugerencia: { valor, temporada, motivo } (solo en el alta).
export default function EtiquetaInternaSelector({ etiqueta, temporada, onCambiar, sugerencia = null, onDescartarSugerencia, campoId }) {
  const idPropio = useId();
  const idTemporada = campoId || idPropio;
  const [enUso, setEnUso] = useState(null);
  const conTemporada = etiqueta === "temporada";
  const sugerida = !etiqueta && sugerencia ? sugerencia.valor : null;

  useEffect(() => {
    if (!conTemporada || enUso) return;
    let vigente = true;
    Promise.resolve(supabase.rpc?.("temporadas_en_uso"))
      .then((r) => { if (vigente) setEnUso(r?.data || []); })
      .catch(() => { if (vigente) setEnUso([]); });
    return () => { vigente = false; };
  }, [conTemporada, enUso]);

  const elegir = (id) => onCambiar({
    etiqueta: id,
    temporada: id === "temporada" ? temporada || (sugerida === id ? sugerencia.temporada || "" : "") : "",
  });

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Etiqueta interna
            <span className="rounded-full bg-blue-100 px-1.5 text-[10px] normal-case tracking-normal text-blue-700">Nuevo</span>
          </h3>
          <p className="mt-1 text-xs text-slate-500">Cómo se abastece este producto. Solo uso interno: no sale en facturas ni cotizaciones.</p>
        </div>
        {etiqueta && (
          <button type="button" className="text-xs font-medium text-blue-600 hover:text-blue-700"
            onClick={() => onCambiar({ etiqueta: null, temporada: "" })}>Quitar etiqueta</button>
        )}
      </div>

      <div className="ei-cards" role="radiogroup" aria-label="Etiqueta interna">
        {ETIQUETAS_INTERNAS.map((e) => {
          const Icono = ICONOS_ETIQUETA[e.id];
          const esSugerida = sugerida === e.id;
          return (
            <button key={e.id} type="button" role="radio" aria-checked={etiqueta === e.id}
              className={`ei-card${esSugerida ? " ei-sugerida" : ""}`} onClick={() => elegir(e.id)}
              onKeyDown={(ev) => {
                if (!esSugerida) return;
                if (ev.key === "Tab" && !ev.shiftKey) { ev.preventDefault(); elegir(e.id); }
                else if (ev.key === "Escape") { ev.preventDefault(); onDescartarSugerencia?.(); }
              }}>
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Icono size={16} aria-hidden="true" /> {e.label}</span>
              <span className="text-xs text-slate-500">{e.descripcion}</span>
              {esSugerida && <span className="ei-marca">Sugerida <kbd>Tab</kbd></span>}
            </button>
          );
        })}
      </div>
      {sugerida && <p className="text-xs text-slate-500">{sugerencia.motivo}</p>}

      {conTemporada && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <label htmlFor={idTemporada} className="block text-xs font-medium text-slate-600">¿Qué temporada? *</label>
          <div className="max-w-xs">
            <CampoSugerido value={temporada} placeholder="Ej. Escolar, Navidad"
              sugerencia={!temporada && sugerencia?.temporada ? { valor: sugerencia.temporada, origen: "regla" } : null}
              onAceptar={(valor) => onCambiar({ etiqueta, temporada: valor })}>
              {(props) => (
                <input id={idTemporada} value={temporada} {...props}
                  className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none ${props.className}`}
                  onChange={(e) => onCambiar({ etiqueta, temporada: e.target.value })} />
              )}
            </CampoSugerido>
          </div>
          <div className="ei-temporadas flex flex-wrap items-center gap-1.5">
            {enUso?.length > 0 && <span className="text-xs text-slate-500">o elegí una que ya usás:</span>}
            {(enUso || []).map((t) => (
              <button key={t.temporada} type="button" aria-pressed={temporada === t.temporada}
                onClick={() => onCambiar({ etiqueta, temporada: t.temporada })}>
                {t.temporada} <span className="cuenta">{t.productos}</span>
              </button>
            ))}
            <button type="button" className="ei-nueva"
              onClick={() => { onCambiar({ etiqueta, temporada: "" }); document.getElementById(idTemporada)?.focus(); }}>
              + Nueva temporada
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
