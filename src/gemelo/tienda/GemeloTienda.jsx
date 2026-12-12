import SeccionConteo from "./SeccionConteo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, LayoutGrid, Loader, Maximize2, Minimize2, Move, PanelRightOpen, Search, Store, X } from "lucide-react";
import PlanoTienda from "./PlanoTienda";
import MuebleTienda from "./MuebleTienda";
import { PanelGeneral, PanelProducto, PanelRanuraTienda } from "./PanelesTienda";
import { DialogoConteo, DialogoExhibir, DialogoMueble, DialogoReponer } from "./DialogosTienda";
import { VentanaProductoTienda, VentanaRanuraTienda } from "./VentanasTienda";
import EtiquetasRanura from "../EtiquetasRanura";
import { Aviso, Boton, Confirmar, Rotulo } from "../ui";
import { usePantallaCompleta } from "../usePantallaCompleta";
import AccionesPlano from "../isometrico/AccionesPlano";
import { supabase } from "../../supabaseClient";
import { useUsuarioActual } from "../../lib/useAuth";
import { cantidad, conSigno, plural } from "../../lib/gemelo";
import EnTienda from "../../EnTienda";
import AsignacionesTienda from "./AsignacionesTienda";
import {
  buscarEnTienda, buscarRanuraTienda, indiceProductos, lugarLibre, nombreTipoMueble, permisosTienda, qrTienda,
  ranurasMueble, resumenMuebleTienda, rpcTienda,
} from "../../lib/tienda";

// Sin intervalos: se lee al abrir, después de cada acción y al volver a la ventana.
export default function GemeloTienda({ tablet, selector }) {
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
  const [ventana, setVentana] = useState(null); // { ranuraId, productoId|null, rect, disparador }
  const [moviendo, setMoviendo] = useState(null); // { productoId, desde, nombre, codigo } o { exhibir: true, … }
  const [dialogo, setDialogo] = useState(null); // { tipo, … }
  const [confirmacion, setConfirmacion] = useState(null);
  const [etiquetas, setEtiquetas] = useState(null); // { muebleId, ranuraId|null }
  const [editando, setEditando] = useState(false);
  const [capa, setCapa] = useState(null); // "huecos" | "antiguedad"
  const [texto, setTexto] = useState("");
  const [desplegado, setDesplegado] = useState(false);
  const [cajon, setCajon] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [panelEnTienda, setPanelEnTienda] = useState(false);
  const [panelAsignaciones, setPanelAsignaciones] = useState(false);
  const [panelConteo, setPanelConteo] = useState(false);
  const enCurso = useRef(false);

  const pantalla = usePantallaCompleta(etiquetas !== null);
  const rotuloPantalla = pantalla.activa ? "Mostrar de nuevo el menú lateral de Almacén" : "Ocultar el menú lateral de Almacén";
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
      if (mensaje) avisar(typeof mensaje === "function" ? mensaje(r) : mensaje);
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
    const el = e?.currentTarget;
    if (!el?.getBoundingClientRect) return;
    setVentana({ ranuraId, productoId, rect: el.getBoundingClientRect(), disparador: el });
  }

  function tocarRanura(ranura, e) {
    if (moviendo) { soltarEn(ranura); return; }
    setSeleccion({ ranuraId: ranura.id, productoId: null });
    abrirVentana(ranura.id, null, e);
  }

  function tocarProducto(ranura, producto, e) {
    setSeleccion({ ranuraId: ranura.id, productoId: producto.id });
    abrirVentana(ranura.id, producto.id, e);
  }

  async function soltarEn(ranura) {
    const m = moviendo;
    if (ranura.bloqueo_motivo) { avisar(`Ranura bloqueada: ${ranura.bloqueo_motivo}`, "error"); return; }
    if (m.exhibir) {
      const ok = await ejecutar("tienda_exhibir", { p_producto_id: m.productoId, p_ranura_id: ranura.id }, `${m.nombre} se exhibe en ${ranura.codigo}`);
      if (ok) { setMoviendo(null); setSeleccion({ ranuraId: ranura.id, productoId: m.productoId }); }
      return;
    }
    if (ranura.id === m.desde) { setMoviendo(null); return; }
    const ok = await ejecutar("tienda_mover_exhibicion", { p_producto_id: m.productoId, p_desde: m.desde, p_hasta: ranura.id },
      `${m.nombre} ahora se exhibe en ${ranura.codigo} · el stock de tienda no cambia`);
    if (ok) { setMoviendo(null); setSeleccion({ ranuraId: ranura.id, productoId: m.productoId }); }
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
      avisar(`Solicitud de traslado ${numero} enviada al almacén`);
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
    () => setDialogo(null));

  function guardarMueble(f) {
    const m = dialogo.mueble;
    if (m) {
      ejecutar("tienda_mueble_editar", { p_mueble_id: m.id, p_nombre: f.nombre, p_tipo: f.tipo, p_cara1_nota: f.cara1, p_cara2_nota: f.cara2 },
        "Mueble actualizado", () => setDialogo(null));
      return;
    }
    const plano = lugarLibre(muebles);
    ejecutar("tienda_mueble_crear", {
      p_letra: f.letra || null, p_nombre: f.nombre || null, p_tipo: f.tipo, p_caras: Number(f.caras),
      p_niveles: Number(f.niveles), p_ranuras: Number(f.ranuras), p_plano: plano,
    }, "Mueble creado · arrástralo a su lugar en el plano", () => setDialogo(null));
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

  /* ── vista ──────────────────────────────────────────────────────────── */
  if (panelConteo) return <SeccionConteo selector={selector} onVolver={() => setPanelConteo(false)} />;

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
  const cerrarSeleccion = () => { setSeleccion(null); setCajon(false); };
  const rotuloCajon = productoSel ? "Ver producto" : ranuraSel ? "Ver ranura" : "Para reponer";

  const detalle = productoSel ? (
    <PanelProducto key={`${ranuraSel.id}:${productoSel.id}`} producto={productoSel} ranura={ranuraSel} lugares={lugaresSel}
      permisos={permisos} ocupado={ocupado} onCerrar={cerrarSeleccion} onIr={irA}
      onMarcar={() => marcar()} onRepuesto={repuesto} onMover={empezarMover} onQuitar={quitar}
      onReponer={() => abrirDialogo({ tipo: "reponer", producto: productoSel })}
      onContar={() => abrirDialogo({ tipo: "conteo", producto: productoSel })} />
  ) : ranuraSel ? (
    <PanelRanuraTienda ranura={ranuraSel} permisos={permisos} ocupado={ocupado} onCerrar={cerrarSeleccion}
      onProducto={(r, p) => setSeleccion({ ranuraId: r.id, productoId: p.id })}
      onExhibir={() => abrirDialogo({ tipo: "exhibir", ranura: ranuraSel })}
      onEtiqueta={() => setEtiquetas({ muebleId: ranuraSel.mueble.id, ranuraId: ranuraSel.id })}
      onBloquear={(motivo) => ejecutar("tienda_ranura_bloquear", { p_ranura_id: ranuraSel.id, p_motivo: motivo }, `Ranura bloqueada · ${motivo}`)}
      onDesbloquear={() => ejecutar("tienda_ranura_desbloquear", { p_ranura_id: ranuraSel.id }, "Ranura desbloqueada")} />
  ) : (
    <PanelGeneral datos={datos} permisos={permisos} colocando={moviendo?.exhibir ? { id: moviendo.productoId } : null} ocupado={ocupado}
      onIr={irA} onColocar={empezarExhibir} />
  );

  const muebleEtiquetas = etiquetas && muebles.find((m) => m.id === etiquetas.muebleId);

  return (
    <div className={`gemelo flex flex-col gap-4 ${tablet ? "is-tablet pb-20" : ""}`}>
      <header className="gemelo-panel relative z-20 flex flex-wrap items-center gap-3 p-3">
        {pantalla.activa && (
          <button type="button" onClick={pantalla.volver}
            className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-blue-700 hover:bg-blue-50">
            <ArrowLeft size={16} aria-hidden="true" />Almacén
          </button>
        )}
        {selector}
        <Boton onClick={() => setPanelConteo(true)}>Conteo</Boton>
        {puedeRevisarReportes && <button type="button" className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 text-[13px] font-semibold text-slate-700 hover:bg-white" onClick={() => setPanelEnTienda(true)}>En tienda · Por validar</button>}
        {puedeRevisarReportes && <button type="button" className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 text-[13px] font-semibold text-slate-700 hover:bg-white" onClick={() => setPanelAsignaciones(true)}>Sectores y reponedores</button>}
        <div className="flex flex-1 basis-60 items-center gap-3">
          <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-slate-800 text-white ${pantalla.activa ? "max-sm:hidden" : ""}`}><Store size={21} aria-hidden="true" /></span>
          <div>
            <div className="gemelo-numero whitespace-nowrap text-lg text-slate-800">Gemelo digital · Tienda</div>
            <div className="text-xs text-slate-500">Mapa de exhibición · el stock de tienda es uno solo</div>
          </div>
        </div>
        <div className="relative flex-[2] basis-72">
          <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-slate-500" />
          <input type="search" value={texto} aria-label="¿Dónde está…?" placeholder="¿Dónde está…? (ej. colores, resma)"
            onChange={(e) => { setTexto(e.target.value); setDesplegado(true); }}
            onFocus={() => setDesplegado(true)}
            onKeyDown={(e) => { if (e.key === "Escape") setDesplegado(false); }}
            className="h-11 w-full rounded-xl border border-slate-300 pl-10 pr-3 text-sm" />
          {desplegado && resultados && (
            <ul className="gemelo-aparecer absolute left-0 right-0 top-12 z-30 flex max-h-80 flex-col gap-0.5 overflow-auto rounded-xl border border-slate-200 !bg-white p-1.5 shadow-xl">
              {resultados.length === 0 && <li className="p-2 text-[13px] text-slate-500">Ningún producto de la tienda coincide.</li>}
              {resultados.map((r) => (
                <li key={r.producto.id}>
                  <button type="button" onClick={() => elegirResultado(r)} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-slate-100">
                    <span className={`gemelo-numero rounded-lg px-2 py-1 text-xs ${r.lugar ? "bg-slate-100" : "bg-amber-50 text-amber-800"}`}>{r.lugar ? r.lugar.ranura.codigo : "SIN LUGAR"}</span>
                    <span className="flex-1 text-[13px]">{r.producto.nombre}</span>
                    <span className="text-xs text-slate-500">{cantidad(r.producto.stock_tienda)} u</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Boton tono={capa === "huecos" ? "activo" : "neutro"} aria-pressed={capa === "huecos"}
            onClick={() => setCapa((v) => (v === "huecos" ? null : "huecos"))}>
            <span className="h-2 w-2 rounded-full bg-orange-500" />Huecos ({huecos})
          </Boton>
          <Boton tono={capa === "antiguedad" ? "activo" : "neutro"} aria-pressed={capa === "antiguedad"}
            onClick={() => setCapa((v) => (v === "antiguedad" ? null : "antiguedad"))}>Antigüedad del conteo</Boton>
          {permisos.estructura && <Boton tono={editando ? "activo" : "neutro"} aria-pressed={editando} onClick={() => setEditando((v) => !v)}>Modo edición</Boton>}
          <AccionesPlano zona={datos?.zona_id} nombre="Tienda" muebles={muebles} tienda
            puedeEditar={permisos.estructura} abrirMueble={abrirMueble} />
          {pantalla.disponible && (
            <Boton title={rotuloPantalla} aria-label={rotuloPantalla} onClick={pantalla.alternar}>
              {pantalla.activa ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
              <span className="max-sm:hidden">{pantalla.textoMenu}</span>
            </Boton>
          )}
        </div>
      </header>

      {panelEnTienda && <div role="dialog" aria-modal="true" aria-label="Reportes En tienda" className="fixed inset-0 z-[80] overflow-y-auto bg-white">
        <EnTienda usuario={usuario} onVolver={() => setPanelEnTienda(false)} />
      </div>}
      {panelAsignaciones && <AsignacionesTienda onCerrar={() => setPanelAsignaciones(false)} />}

      <div className="gemelo-panel flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 text-[13px]" aria-label="Resumen de la tienda">
        <span><b className="gemelo-numero text-lg text-slate-800">{exhibidos}</b> <span className="text-slate-500">exhibidos</span></span>
        <span><b className="gemelo-numero text-lg text-orange-700">{datos.para_reponer.length}</b> <span className="text-slate-500">para reponer</span></span>
        <span><b className="gemelo-numero text-lg text-amber-700">{datos.sin_ubicacion.length}</b> <span className="text-slate-500">sin ubicación</span></span>
        <span className="ml-auto text-xs text-slate-500">{plural(muebles.length, "mueble", "muebles")}</span>
      </div>

      {capa === "antiguedad" && (
        <div className="gemelo-panel gemelo-aparecer flex flex-wrap items-center gap-x-4 gap-y-1 px-3.5 py-2 text-xs text-slate-600">
          <span className="font-semibold">Último conteo en tienda:</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3 rounded-sm bg-green-600" />hasta 7 días</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3 rounded-sm bg-amber-500" />8 a 30 días</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3 rounded-sm bg-red-600" />más de 30 días o nunca</span>
        </div>
      )}

      {errorCarga && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{errorCarga}</div>}

      <div className={tablet ? "flex flex-col gap-4" : "flex flex-wrap items-start gap-4"}>
        <aside className={`gemelo-panel min-w-0 p-3 ${tablet ? "gemelo-tira" : "flex-1 basis-52 xl:max-w-64"}`} aria-label="Muebles">
          <button type="button" onClick={verPlano} aria-current={!mueble ? "page" : undefined}
            className={`flex items-center gap-3 rounded-xl border p-2 text-left ${tablet ? "flex-none" : "mb-2 w-full"} ${!mueble ? "border-blue-200 bg-white" : "border-transparent hover:bg-white"}`}>
            <span className={`flex h-11 w-11 flex-none items-center justify-center rounded-xl ${!mueble ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-600"}`}><LayoutGrid size={20} aria-hidden="true" /></span>
            <span className="flex flex-col"><span className="text-[13px] font-semibold">Plano de la tienda</span><span className="text-[11px] text-slate-500">Todos los muebles</span></span>
          </button>
          {!tablet && <Rotulo className="mx-1 mb-2">Muebles</Rotulo>}
          <div className={tablet ? "flex flex-none gap-1.5" : "flex max-h-72 flex-col gap-1.5 overflow-auto xl:max-h-none"}>
            {muebles.length === 0 && !tablet && <p className="px-1 text-[13px] text-slate-500">Todavía no hay muebles.</p>}
            {muebles.map((m) => {
              const r = resumenMuebleTienda(m);
              const activo = m.id === mueble?.id;
              return (
                <button key={m.id} type="button" onClick={() => abrirMueble(m.id)} aria-current={activo ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-xl border p-2 text-left ${tablet ? "w-52 flex-none" : "w-full"} ${activo ? "border-blue-200 bg-white" : "border-transparent hover:bg-white"}`}>
                  <span className={`gemelo-numero flex h-11 w-11 flex-none items-center justify-center rounded-xl text-[22px] ${activo ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-700"}`}>{m.letra}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[13px] font-semibold">{m.nombre || `Mueble ${m.letra}`}</span>
                    <span className="text-[11px] text-slate-500">{nombreTipoMueble(m.tipo)}{m.caras > 1 ? " · 2 caras" : ""} · {plural(r.productos, "producto", "productos")}</span>
                  </span>
                  {r.huecos > 0 && <span className="gemelo-insignia" aria-label={plural(r.huecos, "hueco", "huecos")}>{r.huecos}</span>}
                </button>
              );
            })}
          </div>
          {permisos.estructura && editando && (
            <Boton className={tablet ? "flex-none self-center" : "mt-3 w-full"} disabled={ocupado} onClick={() => abrirDialogo({ tipo: "mueble", mueble: null })}>
              + Mueble
            </Boton>
          )}
        </aside>

        <div className={tablet ? "min-w-0" : "min-w-0 flex-[999] basis-[480px]"}>
          {moviendo && (
            <div role="status" className="gemelo-aparecer mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-blue-700 px-3.5 py-2.5 text-white">
              <Move size={19} aria-hidden="true" />
              <span className="flex-1 text-sm">
                {moviendo.exhibir
                  ? <>Exhibiendo <b>{moviendo.nombre}</b> — abre un mueble y toca la ranura donde va.</>
                  : <>Moviendo <b>{moviendo.nombre}</b> desde {moviendo.codigo} — toca la ranura destino (puedes cambiar de mueble).</>}
              </span>
              <Boton onClick={() => setMoviendo(null)}>Cancelar</Boton>
            </div>
          )}
          {mueble ? (
            <MuebleTienda key={mueble.id} mueble={mueble} cara={cara} origenZoom={origenZoom} editando={editando && permisos.estructura}
              ocupado={ocupado} seleccion={seleccion} moviendo={moviendo} filtro={filtro}
              onCara={(n) => { setCara(n); setVentana(null); }} onVolver={verPlano} onRanura={tocarRanura} onProducto={tocarProducto}
              onEstructura={(nombre, args) => ejecutar(nombre, args)} onEliminar={eliminarMueble}
              onEtiquetas={(m) => setEtiquetas({ muebleId: m.id, ranuraId: null })}
              onEditar={(m) => abrirDialogo({ tipo: "mueble", mueble: m })}
              onPonerEnPlano={(m) => ejecutar("tienda_mueble_plano", { p_mueble_id: m.id, p_plano: lugarLibre(muebles) }, "Mueble puesto en el plano")} />
          ) : (
            <PlanoTienda muebles={muebles} filtro={filtro} editando={editando && permisos.estructura} ocupado={ocupado}
              onAbrir={abrirMueble} onNuevo={() => abrirDialogo({ tipo: "mueble", mueble: null })}
              onPlano={(id, plano) => ejecutar("tienda_mueble_plano", { p_mueble_id: id, p_plano: plano })} />
          )}
        </div>

        {!tablet && <aside className="gemelo-panel min-w-0 flex-1 basis-80 p-4 xl:max-w-96" aria-label="Detalle">{detalle}</aside>}
      </div>

      {tablet && cajon && (
        <aside className="gemelo-cajon" aria-label="Detalle">
          <div className="sticky top-0 z-10 -mx-4 -mt-4 mb-4 flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2">
            <Rotulo>Panel</Rotulo>
            <Boton onClick={() => setCajon(false)}><X size={15} aria-hidden="true" />Cerrar panel</Boton>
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
            `${p.nombre} se exhibe en ${dialogo.ranura.codigo}`, () => { setDialogo(null); setSeleccion({ ranuraId: dialogo.ranura.id, productoId: p.id }); })} />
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
      {confirmacion && <Confirmar {...confirmacion} onCerrar={() => setConfirmacion(null)} />}
      <Aviso aviso={aviso} onCerrar={cerrarAviso} />
    </div>
  );
}
