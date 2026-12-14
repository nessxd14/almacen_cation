import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { QrCode, X } from "lucide-react";
import { Boton } from "./ui";
import {
  COLOR_ANTIGUEDAD, cantidad, posicionVentana, completo, conSigno, conUnidad, nivelAntiguedad, nombreUnidad, plural, ranurasDe, tamanoDe,
  textoAntiguedad,
} from "../lib/gemelo";

const sinMovimiento = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
const colorTipo = (caja) => (caja.tipo === "libro" ? "#7c3aed" : "#2563eb");
const nombreTipo = (caja) => (caja.tipo === "libro" ? "Libro" : "Producto");

function desfase(caja) {
  const sistema = Number(caja.cantidad_base);
  const dif = caja.conteo_pendiente ? Number((Number(caja.conteo_pendiente.contado) - sistema).toFixed(3)) : 0;
  return dif === 0 ? null : dif;
}

const Antiguedad = ({ caja, className = "" }) => (
  <div className={`font-semibold ${COLOR_ANTIGUEDAD[nivelAntiguedad(caja.ultimo_conteo_en)]} ${className}`}>
    {textoAntiguedad(caja.ultimo_conteo_en)}
  </div>
);

const Cerrar = ({ onCerrar }) => (
  <Boton className="w-10 flex-none !px-0" aria-label="Cerrar ventana" onClick={onCerrar}><X size={16} aria-hidden="true" /></Boton>
);

// Capa transparente + ventana fija junto al elemento tocado, que crece desde él.
export function Ventana({ rect, disparador, etiqueta, onCerrar, children }) {
  const ventana = useRef(null);
  const [alto, setAlto] = useState(430);
  const [animar] = useState(() => !sinMovimiento());
  const cerrar = useRef(onCerrar);
  useEffect(() => { cerrar.current = onCerrar; });

  // El alto real (cambia con la cantidad de cajas) decide el centrado vertical.
  useLayoutEffect(() => {
    const el = ventana.current;
    const medir = () => { if (el?.offsetHeight) setAlto(el.offsetHeight); };
    medir();
    if (typeof ResizeObserver === "undefined" || !el) return undefined;
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  useEffect(() => {
    ventana.current?.querySelector("button")?.focus({ preventScroll: true });
    const alTeclear = (e) => { if (e.key === "Escape") { e.stopPropagation(); cerrar.current(); } };
    // Si se desplaza el mueble o cambia la pantalla, la ventana quedaría lejos de su caja: se cierra.
    const alMover = (e) => { if (!e.target?.closest?.(".product-image-dialog") && !ventana.current?.contains(e.target)) cerrar.current(); };
    const alCambiar = () => cerrar.current();
    document.addEventListener("keydown", alTeclear);
    window.addEventListener("scroll", alMover, true);
    window.addEventListener("resize", alCambiar);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      window.removeEventListener("scroll", alMover, true);
      window.removeEventListener("resize", alCambiar);
      if (disparador?.isConnected) disparador.focus({ preventScroll: true });
    };
  }, [disparador]);

  const { left, top, origen } = posicionVentana(rect, { alto, vw: window.innerWidth, vh: window.innerHeight });

  return createPortal(
    <div className="gemelo">
      <button type="button" tabIndex={-1} aria-label="Cerrar ventana emergente" className="gemelo-velo" onClick={onCerrar} />
      <div ref={ventana} role="dialog" aria-label={etiqueta} className={`gemelo-ventana ${animar ? "gemelo-zoom" : ""}`}
        style={{ left, top, transformOrigin: origen }}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function VentanaCaja({ zona, ranura, caja, rect, disparador, puedeOperar, onFicha, onMover, onCerrar }) {
  const color = colorTipo(caja);
  const dif = desfase(caja);
  const enZona = (zona?.muebles || []).flatMap(ranurasDe)
    .filter((r) => r.ubicacion_id !== ranura.ubicacion_id && r.cajas.some((c) => c.producto_id === caja.producto_id));
  const fuera = Math.max(0, Number(caja.lugares || 0) - 1 - enZona.length);

  return (
    <Ventana rect={rect} disparador={disparador} etiqueta={`Caja ${caja.nombre} en ${ranura.codigo}`} onCerrar={onCerrar}>
      <div className="gemelo-carton-grande">
        <div className="gemelo-etiqueta-grande" style={{ borderTopColor: color }}>
          <div className="gemelo-numero text-[40px] leading-none">{cantidad(caja.cantidad_base)}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {nombreUnidad(caja.unidad_base, caja.cantidad_base)}{caja.sku_interno ? ` · ${caja.sku_interno}` : ""}
          </div>
        </div>
        <span className="gemelo-numero absolute right-2.5 top-2 rounded-lg bg-[rgba(15,27,45,.78)] px-2 py-0.5 text-[13px] text-white">{ranura.codigo}</span>
      </div>
      <div>
        <div className="text-base font-bold leading-tight text-slate-800">{caja.nombre}</div>
        <div className="mt-1 text-xs text-slate-500">
          <span className="font-semibold" style={{ color }}>{nombreTipo(caja)}</span> · caja {tamanoDe(caja)} · unidad base: {nombreUnidad(caja.unidad_base, 1)}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
        {[["Almacén", zona.codigo], ["Nivel", ranura.nivel], ["Ranura", ranura.ranura]].map(([titulo, valor]) => (
          <div key={titulo} className="rounded-[10px] bg-[#f5f8fc] px-2 py-1.5">
            <div className="text-slate-500">{titulo}</div><b className="text-[13px] text-slate-800">{valor}</b>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-500">Sistema: <b className="text-slate-800">{conUnidad(caja.cantidad_base, caja.unidad_base)}</b></span>
        {dif === null
          ? <span className="rounded-lg bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">Cuadra</span>
          : <span className="rounded-lg bg-orange-50 px-2 py-0.5 font-bold text-orange-700">{conSigno(dif)} {nombreUnidad(caja.unidad_base, dif)}</span>}
      </div>
      <Antiguedad caja={caja} className="text-xs" />
      {caja.es_principal && <div className="text-xs font-semibold text-amber-800">★ Ubicación principal</div>}
      {(enZona.length > 0 || fuera > 0) && (
        <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
          También en:
          {enZona.map((r) => (
            <span key={r.ubicacion_id} className="gemelo-numero rounded-md bg-[#e3ebf6] px-1.5 py-0.5 text-slate-800">{completo(zona.codigo, r.codigo)}</span>
          ))}
          {fuera > 0 && <span className="rounded-md bg-[#e3ebf6] px-1.5 py-0.5 font-semibold text-slate-800">+{plural(fuera, "en otro almacén", "en otros almacenes")}</span>}
        </div>
      )}
      <div className="flex gap-2">
        <Boton tono="primario" className="flex-[3] whitespace-nowrap" onClick={onFicha}>Ver ficha completa</Boton>
        {puedeOperar && <Boton className="flex-[2]" onClick={onMover}>Mover</Boton>}
        <Cerrar onCerrar={onCerrar} />
      </div>
    </Ventana>
  );
}

function totalRanura(cajas) {
  const total = cajas.reduce((s, c) => s + Number(c.cantidad_base || 0), 0);
  const unidades = new Set(cajas.map((c) => nombreUnidad(c.unidad_base, 1)));
  return unidades.size === 1 ? conUnidad(total, cajas[0].unidad_base) : cantidad(total);
}

export function VentanaRanura({ zona, mueble, ranura, rect, disparador, puedeOperar, onCaja, onAgregar, onEtiqueta, onCerrar }) {
  const bloqueo = ranura.bloqueo_motivo;
  const piso = ranura.nivel === 0 ? "Piso" : `Nivel ${ranura.nivel}`;
  return (
    <Ventana rect={rect} disparador={disparador} etiqueta={`Resumen de la ranura ${ranura.codigo}`} onCerrar={onCerrar}>
      <div className="flex items-start justify-between gap-2.5">
        <div>
          <div className="gemelo-numero text-[34px] leading-none text-slate-800">{ranura.codigo}</div>
          <div className="mt-1 text-xs text-slate-500">{zona.codigo} · Mueble {mueble.letra} · {piso} · Ranura {ranura.ranura}</div>
        </div>
        <Cerrar onCerrar={onCerrar} />
      </div>
      <div className="rounded-[10px] bg-[#f5f8fc] px-2.5 py-1.5 text-xs font-semibold text-slate-700">
        {ranura.cajas.length ? `${totalRanura(ranura.cajas)} en total · ${plural(ranura.cajas.length, "producto", "productos")}` : "Vacía"}
      </div>
      {bloqueo && (
        <div role="note" className="rounded-[10px] bg-red-50 px-2.5 py-1.5 text-xs text-red-800">
          Bloqueada · {bloqueo}. No se puede colocar ni soltar cajas aquí.
        </div>
      )}
      {ranura.cajas.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {ranura.cajas.map((caja) => {
            const dif = desfase(caja);
            return (
              <button key={caja.producto_id} type="button" onClick={() => onCaja(caja)}
                className="flex items-stretch gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-left hover:border-blue-400">
                <span className="w-[5px] flex-none rounded" style={{ background: colorTipo(caja) }} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[13px] font-bold text-slate-800">{caja.nombre}</span>
                  <span className="text-[11px] text-slate-500">{caja.sku_interno ? `${caja.sku_interno} · ` : ""}caja {tamanoDe(caja)}</span>
                  <span className={`text-[11px] font-semibold ${dif === null ? "text-emerald-700" : "text-orange-700"}`}>
                    {dif === null ? "Cuadra con el sistema" : `Sistema ${cantidad(caja.cantidad_base)} · desfase ${conSigno(dif)}`}
                  </span>
                  <Antiguedad caja={caja} className="text-[11px]" />
                </span>
                <span className="flex flex-col items-end justify-center">
                  <span className="gemelo-numero text-[22px] leading-none text-slate-800">{cantidad(caja.cantidad_base)}</span>
                  <span className="text-[11px] text-slate-500">{nombreUnidad(caja.unidad_base, caja.cantidad_base)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {ranura.cajas.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 p-3.5 text-center text-[13px] text-slate-500">Ranura vacía</div>
      )}
      {puedeOperar && !bloqueo && <Boton tono="primario" onClick={onAgregar}>+ Agregar caja aquí</Boton>}
      <Boton onClick={onEtiqueta}><QrCode size={15} aria-hidden="true" />Imprimir etiqueta QR de {ranura.codigo}</Boton>
    </Ventana>
  );
}
