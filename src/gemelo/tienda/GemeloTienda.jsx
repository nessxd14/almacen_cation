import EscanerCodigo from "../../EscanerCodigo";
import SeccionConteo from "./SeccionConteo";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardCheck, Loader, PackageSearch, Move, PanelRightOpen, ScanLine, Search, X } from "lucide-react";
import CatalogDialog from "../../CatalogDialog";
import PlanoTienda from "./PlanoTienda";
import MuebleTienda from "./MuebleTienda";
import { PanelGeneral, PanelProducto, PanelRanuraTienda } from "./PanelesTienda";
import { DialogoConteo, DialogoExhibir, DialogoMueble, DialogoReponer } from "./DialogosTienda";
import { VentanaProductoTienda, VentanaRanuraTienda } from "./VentanasTienda";
import EtiquetasRanura from "../EtiquetasRanura";
import { Aviso, Boton, Confirmar, Rotulo } from "../ui";
import { ActividadContext } from "../actividadContext";
import { usePantallaCompleta } from "../usePantallaCompleta";
import { animarOperacion, origenMovimiento } from "../isometrico/movimiento";
import Visor from "../isometrico/Visor";
import Cabecera from "../isometrico/Cabecera";
import Ocupacion from "../isometrico/Ocupacion";
import { supabase } from "../../supabaseClient";
import { useUsuarioActual } from "../../lib/useAuth";
import { cantidad, conSigno, conUnidad, enfocarRanura, leerCodigo, plural } from "../../lib/gemelo";
import EnTienda from "../../EnTienda";
import AsignacionesTienda from "./AsignacionesTienda";
import ParaContarHoyTienda from "./ParaContarHoyTienda";
import {
  PREFIJO_QR_TIENDA, buscarEnTienda, buscarRanuraTienda, indiceProductos, lugarLibre, permisosTienda, qrTienda,
  ranurasMueble, rpcTienda,
} from "../../lib/tienda";

const CODIGO_RANURA = /^[A-Z]{1,2}[12]?-\d+-\d+$/;

// Sin intervalos: se lee al abrir, después de cada acción y al volver a la ventana.
export default function GemeloTienda({ tablet, compactoInicial = false, selector, onCelular, fullscreen }) {
  const actividad = useContext(ActividadContext);
  const usuario = useUsuarioActual();
  const permisos = permisosTienda(usuario?.rol);
  const puedeRevisarReportes = ["admin", "gerente", "almacenero"].includes(usuario?.rol);

  const [datos, setDatos] = useState(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [version, setVersion] = useState(0);
  const [vista, setVista] = useState(null); // id del mueble abierto; null = plano
  const [cara, setCara] = useState(1);
  const [origenZoom, setOrigenZoom] = useState("50% 40%");
  const [seleccion, setSeleccion] = useState(null); // { ranuraId, productoId|null }
  const [vistaRapida, setVistaRapida] = useState(false);
  const [ventana, setVentana] = useState(null); // { ranuraId, productoId|null, rect, disparador }
  const [moviendo, setMoviendo] = useState(null); // { productoId, desde, nombre, codigo } o { exhibir: true, … }
  const [destinoExhibicion, setDestinoExhibicion] = useState(null);
  const [dialogo, setDialogo] = useState(null); // { tipo, … }
  const [confirmacion, setConfirmacion] = useState(null);
  const [etiquetas, setEtiquetas] = useState(null); // { muebleId, ranuraId|null }
  const [editando, setEditando] = useState(false);
  const [zonaEnEdicion, setZonaEnEdicion] = useState(null);
  const [capa, setCapa] = useState(null); // "huecos" | "antiguedad"
  const [compacto, setCompacto] = useState(compactoInicial);
  const [texto, setTexto] = useState("");
  const [desplegado, setDesplegado] = useState(false);
  const [cajon, setCajon] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [panelEnTienda, setPanelEnTienda] = useState(false);
  const [panelAsignaciones, setPanelAsignaciones] = useState(false);
  const [escaneando, setEscaneando] = useState(false);
  const [planoPorcentual, setPlanoPorcentual] = useState(false);
  const [panelConteo, setPanelConteo] = useState(null);
  const enCurso = useRef(false);
  const entradaBusqueda = useRef(null);
  const primeraExhibicion = useRef(null);

  const pantalla = usePantallaCompleta(etiquetas !== null || escaneando);
  const avisar = useCallback((mensaje, tipo = "ok") => setAviso({ texto: mensaje, tipo }), []);
  const cerrarAviso = useCallback(() => setAviso(null), []);
  const recargar = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let vigente = true;
    rpcTienda("tienda_gemelo")
      .then((d) => { if (vigente) { setDatos(d); setErrorCarga(""); } })
      .catch((e) => { if (vigente) setErrorCarga(e.message); });
    return () => { vigente = false; };
  }, [version]);

  useEffect(() => {
    window.addEventListener("focus", recargar);
    return () => window.removeEventListener("focus", recargar);
  }, [recargar]);

  const indice = useMemo(() => indiceProductos(datos), [datos]);
  const muebles = useMemo(() => datos?.muebles || [], [datos]);
  const mueble = muebles.find((m) => m.id === vista) || null;
  const ranuraSel = seleccion ? buscarRanuraTienda(datos, seleccion.ranuraId) : null;
  const productoSel = ranuraSel && seleccion.productoId != null
    ? ranuraSel.productos.find((p) => p.id === seleccion.productoId) || null : null;
  const lugaresSel = productoSel ? indice.get(productoSel.id)?.lugares || [] : [];
  const huecos = (datos?.para_reponer || []).filter((p) => p.motivo === "hueco").length;
  const exhibidos = indice.size;
  const filtro = { texto, huecos: capa === "huecos", antiguedad: capa === "antiguedad" };
  const codigoBuscado = texto.trim().toUpperCase();
  const ranuraDirecta = CODIGO_RANURA.test(codigoBuscado) && muebles.flatMap(ranurasMueble).find(r => r.codigo === codigoBuscado);
  const resultados = texto.trim() ? buscarEnTienda(datos, indice, texto) : null;

  /* ── acciones ───────────────────────────────────────────────────────── */
  // Un modal cierra la ventana flotante: al volver no debe reaparecer sobre el mueble.
  const abrirDialogo = (d) => { setVentana(null); setDialogo(d); };
  const confirmar = (c) => { setVentana(null); setConfirmacion(c); };

  async function ejecutar(nombre, args, mensaje, despues) {
    if (enCurso.current) return false;
    enCurso.current = true;
    setOcupado(true);
    try {
      const r = await rpcTienda(nombre, args);
      if (mensaje) {
        const texto = typeof mensaje === "function" ? mensaje(r) : mensaje;
        avisar(texto);
        actividad?.registrar(texto);
      }
      despues?.(r);
      return true;
    } catch (e) {
      avisar(e.message, "error");
      if (e.cambio) setDialogo(null);
      return false;
    } finally {
      enCurso.current = false;
      setOcupado(false);
      recargar();
    }
  }

  function prepararEdicionPlano() {
    setMoviendo(null);
    setVentana(null);
    setEditando(false);
  }

  function abrirMueble(id, bloque) {
    const plano = bloque?.closest?.(".gemelo-plano")?.getBoundingClientRect();
    const r = bloque?.getBoundingClientRect?.();
    if (plano?.width && r) {
      setOrigenZoom(`${(((r.left + r.width / 2 - plano.left) / plano.width) * 100).toFixed(1)}% ${(((r.top + r.height / 2 - plano.top) / plano.height) * 100).toFixed(1)}%`);
    }
    if (id !== vista) setCara(1);
    setVista(id);
    setVentana(null);
    if (!moviendo) setSeleccion(null);
  }

  function verPlano() {
    setVista(null);
    setVentana(null);
    if (!moviendo) setSeleccion(null);
  }

  // Lleva a una ranura (de la lista «Para reponer», de un chip o de la búsqueda).
  function irA(ranura, productoId = null) {
    const r = buscarRanuraTienda(datos, ranura.id);
    if (!r) { avisar("Esa ranura ya no existe. Actualizamos el plano.", "error"); recargar(); return; }
    setVista(r.mueble.id);
    setCara(r.cara);
    setVentana(null);
    setSeleccion({ ranuraId: r.id, productoId });
    if (tablet) setCajon(true);
  }

  function abrirVentana(ranuraId, productoId, e) {
    if (!vistaRapida) return;
    const el = e?.currentTarget;
    if (!el?.getBoundingClientRect) return;
    setVentana({ ranuraId, productoId, rect: el.getBoundingClientRect(), disparador: el });
  }

  function tocarRanura(ranura, e) {
    if (moviendo) { soltarEn(ranura); return; }
    setSeleccion({ ranuraId: ranura.id, productoId: null });
    if (tablet && !vistaRapida) setCajon(true);
    abrirVentana(ranura.id, null, e);
  }

  function tocarProducto(ranura, producto, e) {
    setSeleccion({ ranuraId: ranura.id, productoId: producto.id });
    if (tablet && !vistaRapida) setCajon(true);
    abrirVentana(ranura.id, producto.id, e);
  }

  function destinoDisponible(ranura, productoId) {
    if (!ranura) { avisar("La ranura destino ya no existe.", "error"); return false; }
    if (ranura.bloqueo_motivo) { avisar(`Ranura bloqueada: ${ranura.bloqueo_motivo}`, "error"); return false; }
    if (ranura.productos.some(p => p.id === productoId)) {
      avisar(`El producto ya se exhibe en ${ranura.codigo}.`, "error");
      return false;
    }
    return true;
  }

  function soltarEn(ranura) {
    if (!ocupado && destinoDisponible(ranura, moviendo.productoId)) setDestinoExhibicion(ranura);
  }

  async function confirmarDestino() {
    const m = moviendo;
    const ranura = buscarRanuraTienda(datos, destinoExhibicion.id);
    if (!destinoDisponible(ranura, m.productoId)) return;
    const origen = origenMovimiento(m.desde);
    const operacion = m.exhibir ? "tienda_exhibir" : "tienda_mover_exhibicion";
    const parametros = m.exhibir
      ? { p_producto_id: m.productoId, p_ranura_id: ranura.id }
      : { p_producto_id: m.productoId, p_desde: m.desde, p_hasta: ranura.id };
    const ok = await ejecutar(operacion, parametros, `${m.nombre} se exhibe en ${ranura.codigo}`);
    if (ok) {
      animarOperacion(ranura.id, { origen });
      setMoviendo(null);
      setSeleccion({ ranuraId: ranura.id, productoId: m.productoId });
    }
  }

  function empezarMover() {
    if (!productoSel || !ranuraSel) return;
    setVentana(null);
    setCajon(false);
    setMoviendo({ productoId: productoSel.id, desde: ranuraSel.id, nombre: productoSel.nombre, codigo: ranuraSel.codigo });
  }

  function empezarExhibir(producto) {
    setVentana(null);
    setCajon(false);
    setSeleccion(null);
    setMoviendo({ exhibir: true, productoId: producto.id, nombre: producto.nombre });
  }

  function quitar() {
    const p = productoSel;
    const r = ranuraSel;
    confirmar({
      titulo: `¿Quitar ${p.nombre} de ${r.codigo}?`,
      texto: "Deja de exhibirse aquí. El stock de la tienda no cambia y, si había un aviso de «se acaba», se cierra.",
      accion: "Quitar de aquí", tono: "rojo",
      onConfirmar: () => ejecutar("tienda_quitar_exhibicion", { p_producto_id: p.id, p_ranura_id: r.id },
        "Ya no se exhibe aquí · el stock de tienda no cambia", () => setSeleccion({ ranuraId: r.id, productoId: null })),
    });
  }

  const marcar = (p = productoSel, r = ranuraSel) => ejecutar("tienda_marcar_hueco", { p_producto_id: p.id, p_ranura_id: r.id },
    `Avisado: ${p.nombre} se está acabando en ${r.codigo}`);
  const repuesto = () => ejecutar("tienda_quitar_hueco", { p_producto_id: productoSel.id, p_ranura_id: ranuraSel.id }, "Aviso quitado: ya está repuesto");

  async function solicitarReposicion(producto, cantidadBase) {
    await ejecutar("crear_solicitud_traslado", {
      p_motivo: "REPOSICION",
      p_lineas: [{ producto_id: producto.id, cantidad_base: cantidadBase }],
      p_usuario: usuario?.nombre ?? null,
      p_sucursal_origen_id: datos.almacen_sucursal_id,
      p_sucursal_destino_id: datos.sucursal_id,
      p_nota: "Reposición pedida desde el gemelo de la tienda",
    }, null, async (id) => {
      setDialogo(null);
      const numero = await numeroTraslado(id);
      const mensaje = `Solicitud de traslado ${numero} enviada al almacén`;
      avisar(mensaje);
      actividad?.registrar(mensaje);
    });
  }

  async function numeroTraslado(id) {
    try {
      const { data } = await supabase.from("solicitud_traslado").select("numero").eq("id", id).maybeSingle();
      return data?.numero || `#${id}`;
    } catch {
      return `#${id}`;
    }
  }

  const contar = (producto, contado) => ejecutar("tienda_conteo_registrar",
    { p_producto_id: producto.id, p_contado_base: contado, p_saldo_esperado: producto.stock_tienda },
    (r) => (r?.resultado === "AJUSTE" ? `Conteo registrado · ajuste de ${conSigno(Number(r.contado) - Number(r.sistema))} en el Kardex` : "Conteo correcto · coincide con el sistema"),
    () => {
      setDialogo(null);
      if (ranuraSel) animarOperacion(ranuraSel.id, { conteo: true });
    });

  function guardarMueble(f) {
    const m = dialogo.mueble;
    if (m) {
      ejecutar("tienda_mueble_editar", { p_mueble_id: m.id, p_nombre: f.nombre, p_tipo: f.tipo, p_cara1_nota: f.cara1, p_cara2_nota: f.cara2 },
        "Mueble actualizado", () => setDialogo(null));
      return;
    }
    const historico = dialogo.historico;
    ejecutar("tienda_mueble_crear", {
      p_letra: f.letra || null, p_nombre: f.nombre || null, p_tipo: f.tipo, p_caras: Number(f.caras),
      p_niveles: Number(f.niveles), p_ranuras: Number(f.ranuras), p_plano: historico ? lugarLibre(muebles) : null,
    }, historico ? "Mueble añadido a la distribución histórica" : "Mueble creado · ubícalo desde Sin colocar", () => {
      setDialogo(null);
      if (historico) setPlanoPorcentual(true);
    });
  }

  function eliminarMueble(m) {
    confirmar({
      titulo: `¿Eliminar el mueble ${m.letra}?`,
      texto: "Solo se puede si no tiene productos exhibidos. No cambia ningún stock.",
      accion: "Eliminar mueble", tono: "rojo",
      onConfirmar: () => ejecutar("tienda_mueble_eliminar", { p_mueble_id: m.id }, "Mueble eliminado", () => setVista(null)),
    });
  }

  function elegirResultado({ producto, lugar }) {
    setDesplegado(false);
    if (lugar) { irA(lugar.ranura, producto.id); return; }
    if (permisos.operar) { empezarExhibir(producto); return; }
    avisar(`${producto.nombre} no se exhibe en ningún mueble · hay ${cantidad(producto.stock_tienda)} en tienda`);
  }

  function abrirRanuraBuscada(ranura) {
    setDesplegado(false);
    irA(ranura);
  }

  function teclaBusqueda(evento) {
    if (evento.key === "Escape" && desplegado) {
      evento.preventDefault();
      entradaBusqueda.current?.focus();
      setDesplegado(false);
    }
    if (evento.key !== "Enter" || evento.target !== entradaBusqueda.current || evento.nativeEvent.isComposing) return;
    if (!ranuraDirecta && !resultados?.length) return;
    evento.preventDefault();
    if (ranuraDirecta) abrirRanuraBuscada(ranuraDirecta);
    else {
      const { producto, lugares } = resultados[0];
      if (lugares.length > 1) {
        if (desplegado) primeraExhibicion.current?.focus();
        else setDesplegado(true);
      } else elegirResultado({ producto, lugar: lugares[0] });
    }
  }

  async function escanear(codigo) {
    setEscaneando(false);
    const textoLeido = String(codigo || "").trim();
    if (!textoLeido) return;
    if (textoLeido.startsWith(PREFIJO_QR_TIENDA)) {
      const id = Number(textoLeido.slice(PREFIJO_QR_TIENDA.length));
      const ranura = Number.isSafeInteger(id) && buscarRanuraTienda(datos, id);
      if (ranura) irA(ranura);
      else avisar("La etiqueta no corresponde a una ranura de esta tienda.", "error");
      return;
    }
    const rotulo = textoLeido.toUpperCase();
    if (CODIGO_RANURA.test(rotulo)) {
      const ranura = muebles.flatMap(ranurasMueble).find(r => r.codigo === rotulo);
      if (ranura) irA(ranura);
      else avisar("El código no corresponde a una ranura de esta tienda.", "error");
      return;
    }
    try {
      const leido = await leerCodigo(textoLeido);
      const lugar = leido.tipo === "producto" && indice.get(leido.id)?.lugares?.[0];
      if (lugar) irA(lugar.ranura, leido.id);
      else { setTexto(textoLeido); setDesplegado(true); }
    } catch (e) {
      avisar(e.message, "error");
    }
  }

  /* ── vista ──────────────────────────────────────────────────────────── */
  if (panelConteo) return <SeccionConteo selector={selector} entrada={panelConteo} fullscreen={fullscreen}
    onVolver={() => { setPanelConteo(null); recargar(); }} />;

  if (!datos) {
    return (
      <div className="gemelo flex flex-col gap-4">
        <div className="gemelo-panel flex flex-wrap items-center gap-3 p-3">{selector}</div>
        <div className="gemelo-panel flex items-center gap-3 p-6 text-sm text-slate-600">
          {errorCarga
            ? <><span role="alert">{errorCarga}</span><Boton onClick={recargar}>Reintentar</Boton></>
            : <><Loader size={18} className="animate-spin" /><span role="status">Cargando el gemelo de la tienda…</span></>}
        </div>
      </div>
    );
  }

  const ventanaRanura = ventana && !moviendo && !dialogo && !confirmacion && seleccion && ventana.ranuraId === seleccion.ranuraId
    && ventana.productoId === seleccion.productoId && ranuraSel ? ranuraSel : null;
  const cerrarVentana = () => setVentana(null);
  const cerrarSeleccion = () => { setVentana(null); setSeleccion(null); setCajon(false); };
  const cerrarDetalle = () => { enfocarRanura(seleccion?.ranuraId); cerrarSeleccion(); };
  const imprimirRanura = () => {
    cerrarVentana();
    setEtiquetas({ muebleId: ranuraSel.mueble.id, ranuraId: ranuraSel.id });
  };
  const rotuloCajon = productoSel ? "Ver producto" : ranuraSel ? "Ver ranura" : "Para reponer";

  const detalle = productoSel ? (
    <PanelProducto key={`${ranuraSel.id}:${productoSel.id}`} producto={productoSel} ranura={ranuraSel} lugares={lugaresSel}
      permisos={permisos} ocupado={ocupado} desdeLista={seleccion.desdeLista} onVolverRanura={() => {
        cerrarVentana();
        setSeleccion({ ranuraId: ranuraSel.id, productoId: null, enfocarProducto: productoSel.id });
      }} onCerrar={cerrarDetalle} onIr={irA}
      onMarcar={() => marcar()} onRepuesto={repuesto} onMover={empezarMover} onQuitar={quitar}
      onReponer={() => abrirDialogo({ tipo: "reponer", producto: productoSel })}
      onContar={() => {
        cerrarVentana();
        setPanelConteo({
          productoId: productoSel.id,
          lugar: { muebleId: ranuraSel.mueble.id, codigo: ranuraSel.codigo },
        });
      }}
      onContarTotal={() => abrirDialogo({ tipo: "conteo", producto: productoSel })} onEtiqueta={imprimirRanura} />
  ) : ranuraSel ? (
    <PanelRanuraTienda ranura={ranuraSel} permisos={permisos} ocupado={ocupado} onCerrar={cerrarDetalle}
      enfocarProducto={seleccion.enfocarProducto}
      onProducto={(p) => {
        cerrarVentana();
        setSeleccion({ ranuraId: ranuraSel.id, productoId: p.id, desdeLista: true });
      }}
      onExhibir={() => abrirDialogo({ tipo: "exhibir", ranura: ranuraSel })}
      onEtiqueta={imprimirRanura}
      onBloquear={(motivo) => ejecutar("tienda_ranura_bloquear", { p_ranura_id: ranuraSel.id, p_motivo: motivo }, `Ranura bloqueada · ${motivo}`)}
      onDesbloquear={() => ejecutar("tienda_ranura_desbloquear", { p_ranura_id: ranuraSel.id }, "Ranura desbloqueada")} />
  ) : (
    <>
      <Ocupacion muebles={mueble ? [mueble] : muebles} tienda titulo={mueble && `Resumen del mueble ${mueble.letra}`}
        onAbrirRanura={({ ubicacionId, productoId }) => irA({ id: ubicacionId }, productoId)} />
      <div className="gd-datos-tienda" aria-label="Resumen de la tienda">
        <span><b className="gemelo-numero text-lg text-slate-800">{exhibidos}</b> <span className="text-slate-500">exhibidos</span></span>
        <span><b className="gemelo-numero text-lg text-orange-700">{datos.para_reponer.length}</b> <span className="text-slate-500">para reponer</span></span>
        <span><b className="gemelo-numero text-lg text-amber-700">{datos.sin_ubicacion.length}</b> <span className="text-slate-500">sin ubicación</span></span>
        <span className="ml-auto text-xs text-slate-500">{plural(muebles.length, "mueble", "muebles")}</span>
      </div>

      {!mueble && permisos.operar && <ParaContarHoyTienda version={version} ocupado={ocupado || Boolean(moviendo)}
        onAbrir={setPanelConteo}/>}
    <PanelGeneral datos={datos} permisos={permisos} colocando={moviendo?.exhibir ? { id: moviendo.productoId } : null} ocupado={ocupado}
      onIr={irA} onColocar={empezarExhibir} />
    </>
  );

  const muebleEtiquetas = etiquetas && muebles.find((m) => m.id === etiquetas.muebleId);

  return (
    <div className={`gemelo gd ${tablet ? "is-tablet pb-20" : ""}`}>
      <Cabecera pantalla={pantalla} selector={selector} usuario={usuario} tienda
        nota="Mapa de exhibición · el stock de tienda es uno solo"
        busqueda={<div className="relative flex flex-[2] basis-72 gap-2" onKeyDown={teclaBusqueda}>
          <div className="relative min-w-0 flex-1">
            <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-slate-500" />
            <input ref={entradaBusqueda} type="search" value={texto} aria-label="¿Dónde está…?" aria-keyshortcuts="/"
              placeholder="Buscar producto, SKU o ranura"
              onChange={(e) => { setTexto(e.target.value); setDesplegado(true); }}
              onFocus={() => setDesplegado(true)}
              className="h-11 w-full rounded-xl border border-slate-300 pl-10 pr-3 text-sm" />
            <kbd className="gd-atajo" aria-hidden="true">/</kbd>
          </div>
          <Boton tono="primario" aria-label="Escanear código en tienda" className="gd-escanear" onClick={() => setEscaneando(true)}><ScanLine size={17}/>Escanear</Boton>
          {desplegado && (resultados || ranuraDirecta) && (
            <ul className="gemelo-aparecer absolute left-0 right-0 top-12 z-30 flex max-h-80 flex-col gap-0.5 overflow-auto rounded-xl border border-slate-200 !bg-white p-1.5 shadow-xl">
              {ranuraDirecta && <li><Boton onClick={() => abrirRanuraBuscada(ranuraDirecta)}>Abrir ranura {ranuraDirecta.codigo}</Boton></li>}
              {!ranuraDirecta && resultados?.length === 0 && <li className="p-2 text-[13px] text-slate-500">Ningún producto de la tienda coincide.</li>}
              {resultados?.map(({ producto, lugares }, i) => {
                const saldo = `Total en tienda: ${conUnidad(producto.stock_tienda, producto.unidad_base)}`;
                const lugar = lugares[0];
                return <li key={producto.id}>
                  {lugares.length > 1 ? <div className="rounded-lg bg-slate-50 p-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <b className="text-[13px]">{producto.nombre}</b>
                      <span className="text-xs text-slate-600">{saldo}</span>
                    </div>
                    <ul className="mt-1 flex flex-wrap gap-1" aria-label={`Exhibiciones de ${producto.nombre}`}>
                      {lugares.map((l, n) => <li key={l.ranura.id}>
                        <button ref={i === 0 && n === 0 ? primeraExhibicion : undefined} type="button"
                          onClick={() => elegirResultado({ producto, lugar: l })}
                          className="gemelo-numero min-h-11 rounded-lg border border-slate-200 bg-white px-3 text-xs hover:bg-blue-50">
                          <span className="sr-only">{producto.nombre} · ranura </span>{l.ranura.codigo}
                        </button>
                      </li>)}
                    </ul>
                  </div> : <button type="button" onClick={() => elegirResultado({ producto, lugar })}
                    className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-slate-100">
                    <span className={`gemelo-numero rounded-lg px-2 py-1 text-xs ${lugar ? "bg-slate-100" : "bg-amber-50 text-amber-800"}`}>{lugar?.ranura.codigo ?? "SIN LUGAR"}</span>
                    <span className="flex-1 text-[13px]">{producto.nombre}</span>
                    <span className="text-xs text-slate-600">{saldo}</span>
                  </button>}
                </li>;
              })}
            </ul>
          )}
        </div>}
        acciones={<>
          <Boton onClick={() => {
            cerrarSeleccion(); cerrarVentana();
            if (tablet) setCajon(true);
            requestAnimationFrame(() => document.querySelector('section[aria-label="Sin ubicación en tienda"]')?.scrollIntoView({ block: "nearest" }));
          }}><PackageSearch size={16}/>Sin ubicación <b>{datos.sin_ubicacion.length}</b></Boton>
          <Boton onClick={() => setPanelConteo({})}><ClipboardCheck size={16}/>Conteo</Boton>
        </>}
        opciones={<>
          <Boton aria-pressed={vistaRapida} onClick={() => { setVistaRapida(!vistaRapida); setVentana(null); }}>Ventana rápida</Boton>
          {onCelular && <Boton onClick={onCelular}>Modo celular</Boton>}
        {puedeRevisarReportes && <button type="button" className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 text-[13px] font-semibold text-slate-700 hover:bg-white" onClick={() => setPanelEnTienda(true)}>En tienda · Por validar</button>}
        {puedeRevisarReportes && <button type="button" className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 text-[13px] font-semibold text-slate-700 hover:bg-white" onClick={() => setPanelAsignaciones(true)}>Sectores y reponedores</button>}
          {permisos.estructura && <Boton disabled={ocupado} onClick={() => {
            prepararEdicionPlano();
            setZonaEnEdicion(datos.zona_id);
          }}>Modo edición</Boton>}
          {permisos.estructura && <Boton tono={editando ? "activo" : "neutro"} aria-pressed={editando} onClick={() => setEditando((v) => !v)}>Administrar estructura</Boton>}
          {permisos.estructura && <Boton disabled={ocupado} onClick={() => abrirDialogo({ tipo: "mueble", mueble: null })}>+ Mueble</Boton>}
        </>}
      />

      {escaneando && <EscanerCodigo entradaManual onDetect={escanear} onClose={() => setEscaneando(false)} />}
      {planoPorcentual && permisos.estructura && <CatalogDialog label="Distribución porcentual de Tienda" onClose={() => setPlanoPorcentual(false)}>
        <div className="p-4"><Boton onClick={() => setPlanoPorcentual(false)}>Cerrar distribución histórica</Boton></div>
        <PlanoTienda muebles={muebles} filtro={filtro} editando ocupado={ocupado}
          onAbrir={abrirMueble} onNuevo={() => { setPlanoPorcentual(false); abrirDialogo({ tipo: "mueble", mueble: null, historico: true }); }}
          onPlano={(id, plano) => ejecutar("tienda_mueble_plano", { p_mueble_id: id, p_plano: plano }, "Distribución porcentual guardada")} />
      </CatalogDialog>}
      {panelEnTienda && <div role="dialog" aria-modal="true" aria-label="Reportes En tienda" className="fixed inset-0 z-[80] overflow-y-auto bg-white">
        <EnTienda usuario={usuario} onVolver={() => setPanelEnTienda(false)} />
      </div>}
      {panelAsignaciones && <AsignacionesTienda onCerrar={() => setPanelAsignaciones(false)} />}

      {capa === "antiguedad" && (
        <div className="gemelo-panel gemelo-aparecer flex flex-wrap items-center gap-x-4 gap-y-1 px-3.5 py-2 text-xs text-slate-600">
          <span className="font-semibold">Último conteo en tienda:</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3 rounded-sm bg-green-600" />hasta 7 días</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3 rounded-sm bg-amber-500" />8 a 30 días</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3 rounded-sm bg-red-600" />más de 30 días o nunca</span>
        </div>
      )}

      {errorCarga && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{errorCarga}</div>}

      <div className="gd-cuerpo">
        <div className="gd-centro">
          {moviendo && (
            <div role="status" className="gemelo-aparecer mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-blue-700 px-3.5 py-2.5 text-white">
              <Move size={19} aria-hidden="true" />
              <span className="flex-1 text-sm">
                {moviendo.exhibir
                  ? <>Exhibiendo <b>{moviendo.nombre}</b> — abre un mueble y toca la ranura donde va.</>
                  : <>Moviendo <b>{moviendo.nombre}</b> desde {moviendo.codigo} — toca la ranura destino (puedes cambiar de mueble).</>}
              </span>
              <Boton disabled={ocupado} onClick={() => setMoviendo(null)}>Cancelar</Boton>
            </div>
          )}
          <Visor key={datos.zona_id} tienda zona={datos.zona_id} nombre="Tienda" muebles={muebles} recargarMuebles={recargar}
            fullscreen={fullscreen}
            puedeEditar={permisos.estructura} abrirMueble={abrirMueble}
            iniciarEdicion={zonaEnEdicion === datos.zona_id}
            alAbrirEdicion={prepararEdicionPlano} alCerrarEdicion={() => setZonaEnEdicion(null)}
            mueble={mueble} volver={verPlano} filtro={filtro}
            editarEstructura={permisos.estructura && (id => {
              if (id) abrirMueble(id);
              else verPlano();
              setEditando(true);
            })}
            agregar={permisos.estructura && <Boton disabled={ocupado} onClick={() => abrirDialogo({ tipo: "mueble", mueble: null })}>+ Mueble</Boton>}
            estructura={editando && permisos.estructura && <div className="gd-estructura">
              <span>Editar estructura</span>
              <Boton onClick={() => setPlanoPorcentual(true)}>Distribución histórica (%)</Boton>
              <Boton disabled={ocupado} onClick={() => abrirDialogo({ tipo: "mueble", mueble: null })}>+ Mueble</Boton>
              <Boton onClick={() => setEditando(false)}>Terminar edición</Boton>
            </div>}
            capas={<>
          <Boton tono={capa === "huecos" ? "activo" : "neutro"} aria-pressed={capa === "huecos"}
            onClick={() => setCapa((v) => (v === "huecos" ? null : "huecos"))}>
            <span className="h-2 w-2 rounded-full bg-orange-500" />Huecos ({huecos})
          </Boton>
          <Boton tono={capa === "antiguedad" ? "activo" : "neutro"} aria-pressed={capa === "antiguedad"}
            onClick={() => setCapa((v) => (v === "antiguedad" ? null : "antiguedad"))}>Antigüedad del conteo</Boton>
          {mueble && <Boton tono={compacto ? "activo" : "neutro"} aria-pressed={compacto}
            onClick={() => setCompacto(v => !v)}>Vista compacta</Boton>}
            </>}>
            {mueble ? (
            <MuebleTienda key={mueble.id} mueble={mueble} cara={cara} origenZoom={origenZoom} editando={editando && permisos.estructura}
              ocupado={ocupado} compacto={compacto} seleccion={seleccion} moviendo={moviendo} filtro={filtro}
              onCara={(n) => { setCara(n); setVentana(null); }} onRanura={tocarRanura} onProducto={tocarProducto}
              onEstructura={(nombre, args) => ejecutar(nombre, args, `Estructura actualizada · Mueble ${mueble.letra}`)} onEliminar={eliminarMueble}
              onEtiquetas={(m) => setEtiquetas({ muebleId: m.id, ranuraId: null })}
              onEditar={(m) => abrirDialogo({ tipo: "mueble", mueble: m })} />
            ) : null}
          </Visor>
        </div>
        {!tablet && <aside className="gd-detalle" aria-label="Detalle">{detalle}</aside>}
      </div>

      {tablet && cajon && (
        <aside className="gemelo-cajon" aria-label="Detalle">
          <div className="sticky top-0 z-10 -mx-4 -mt-4 mb-4 flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2">
            <Rotulo>Panel</Rotulo>
            <Boton onClick={() => { enfocarRanura(seleccion?.ranuraId); setCajon(false); }}><X size={15} aria-hidden="true" />Cerrar panel</Boton>
          </div>
          {detalle}
        </aside>
      )}
      {tablet && !cajon && (
        <Boton tono="primario" className="gemelo-flotante" onClick={() => setCajon(true)}>
          <PanelRightOpen size={18} aria-hidden="true" />{rotuloCajon}
        </Boton>
      )}

      {ventanaRanura && productoSel && (
        <VentanaProductoTienda producto={productoSel} ranura={ranuraSel} lugares={lugaresSel} permisos={permisos} ocupado={ocupado}
          rect={ventana.rect} disparador={ventana.disparador} onCerrar={cerrarVentana} onMover={empezarMover}
          onMarcar={() => { cerrarVentana(); marcar(); }}
          onDetalle={() => { cerrarVentana(); if (tablet) setCajon(true); }} />
      )}
      {ventanaRanura && !productoSel && seleccion.productoId == null && (
        <VentanaRanuraTienda ranura={ranuraSel} permisos={permisos} rect={ventana.rect} disparador={ventana.disparador} onCerrar={cerrarVentana}
          onEtiqueta={imprimirRanura}
          onProducto={(p) => { cerrarVentana(); setSeleccion({ ranuraId: ranuraSel.id, productoId: p.id }); if (tablet) setCajon(true); }}
          onExhibir={() => { cerrarVentana(); abrirDialogo({ tipo: "exhibir", ranura: ranuraSel }); }} />
      )}

      {dialogo?.tipo === "reponer" && (
        <DialogoReponer producto={indice.get(dialogo.producto.id)?.producto ?? dialogo.producto} ocupado={ocupado}
          onCerrar={() => setDialogo(null)} onSolicitar={(n) => solicitarReposicion(dialogo.producto, n)} />
      )}
      {dialogo?.tipo === "conteo" && (
        <DialogoConteo producto={indice.get(dialogo.producto.id)?.producto ?? dialogo.producto} ocupado={ocupado}
          onCerrar={() => setDialogo(null)} onContar={(n) => contar(indice.get(dialogo.producto.id)?.producto ?? dialogo.producto, n)} />
      )}
      {dialogo?.tipo === "exhibir" && (
        <DialogoExhibir ranura={buscarRanuraTienda(datos, dialogo.ranura.id) ?? dialogo.ranura} datos={datos} indice={indice} ocupado={ocupado}
          onCerrar={() => setDialogo(null)}
          onExhibir={(p) => ejecutar("tienda_exhibir", { p_producto_id: p.id, p_ranura_id: dialogo.ranura.id },
            `${p.nombre} se exhibe en ${dialogo.ranura.codigo}`, () => {
              animarOperacion(dialogo.ranura.id);
              setDialogo(null);
              setSeleccion({ ranuraId: dialogo.ranura.id, productoId: p.id });
            })} />
      )}
      {dialogo?.tipo === "mueble" && (
        <DialogoMueble mueble={dialogo.mueble} ocupado={ocupado} onCerrar={() => setDialogo(null)} onGuardar={guardarMueble} />
      )}
      {muebleEtiquetas && (
        <EtiquetasRanura mueble={muebleEtiquetas} ubicacionId={etiquetas.ranuraId} lugar="TIENDA" qr={qrTienda}
          pie="ROARI · Gemelo digital de la tienda" onCerrar={() => setEtiquetas(null)}
          ranuras={ranurasMueble(muebleEtiquetas).map((r) => ({
            ubicacion_id: r.id, codigo: r.codigo, cara: r.cara, nivel: r.nivel, ranura: r.ranura,
            detalle: `${muebleEtiquetas.caras > 1 ? `Cara ${r.cara} · ` : ""}Nivel ${r.nivel} · Ranura ${r.ranura}`,
          }))} />
      )}
      {moviendo && destinoExhibicion && <Confirmar titulo="Confirmar destino" accion={moviendo.exhibir ? "Exhibir aquí" : "Mover exhibición"}
        cancelar="Elegir otra ranura"
        texto={`${moviendo.nombre} · ${moviendo.codigo || "Sin ubicación"} → Tienda · ${destinoExhibicion.codigo}. Cambia solo la exhibición.`}
        onCerrar={() => setDestinoExhibicion(null)} onConfirmar={confirmarDestino} />}
      {confirmacion && <Confirmar {...confirmacion} onCerrar={() => setConfirmacion(null)} />}
      <Aviso aviso={aviso} onCerrar={cerrarAviso} />
    </div>
  );
}
