import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import QRCode from "qrcode";
import { Boton } from "./ui";
import { qrRanura, ranurasDe } from "../lib/gemelo";
import "./etiquetas.css";

const POR_HOJA = 24; // A4 vertical, 3 × 8

function Qr({ valor }) {
  const { size, path } = useMemo(() => {
    const qr = QRCode.create(valor, { errorCorrectionLevel: "M" });
    let d = "";
    for (let y = 0; y < qr.modules.size; y++) for (let x = 0; x < qr.modules.size; x++) if (qr.modules.get(y, x)) d += `M${x + 2},${y + 2}h1v1h-1z`;
    return { size: qr.modules.size + 4, path: d };
  }, [valor]);
  return (
    <svg className="ge-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`QR ${valor}`} data-valor={valor} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" /><path d={path} fill="#000" />
    </svg>
  );
}

// Se dibuja fuera de la app (portal) para que al imprimir salgan solo las hojas.
// La tienda pasa sus propias ranuras (con `cara` y `detalle`), su QR y su rótulo.
export default function EtiquetasRanura({
  zona, mueble, ubicacionId, onCerrar, ranuras: propias = null, qr = qrRanura, lugar = zona?.codigo,
  pie = "ROARI · Gemelo digital del almacén",
}) {
  const todas = useMemo(() => [...(propias ?? ranurasDe(mueble))]
    .sort((a, b) => (a.cara ?? 1) - (b.cara ?? 1) || a.nivel - b.nivel || a.ranura - b.ranura), [mueble, propias]);
  const niveles = [...new Set(todas.map((r) => r.nivel))];
  const pedida = todas.find((r) => r.ubicacion_id === ubicacionId);
  const [alcance, setAlcance] = useState(pedida ? "ranura" : "mueble");
  const [nivel, setNivel] = useState(pedida?.nivel ?? niveles[0]);
  const [ranuraId, setRanuraId] = useState(pedida?.ubicacion_id ?? todas[0]?.ubicacion_id);

  useEffect(() => {
    const cerrar = (e) => { if (e.key === "Escape") onCerrar(); };
    document.addEventListener("keydown", cerrar);
    return () => document.removeEventListener("keydown", cerrar);
  }, [onCerrar]);

  const elegidas = alcance === "mueble" ? todas
    : alcance === "nivel" ? todas.filter((r) => r.nivel === nivel)
      : todas.filter((r) => r.ubicacion_id === ranuraId);
  const hojas = [];
  for (let i = 0; i < elegidas.length; i += POR_HOJA) hojas.push(elegidas.slice(i, i + POR_HOJA));
  const porNivel = todas.reduce((m, r) => m.set(`${r.cara ?? 1}:${r.nivel}`, (m.get(`${r.cara ?? 1}:${r.nivel}`) ?? 0) + 1), new Map());
  const columnas = Math.max(0, ...porNivel.values());
  const rango = niveles.length > 1 ? `Niveles ${niveles[0]} a ${niveles.at(-1)}` : `Nivel ${niveles[0]}`;
  const opcion = "h-10 rounded-lg border border-slate-300 bg-white px-2 text-[13px]";

  return createPortal(
    <div className="gemelo ge-raiz" role="dialog" aria-modal="true" aria-label="Etiquetas de ranura">
      {/* Solo mientras está abierta: otras impresiones de la app usan otro papel. */}
      <style>{"@page { size: A4; margin: 10mm; }"}</style>
      <div className="ge-barra">
        <h2 className="text-base font-bold text-slate-800">Etiquetas de ranura</h2>
        <div className="flex flex-wrap items-center gap-1.5">
          {[["mueble", "Todo el mueble"], ["nivel", "Un nivel"], ["ranura", "Una ranura"]].map(([id, texto]) => (
            <Boton key={id} tono={alcance === id ? "activo" : "neutro"} aria-pressed={alcance === id} onClick={() => setAlcance(id)}>{texto}</Boton>
          ))}
          {alcance === "nivel" && (
            <select aria-label="Nivel a imprimir" className={opcion} value={nivel} onChange={(e) => setNivel(Number(e.target.value))}>
              {niveles.map((n) => <option key={n} value={n}>Nivel {n}</option>)}
            </select>
          )}
          {alcance === "ranura" && (
            <select aria-label="Ranura a imprimir" className={opcion} value={ranuraId} onChange={(e) => setRanuraId(Number(e.target.value))}>
              {todas.map((r) => <option key={r.ubicacion_id} value={r.ubicacion_id}>{r.codigo}</option>)}
            </select>
          )}
        </div>
        <div className="ml-auto flex gap-2">
          <Boton tono="primario" onClick={() => window.print()}><Printer size={16} aria-hidden="true" />Imprimir</Boton>
          <Boton aria-label="Cerrar etiquetas" onClick={onCerrar}><X size={16} aria-hidden="true" />Cerrar</Boton>
        </div>
      </div>

      <div className="ge-hojas">
        {hojas.map((hoja, i) => (
          <section key={i} className="ge-hoja">
            <header className="ge-cabecera">
              <div>
                <h1 className="gemelo-numero">Etiquetas de ranura · {lugar} · Mueble {mueble.letra}</h1>
                <p>{rango} · {columnas} ranuras por nivel · recortar por la línea punteada y pegar en el borde de cada ranura</p>
              </div>
              <div className="ge-numero-hoja"><b>Hoja {i + 1} de {hojas.length}</b><span>A4 · 3 × 8</span></div>
            </header>
            <div className="ge-grilla">
              {hoja.map((r) => (
                <div key={r.ubicacion_id} className="ge-etiqueta">
                  <Qr valor={qr(r.ubicacion_id)} />
                  <div className="ge-texto">
                    <span className="ge-almacen">{lugar}</span>
                    <span className="gemelo-numero ge-codigo">{r.codigo}</span>
                    <span className="ge-detalle">{r.detalle ?? `Nivel ${r.nivel} · Ranura ${r.ranura}`}</span>
                  </div>
                </div>
              ))}
            </div>
            <footer className="ge-pie">
              <span>El QR abre la ranura en el gemelo digital (celular o escritorio).</span>
              <span>{pie}</span>
            </footer>
          </section>
        ))}
      </div>
    </div>,
    document.body,
  );
}
