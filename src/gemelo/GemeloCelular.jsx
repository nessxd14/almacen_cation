import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import EscanerCodigo from "../EscanerCodigo";
import Historial from "./Historial";
import ParaContarHoy from "./ParaContarHoy";
import CantidadTraslado from "./CantidadTraslado";
import { prepararTraslado } from "./trasladoRanura";
import { animarOperacion } from "./isometrico/movimiento";
import { Aviso, Boton, Confirmar } from "./ui";
import { BotonActividad } from "./ActividadSesion";
import { ActividadContext } from "./actividadContext";
import { usePantallaCompleta } from "./usePantallaCompleta";
import { useUsuarioActual } from "../lib/useAuth";
import {
  COLOR_ANTIGUEDAD, buscarRanura, cantidad, completo, conUnidad, leerCodigo, nivelAntiguedad,
  nombreUnidad, plural, rpc, textoAntiguedad,
} from "../lib/gemelo";
import "../gemelo.css";

const GRANDE = "min-h-14 w-full text-base";

// El escáner deja de leer tras el primer código: `intento` lo vuelve a montar.
function Visor({ texto, onCodigo }) {
  const [intento, setIntento] = useState(0);
  const alLeer = useRef(onCodigo);
  useEffect(() => { alLeer.current = onCodigo; });
  const detectar = useCallback(async (codigo) => {
    await alLeer.current(codigo);
    setTimeout(() => setIntento((n) => n + 1), 1500);
  }, []);
  return (
    <div className="gemelo-visor">
      <EscanerCodigo key={intento} incrustado onDetect={detectar} />
      <span className="gemelo-esquina is-1" /><span className="gemelo-esquina is-2" />
      <span className="gemelo-esquina is-3" /><span className="gemelo-esquina is-4" />
      <span className="gemelo-barrido" />
      <p className="absolute inset-x-0 bottom-3 text-center text-sm font-semibold text-white">{texto}</p>
    </div>
  );
}

const Pie = ({ children }) => <div className="gemelo-pie">{children}</div>;

function Contar({ caja, codigo, ocupado, onGuardar }) {
  const sistema = Number(caja.cantidad_base);
  const [valor, setValor] = useState(String(Math.max(0, sistema)));
  const [revisando, revisar] = useState(false);
  const contado = Number(valor);
  const valido = valor.trim() !== "" && Number.isFinite(contado) && contado >= 0;
  const diferencia = valido ? contado - sistema : null;
  const paso = (d) => setValor(String(Math.max(0, Number(((valido ? contado : 0) + d).toPrecision(15)))));
  const unidad = caja.unidad_base;
  const enUnidad = (n) => `${n.toLocaleString("es-BO", { maximumFractionDigits: 20 })} ${nombreUnidad(unidad, n)}`;
  const ajuste = diferencia ? `${diferencia < 0 ? "−" : "+"}${enUnidad(Number(Math.abs(diferencia).toPrecision(10)))}` : "";
  return (
    <>
      <div>
        <h2 className="text-lg font-bold text-slate-800">{caja.nombre}</h2>
        <p className="text-sm text-slate-500">{codigo} · {textoAntiguedad(caja.ultimo_conteo_en)}</p>
      </div>
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-sm font-semibold">¿{/^\S*(a|ad)s?(\s|$)/i.test(unidad || "unidad") ? "Cuántas" : "Cuántos"} {nombreUnidad(unidad)} hay en la caja?</p>
        <div className="flex items-center gap-4">
          <Boton className="gemelo-paso" aria-label="Restar uno" onClick={() => paso(-1)}>−</Boton>
          <input aria-label="Cantidad contada" type="number" inputMode="decimal" min="0" step="any"
            value={valor} onChange={e => setValor(e.target.value)} disabled={ocupado}
            className="gemelo-numero h-14 w-32 rounded-lg border text-center text-3xl [appearance:textfield]" />
          <Boton className="gemelo-paso" aria-label="Sumar uno" onClick={() => paso(1)}>+</Boton>
        </div>
        <div className="flex gap-3">
          <Boton className="min-h-12 w-24" onClick={() => paso(-10)}>−10</Boton>
          <Boton className="min-h-12 w-24" onClick={() => paso(10)}>+10</Boton>
        </div>
      </div>
      <div className="flex justify-between text-sm"><span className="text-slate-500">Según sistema</span><b>{enUnidad(sistema)}</b></div>
      <div className="flex justify-between text-sm">
        <span className="text-slate-500">Diferencia</span>
        <b className={diferencia === 0 ? "text-emerald-700" : "text-orange-700"}>
          {diferencia === null ? "—" : diferencia === 0 ? "Cuadra" : ajuste}
        </b>
      </div>
      <Pie>
        {diferencia === 0 || diferencia === null ? (
          <Boton tono="primario" className={GRANDE} disabled={ocupado || !valido} onClick={() => onGuardar(contado, sistema)}>Conteo correcto</Boton>
        ) : (
          <>
            <Boton tono="naranja" className={GRANDE} disabled={ocupado} onClick={() => revisar(true)}>Ajustar al conteo</Boton>
            <span className="text-center text-xs text-slate-500">Se registrará como ajuste de {ajuste}.</span>
          </>
        )}
      </Pie>
      {revisando && <Confirmar titulo="Revisar diferencia" accion="Confirmar ajuste" tono="naranja"
        texto={`${caja.nombre} · ${codigo}. El saldo pasará de ${enUnidad(sistema)} a ${enUnidad(contado)}. El ajuste quedará registrado a tu nombre.`}
        onCerrar={() => revisar(false)} onConfirmar={() => onGuardar(contado, sistema)} />}
    </>
  );
}

function Colocar({ destino, ocupado, avisar, onColocar }) {
  const [producto, setProducto] = useState(null);
  const [valor, setValor] = useState(0);
  const [solo, setSolo] = useState(false);

  async function leer(codigo) {
    try {
      const leido = await leerCodigo(codigo);
      if (leido.tipo === "ranura") { avisar("Ese código es de una ranura. Escanea la etiqueta de la caja.", "error"); return; }
      if (leido.tipo !== "producto") { avisar("Código no reconocido", "error"); return; }
      const ficha = await rpc("gemelo_producto", { p_producto_id: leido.id });
      const enPu = Math.max(0, Number(ficha.por_ubicar_base));
      setProducto({ ...ficha, enPu });
      setValor(enPu);
      setSolo(!(enPu > 0));
    } catch (e) {
      avisar(e.message, "error");
    }
  }

  if (!producto) return <Visor texto="Escanea la etiqueta de la caja" onCodigo={leer} />;

  const { enPu, unidad_base: unidad } = producto;
  const paso = (d) => setValor((v) => Math.min(enPu, Math.max(0, Number((v + d).toFixed(3)))));
  const valido = solo || (valor > 0 && valor <= enPu);
  return (
    <>
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold text-slate-800">{producto.nombre}</h2>
        <p className="text-sm text-slate-500">En Por ubicar: {conUnidad(enPu, unidad)}</p>
      </div>
      {!(enPu > 0) && <p className="text-sm text-orange-800">Este producto no está en Por ubicar. Solo se asignará la ubicación.</p>}
      <div className={`flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 ${solo ? "opacity-40" : ""}`}>
        <p className="text-sm font-semibold">Cantidad a traer ({nombreUnidad(unidad)})</p>
        <div className="flex items-center gap-4">
          <Boton className="gemelo-paso" aria-label="Restar uno" disabled={solo} onClick={() => paso(-1)}>−</Boton>
          <input type="number" inputMode="decimal" aria-label="Cantidad a traer" disabled={solo} value={valor}
            onChange={(e) => setValor(Number(e.target.value))}
            className="gemelo-numero h-16 w-32 rounded-xl border text-center text-4xl [appearance:textfield]" />
          <Boton className="gemelo-paso" aria-label="Sumar uno" disabled={solo} onClick={() => paso(1)}>+</Boton>
        </div>
      </div>
      <label className="flex min-h-12 items-center gap-3 text-sm">
        <input type="checkbox" className="h-5 w-5" checked={solo} disabled={!(enPu > 0)} onChange={(e) => setSolo(e.target.checked)} />
        Solo asignar ubicación (sin mover stock)
      </label>
      <Pie>
        <Boton tono="primario" className={GRANDE} disabled={ocupado || !valido} onClick={() => onColocar(producto, solo ? 0 : valor)}>
          Colocar en {destino}
        </Boton>
      </Pie>
    </>
  );
}

export default function GemeloCelular({ onSalir, entrada, fullscreen }) {
  const actividad = useContext(ActividadContext);
  const usuario = useUsuarioActual();
  const puedeOperar = usuario?.rol === "admin" || usuario?.rol === "almacenero";
  const pantalla = usePantallaCompleta(false);

  const [paso, setPaso] = useState({ id: "inicio" }); // { id, ubicacionId, productoId }
  const [version, setVersion] = useState(0);
  const [lugar, setLugar] = useState(null); // { ubicacionId, zona, mueble, ranura }
  const [avance, setAvance] = useState(null);
  const [destino, setDestino] = useState(null); // destino leído al mover
  const [historial, setHistorial] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const enCurso = useRef(false);
  const avisar = useCallback((texto, tipo = "ok") => setAviso({ texto, tipo }), []);
  const cerrarAviso = useCallback(() => setAviso(null), []);
  const recargar = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    window.addEventListener("focus", recargar);
    return () => window.removeEventListener("focus", recargar);
  }, [recargar]);

  useEffect(() => {
    let vigente = true;
    rpc("gemelo_avance").then((d) => { if (vigente) setAvance(d); }).catch((e) => { if (vigente) avisar(e.message, "error"); });
    return () => { vigente = false; };
  }, [version, avisar]);

  const { ubicacionId } = paso;
  const ranuraContada = paso.conteoFinalizado ? ubicacionId : null;
  useEffect(() => {
    if (ranuraContada != null) animarOperacion(ranuraContada, { conteo: true });
  }, [ranuraContada]);

  useEffect(() => {
    if (ubicacionId == null) return undefined;
    let vigente = true;
    (async () => {
      try {
        const donde = await rpc("gemelo_ranura_ver", { p_ubicacion_id: ubicacionId });
        const zona = await rpc("gemelo_zona", { p_zona_id: donde.zona_id });
        if (vigente) setLugar({ ubicacionId, zona, ...buscarRanura(zona, ubicacionId) });
      } catch (e) {
        if (vigente) { avisar(e.message, "error"); setPaso({ id: "inicio" }); }
      }
    })();
    return () => { vigente = false; };
  }, [ubicacionId, version, avisar]);

  const listo = lugar && lugar.ubicacionId === ubicacionId && lugar.ranura ? lugar : null;
  const ranura = listo?.ranura;
  const etiqueta = listo ? completo(listo.zona.codigo, ranura.codigo) : "";
  const caja = ranura?.cajas.find((c) => c.producto_id === paso.productoId);

  const abrirRanura = (id, anterior, conteoFinalizado = false) => {
    setHistorial(false);
    setDestino(null);
    setPaso({ id: "ranura", ubicacionId: id, anterior, conteoFinalizado });
  };
  const volver = () => (paso.id === "ranura" ? setPaso({ id: "inicio" }) : abrirRanura(ubicacionId, paso));

  async function ejecutar(nombre, args, mensaje) {
    if (enCurso.current) return;
    enCurso.current = true;
    setOcupado(true);
    try {
      await rpc(nombre, args);
      avisar(mensaje);
      actividad?.registrar(mensaje);
      abrirRanura(ubicacionId, paso, nombre === "gemelo_conteo_registrar");
    } catch (e) {
      avisar(e.message, "error");
      if (e.cambio) abrirRanura(ubicacionId, paso);
    } finally {
      enCurso.current = false;
      setOcupado(false);
      recargar();
    }
  }

  async function leerEnInicio(codigo) {
    try {
      const leido = await leerCodigo(codigo);
      if (leido.tipo === "ranura") abrirRanura(leido.id);
      else if (leido.tipo === "producto") avisar("Ese código es de un producto. Escanea la etiqueta de la ranura.", "error");
      else avisar("Código no reconocido", "error");
    } catch (e) {
      avisar(e.message, "error");
    }
  }

  async function leerDestino(codigo) {
    try {
      const leido = await leerCodigo(codigo);
      if (leido.tipo !== "ranura") { avisar("Escanea la etiqueta de la ranura destino.", "error"); return; }
      if (leido.id === ubicacionId) { avisar("La caja ya está en esa ranura.", "error"); return; }
      setDestino(await rpc("gemelo_ranura_ver", { p_ubicacion_id: leido.id }));
    } catch (e) {
      avisar(e.message, "error");
    }
  }

  const titulo = {
    inicio: "Gemelo digital", ranura: ranura ? `Ranura ${ranura.codigo}` : "Ranura",
    contar: "Contar", colocar: "Colocar caja", mover: "Mover caja",
  }[paso.id];

  return (
    <div className="gemelo gemelo-celular">
      <header className="flex items-center gap-2">
        {paso.id !== "inicio" ? (
          <Boton className="h-12 w-12 !px-0" aria-label="Volver" onClick={volver}><ArrowLeft size={20} /></Boton>
        ) : (onSalir || pantalla.activa) && (
          <Boton className="h-12 w-12 !px-0" aria-label={onSalir ? "Volver al gemelo de escritorio" : "Volver a Almacén"}
            onClick={onSalir || pantalla.volver}><ArrowLeft size={20} /></Boton>
        )}
        <div>
          <div className="gemelo-numero text-lg text-slate-800">{titulo}</div>
          <div className="text-xs text-slate-500">{paso.id === "inicio" ? "Modo celular" : etiqueta}</div>
        </div>
        <div className="ml-auto flex items-center gap-1"><BotonActividad compacto />{fullscreen}</div>
      </header>

      <main key={`${paso.id}:${ubicacionId ?? ""}`} className="gemelo-deslizar flex flex-1 flex-col gap-3">
        {paso.id === "inicio" && (
          <>
            {entrada && <nav className="flex flex-wrap items-center gap-2" aria-label="Vista del gemelo">{entrada}</nav>}
            <Visor texto="Apunta al QR de la ranura" onCodigo={leerEnInicio} />
            <ParaContarHoy zonaId={null} limite={3} version={version} onElegir={(c) => abrirRanura(c.ubicacion_id)} />
            {avance && (
              <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <b className="text-sm text-orange-900">Por ubicar · {plural(avance.cajas_por_ubicar, "caja", "cajas")}</b>
                  <span className="text-xs font-semibold text-orange-800">{avance.porcentaje}% ubicado</span>
                </div>
                <div className="my-2 h-2 overflow-hidden rounded-full bg-orange-100">
                  <div className="h-full rounded-full bg-orange-500" style={{ width: `${avance.porcentaje}%` }} />
                </div>
                <p className="text-xs text-orange-900">Escanea una ranura y toca «Colocar caja aquí» para ir vaciando Por ubicar.</p>
              </div>
            )}
          </>
        )}

        {paso.id !== "inicio" && !listo && <p role="status" className="text-sm text-slate-500">Cargando la ranura…</p>}

        {paso.id === "ranura" && listo && (
          <>
            <div className="flex items-end justify-between gap-3 rounded-2xl bg-slate-800 p-4 text-white">
              <div>
                <div className="text-xs text-white/70">{listo.zona.codigo} · Nivel {ranura.nivel} · Ranura {ranura.ranura}</div>
                <div className="gemelo-numero text-4xl">{ranura.codigo}</div>
              </div>
              <div className="text-sm font-semibold">{plural(ranura.cajas.length, "caja", "cajas")}</div>
            </div>
            {ranura.bloqueo_motivo && (
              <div role="note" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
                Bloqueada · {ranura.bloqueo_motivo}. No se puede colocar ni soltar cajas aquí.
              </div>
            )}
            {ranura.cajas.map((c) => (
              <article key={c.producto_id}
                data-ranura-gemelo={ranuraContada != null && paso.anterior.productoId === c.producto_id ? ubicacionId : undefined}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3">
                <div className="flex items-center gap-3">
                  <span className="gemelo-carton h-14 w-[72px]">
                    <span className={`gemelo-etiqueta ${c.tipo === "libro" ? "is-libro" : ""}`}>
                      <span className="gemelo-numero text-lg">{cantidad(c.cantidad_base)}</span>
                    </span>
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold leading-snug text-slate-800">{c.nombre}</div>
                    {c.sku_interno && <div className="text-xs text-slate-500">{c.sku_interno}</div>}
                    <div className="text-xs text-slate-500">{conUnidad(c.cantidad_base, c.unidad_base)}</div>
                    {c.conteo_pendiente && <div className="text-xs font-semibold text-orange-700">Desfase pendiente</div>}
                    <div className={`text-xs font-semibold ${COLOR_ANTIGUEDAD[nivelAntiguedad(c.ultimo_conteo_en)]}`}>
                      {textoAntiguedad(c.ultimo_conteo_en)}
                    </div>
                  </div>
                </div>
                {puedeOperar && (
                  <div className="flex gap-2">
                    <Boton tono="primario" className="min-h-12 flex-1"
                      autoFocus={paso.anterior?.id === "contar" && paso.anterior.productoId === c.producto_id}
                      onClick={() => setPaso({ id: "contar", ubicacionId, productoId: c.producto_id })}>Contar</Boton>
                    <Boton className="min-h-12 flex-1"
                      autoFocus={paso.anterior?.id === "mover" && paso.anterior.productoId === c.producto_id}
                      onClick={() => { setDestino(null); setPaso({ id: "mover", ubicacionId, productoId: c.producto_id }); }}>Mover</Boton>
                  </div>
                )}
              </article>
            ))}
            {ranura.cajas.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500">Ranura vacía</p>}
            <Boton className="min-h-12" aria-expanded={historial} onClick={() => setHistorial((v) => !v)}>
              {historial ? "Ocultar historial" : "Ver historial de la ranura"}
            </Boton>
            {historial && <Historial ubicacionId={ubicacionId} limite={6} version={version} />}
            {puedeOperar && !ranura.bloqueo_motivo && (
              <Pie><Boton tono="primario" className={GRANDE} onClick={() => setPaso({ id: "colocar", ubicacionId })}>+ Colocar caja aquí</Boton></Pie>
            )}
          </>
        )}

        {paso.id === "contar" && listo && caja && puedeOperar && (
          <Contar key={`${caja.producto_id}:${caja.cantidad_base}`} caja={caja} codigo={ranura.codigo} ocupado={ocupado}
            onGuardar={(contado, sistema) => ejecutar("gemelo_conteo_registrar",
              { p_producto_id: caja.producto_id, p_ubicacion_id: ubicacionId, p_contado_base: contado, p_sistema_visto: sistema },
              contado === sistema ? "Conteo confirmado · sin cambios en el stock" : "Ajuste registrado")} />
        )}

        {paso.id === "colocar" && listo && puedeOperar && (
          <Colocar destino={etiqueta} ocupado={ocupado} avisar={avisar}
            onColocar={(producto, traer) => ejecutar("gemelo_colocar",
              { p_producto_id: producto.producto_id, p_ubicacion_destino: ubicacionId, p_cantidad_base: traer },
              `Ubicación asignada: ${producto.nombre} → ${etiqueta}`)} />
        )}

        {paso.id === "mover" && listo && caja && puedeOperar && (destino ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-800">
            <CantidadTraslado key={destino.ubicacion_id} nombre={caja.nombre} saldo={Number(caja.cantidad_base)}
              unidad={caja.unidad_base} destino={completo(destino.zona, destino.codigo)} ocupado={ocupado}
              onCancelar={() => setDestino(null)} textoCancelar="Escanear otra ranura"
              onMover={(cantidad, soloAsignar) => {
                const { rpc: operacion, args } = prepararTraslado({
                  productoId: caja.producto_id, origen: ubicacionId, destino: destino.ubicacion_id,
                  saldo: Number(caja.cantidad_base), cantidad, soloAsignar,
                });
                return ejecutar(operacion, args,
                  `${soloAsignar ? "Destino asignado" : "Caja movida"}: ${caja.nombre} → ${completo(destino.zona, destino.codigo)}`);
              }}/>
          </div>
        ) : <Visor texto="Escanea la ranura destino" onCodigo={leerDestino} />)}

        {(paso.id === "contar" || paso.id === "mover") && listo && !caja && (
          <p className="text-sm text-slate-600">Esa caja ya no está en la ranura.</p>
        )}
      </main>
      <Aviso aviso={aviso} onCerrar={cerrarAviso} />
    </div>
  );
}
