import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Maximize2, QrCode, X } from "lucide-react";
import QRCode from "qrcode";
import { Boton, Dato, Rotulo } from "./ui";
import Ocupacion from "./isometrico/Ocupacion";
import Historial from "./Historial";
import ParaContarHoy from "./ParaContarHoy";
import { enlaceFicha } from "../lib/fichaProducto";
import {
  COLOR_ANTIGUEDAD, MOTIVOS_BLOQUEO, TAMANOS, abreviaturaUnidad, cantidad, completo, conSigno, conUnidad, fechaCorta,
  nivelAntiguedad, nombreNivel, nombreUnidad, plural, rpc, resumenMueble, tamanoDe, textoAntiguedad,
} from "../lib/gemelo";

const Cerrar = ({ titulo, onCerrar }) => (
  <div className="flex items-center justify-between">
    <Rotulo>{titulo}</Rotulo>
    <Boton className="w-10 !px-0" aria-label="Cerrar detalle" onClick={onCerrar}><X size={16} /></Boton>
  </div>
);

const Barra = ({ titulo, porcentaje }) => (
  <div>
    <div className="mb-1.5 flex justify-between text-xs text-slate-500"><span>{titulo}</span><span>{porcentaje}%</span></div>
    <div className="h-2 overflow-hidden rounded-full bg-slate-200">
      <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${porcentaje}%` }} />
    </div>
  </div>
);

const Antiguedad = ({ caja }) => (
  <span className={`text-xs font-semibold ${COLOR_ANTIGUEDAD[nivelAntiguedad(caja.ultimo_conteo_en)]}`}>
    {textoAntiguedad(caja.ultimo_conteo_en)}
  </span>
);

export function ResumenZona({ zona, version, onAbrir, onContarHoy, onIniciarConteo, onAlertas }) {
  const muebles = zona.muebles.map((m) => ({ mueble: m, ...resumenMueble(m) }));
  const suma = (campo) => muebles.reduce((s, m) => s + m[campo], 0);
  return (
    <div className="gemelo-aparecer flex flex-col gap-4">
      <Ocupacion muebles={zona.muebles} alertas={suma("desfases")} onAlertas={onAlertas} onAbrir={onAbrir} />
      <ParaContarHoy zonaId={zona.id} version={version} onElegir={onContarHoy} onIniciar={onIniciarConteo} />
      {muebles.length > 0 && (
        <details className="gd-desglose">
          <summary>Desfases por mueble</summary>
          <div className="flex flex-col gap-1.5">
            {muebles.map(({ mueble, desfases }) => (
              <button key={mueble.id} type="button" onClick={() => onAbrir(mueble.id)}
                className="flex min-h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 text-left">
                <span className="gemelo-numero w-6">{mueble.letra}</span>
                <span className="flex-1 text-[13px]">{mueble.nombre || `Mueble ${mueble.letra}`}</span>
                <span className={`text-xs font-bold ${desfases ? "text-orange-700" : "text-emerald-700"}`}>
                  {desfases ? plural(desfases, "desfase", "desfases") : "Cuadra"}
                </span>
              </button>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

export function ResumenMueble({ mueble }) {
  const r = resumenMueble(mueble);
  return (
    <div className="gemelo-aparecer flex flex-col gap-4">
      <Rotulo>Resumen del mueble {mueble.letra}</Rotulo>
      <div className="grid grid-cols-2 gap-2">
        <Dato titulo="Niveles" valor={r.filas} nota={`del 0 al ${Math.max(r.filas - 1, 0)}`} />
        <Dato titulo="Ranuras" valor={r.ranuras} nota={plural(r.ocupadas, "ocupada", "ocupadas")} />
        <Dato titulo="Cajas" valor={r.cajas} nota="productos ubicados" />
        <Dato titulo="Desfases" valor={r.desfases} nota="conteo ≠ sistema" naranja />
      </div>
      <Barra titulo="Ocupación" porcentaje={r.ocupacion} />
      <p className="border-t border-slate-200 pt-3 text-[13px] leading-relaxed text-slate-500">
        Toca una caja para ver su conteo y ubicación, o una ranura para ver qué contiene. El número grande de cada caja es la
        cantidad en su unidad base; el punto naranja marca un conteo pendiente.
      </p>
    </div>
  );
}

export function PanelRanura({
  ranura, version, puedeOperar, esAdmin, ocupado, enfocarProducto, onCaja, onAgregar, onBloquear, onDesbloquear, onEtiqueta, onCerrar,
}) {
  const bloqueo = ranura.bloqueo_motivo;
  return (
    <div className="gemelo-aparecer flex flex-col gap-4">
      <Cerrar titulo="Ranura seleccionada" onCerrar={onCerrar} />
      <div>
        <div className="gemelo-numero text-4xl text-slate-800">{ranura.codigo}</div>
        <div className="mt-1 text-[13px] text-slate-500">
          {nombreNivel(ranura.nivel) === "Piso" ? "Piso" : `Nivel ${ranura.nivel}`} · Ranura {ranura.ranura} · {plural(ranura.cajas.length, "caja", "cajas")}
        </div>
      </div>
      {bloqueo && (
        <div role="note" className="rounded-xl border border-red-200 bg-red-50 p-3 text-[13px] font-medium text-red-800">
          Bloqueada · {bloqueo}. No se puede colocar ni soltar cajas aquí.
        </div>
      )}
      {ranura.cajas.length === 0 && !bloqueo && (
        <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-[13px] text-slate-500">
          Ranura vacía. Agrega una caja o mueve una desde otra ranura.
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        {ranura.cajas.map((caja) => (
          <button key={caja.producto_id} type="button" autoFocus={enfocarProducto === caja.producto_id} onClick={() => onCaja(caja)}
            className="flex min-h-12 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-left">
            <span className={`w-1.5 self-stretch rounded ${caja.tipo === "libro" ? "bg-violet-600" : "bg-blue-600"}`} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-[13px] font-medium">
              <span>{caja.nombre}</span>
              {caja.sku_interno && <small className="text-[11px] text-slate-500">{caja.sku_interno}</small>}
              {caja.conteo_pendiente && <small className="text-[11px] text-orange-700">Desfase pendiente</small>}
            </span>
            <span className="flex flex-col items-end leading-tight">
              <span className="gemelo-numero text-lg">{cantidad(caja.cantidad_base)}</span>
              <span className="text-[11px] text-slate-500">{nombreUnidad(caja.unidad_base, caja.cantidad_base)}</span>
            </span>
          </button>
        ))}
      </div>
      {puedeOperar && !bloqueo && <Boton tono="primario" onClick={() => onAgregar(ranura)}>+ Agregar caja a esta ranura</Boton>}
      {esAdmin && (bloqueo ? (
        <Boton disabled={ocupado} onClick={() => onDesbloquear(ranura)}>Desbloquear ranura</Boton>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[13px] font-semibold text-slate-600">Bloquear ranura:</span>
          {MOTIVOS_BLOQUEO.map((motivo) => (
            <Boton key={motivo} tono="peligro" disabled={ocupado} onClick={() => onBloquear(ranura, motivo)}>{motivo}</Boton>
          ))}
        </div>
      ))}
      <Boton onClick={onEtiqueta}><QrCode size={15} aria-hidden="true" />Imprimir etiqueta QR de {ranura.codigo}</Boton>
      <Historial ubicacionId={ranura.ubicacion_id} limite={6} version={version} />
    </div>
  );
}

function CodigoQr({ enlace }) {
  const { size, path } = useMemo(() => {
    const qr = QRCode.create(enlace, { errorCorrectionLevel: "M" });
    let d = "";
    for (let y = 0; y < qr.modules.size; y++) for (let x = 0; x < qr.modules.size; x++) if (qr.modules.get(y, x)) d += `M${x + 2},${y + 2}h1v1h-1z`;
    return { size: qr.modules.size + 4, path: d };
  }, [enlace]);
  return (
    <svg width="76" height="76" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Código QR de la ficha del producto" shapeRendering="crispEdges" className="flex-none">
      <rect width={size} height={size} fill="#fff" /><path d={path} fill="#0f1b2d" />
    </svg>
  );
}

// Se monta con key = ubicación + producto + saldo: el contador arranca de nuevo si algo cambió.
function Conteo({ caja, ocupado, onContar }) {
  const sistema = Number(caja.cantidad_base);
  const [valor, setValor] = useState(String(Math.max(0, Number(caja.conteo_pendiente?.contado ?? sistema))));
  const contado = Number(valor);
  const valido = valor.trim() !== "" && Number.isFinite(contado) && contado >= 0;
  const diferencia = valido ? Number((contado - sistema).toFixed(3)) : null;
  const paso = (d) => setValor(String(Math.max(0, Number(((valido ? contado : 0) + d).toFixed(3)))));
  const unidad = caja.unidad_base;

  return (
    <>
      <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center justify-between gap-2.5">
          <span className="flex flex-col">
            <span className="text-[13px] font-semibold">Conteo físico</span>
            <span className="text-xs text-slate-500">en {nombreUnidad(unidad)}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <Boton className="w-10 !px-0" aria-label="Restar uno" onClick={() => paso(-1)}>−</Boton>
            <input type="number" inputMode="decimal" min="0" value={valor} onChange={(e) => setValor(e.target.value)}
              aria-label="Cantidad contada" className="gemelo-numero h-10 w-24 rounded-lg border text-center text-xl [appearance:textfield]" />
            <Boton className="w-10 !px-0" aria-label="Sumar uno" onClick={() => paso(1)}>+</Boton>
          </span>
        </div>
        <Antiguedad caja={caja} />
        <div className="flex justify-between text-[13px]">
          <span className="text-slate-500">Según sistema</span><span className="font-semibold">{conUnidad(sistema, unidad)}</span>
        </div>
        <div className="flex items-center justify-between text-[13px]">
          <span className="text-slate-500">Diferencia</span>
          <span data-testid="diferencia"
            className={`rounded-lg px-2 py-0.5 font-bold ${diferencia === 0 ? "bg-emerald-50 text-emerald-700" : "bg-orange-50 text-orange-700"}`}>
            {diferencia === null ? "—" : diferencia === 0 ? "Cuadra" : `${conSigno(diferencia)} ${nombreUnidad(unidad, diferencia)}`}
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        {diferencia === 0 || diferencia === null ? (
          <Boton tono="primario" disabled={ocupado || !valido} onClick={() => onContar(contado, sistema)}>Conteo correcto</Boton>
        ) : (
          <>
            <Boton tono="naranja" disabled={ocupado} onClick={() => onContar(contado, sistema)}>Ajustar al conteo</Boton>
            <span className="text-xs text-slate-500">Se registrará como ajuste de {conSigno(diferencia)} {nombreUnidad(unidad, diferencia)}.</span>
          </>
        )}
        {caja.ultimo_conteo && (
          <span className="text-xs text-slate-500">
            Último conteo: {fechaCorta(caja.ultimo_conteo.fecha)} · {caja.ultimo_conteo.usuario} · {caja.ultimo_conteo.resultado === "AJUSTE" ? "Ajuste" : "Correcto"}
          </span>
        )}
      </div>
    </>
  );
}

export function PanelCaja({
  zona, mueble, ranura, caja, sucursalId, version, puedeOperar, ocupado,
  desdeLista, onVolverRanura, onCerrar, onFicha, onTamano, onContar, onMover, onQuitar, onIr, onPrincipal, onEtiqueta,
}) {
  const [lugares, setLugares] = useState({ productoId: null, filas: [] });
  useEffect(() => {
    let vigente = true;
    rpc("gemelo_producto", { p_producto_id: caja.producto_id })
      .then((d) => { if (vigente) setLugares({ productoId: caja.producto_id, filas: d?.lugares || [] }); })
      .catch(() => { if (vigente) setLugares({ productoId: caja.producto_id, filas: [] }); });
    return () => { vigente = false; };
  }, [caja.producto_id, version]);

  const otras = lugares.productoId === caja.producto_id
    ? lugares.filas.filter((l) => l.tipo === "ranura" && l.ubicacion_id !== ranura.ubicacion_id) : [];
  const tamano = tamanoDe(caja);

  return (
    <div className="gemelo-aparecer flex flex-col gap-4">
      <Cerrar titulo="Caja seleccionada" onCerrar={onCerrar} />
      <Boton autoFocus={desdeLista} onClick={onVolverRanura}><ArrowLeft size={15} aria-hidden="true" />Volver a la ranura {ranura.codigo}</Boton>
      <div className="flex items-center gap-3.5">
        <span className="gemelo-carton h-14 w-[72px]">
          <span className={`gemelo-etiqueta ${caja.tipo === "libro" ? "is-libro" : ""}`}>
            <span className="gemelo-numero text-xl">{cantidad(caja.cantidad_base)}</span>
          </span>
        </span>
        <div className="min-w-0">
          <div className="text-base font-bold leading-snug text-slate-800">{caja.nombre}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            {caja.sku_interno && <span>{caja.sku_interno}</span>}
            {puedeOperar ? (
              <select aria-label="Tamaño de caja" value={tamano} disabled={ocupado} onChange={(e) => onTamano(e.target.value)}
                className="rounded-lg border px-1.5 py-0.5 text-xs font-semibold">
                {Object.keys(TAMANOS).map((t) => <option key={t} value={t}>caja {t}</option>)}
              </select>
            ) : <span>caja {tamano}</span>}
          </div>
          <div className="mt-1.5 inline-block rounded-lg bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-900">
            Unidad base: {nombreUnidad(caja.unidad_base, 1)}
          </div>
        </div>
      </div>
      <Boton onClick={onFicha}><Maximize2 size={15} />Ver ficha del producto</Boton>

      {caja.es_principal ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] font-semibold text-amber-800">
          ★ Ubicación principal · se repone primero
        </div>
      ) : puedeOperar && (
        <Boton disabled={ocupado} onClick={onPrincipal}>★ Marcar como ubicación principal</Boton>
      )}

      <div>
        <Rotulo className="mb-2">Ubicación · almacén {zona.codigo}</Rotulo>
        <div className="grid grid-cols-3 gap-2">
          <Dato titulo="Mueble" valor={mueble.letra} />
          <Dato titulo="Nivel" valor={ranura.nivel} />
          <Dato titulo="Ranura" valor={ranura.ranura} />
        </div>
      </div>

      {puedeOperar ? (
        <>
          <Conteo key={`${ranura.ubicacion_id}:${caja.producto_id}:${caja.cantidad_base}:${caja.conteo_pendiente?.fecha}`}
            caja={caja} ocupado={ocupado} onContar={onContar} />
          <div className="flex flex-wrap gap-2">
            <Boton className="flex-1" disabled={ocupado} onClick={onMover}>Mover de ranura</Boton>
            <Boton className="flex-1" disabled={ocupado} onClick={onQuitar}>Quitar de la ranura</Boton>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-[13px]">
          Según sistema: <b>{conUnidad(caja.cantidad_base, caja.unidad_base)}</b>
          <div className="mt-1"><Antiguedad caja={caja} /></div>
          {caja.conteo_pendiente && <div className="mt-1 text-orange-700">Conteo pendiente: {conUnidad(caja.conteo_pendiente.contado, caja.unidad_base)}</div>}
        </div>
      )}

      <div className="flex items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-2.5">
        <CodigoQr enlace={enlaceFicha(caja.producto_id, sucursalId)} />
        <div className="min-w-0">
          <Rotulo>QR de la ficha del producto</Rotulo>
          <div className="mt-1 break-words text-xs text-slate-700">{caja.sku_interno || caja.nombre}</div>
        </div>
      </div>
      <Boton onClick={onEtiqueta}><QrCode size={15} aria-hidden="true" />Imprimir etiqueta QR de {ranura.codigo}</Boton>

      <Historial ubicacionId={ranura.ubicacion_id} limite={5} version={version} />

      {otras.length > 0 && (
        <div>
          <Rotulo className="mb-2">También está en</Rotulo>
          <div className="flex flex-wrap gap-1.5">
            {otras.map((l) => (
              <Boton key={l.ubicacion_id} onClick={() => onIr({ zonaId: l.zona_id, muebleId: l.mueble_id, ubicacionId: l.ubicacion_id, productoId: caja.producto_id })}>
                <span className="gemelo-numero">{completo(l.zona, l.codigo)}</span>
                <span className="font-medium text-slate-500">{cantidad(l.cantidad_base)} {abreviaturaUnidad(caja.unidad_base)}</span>
              </Boton>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
