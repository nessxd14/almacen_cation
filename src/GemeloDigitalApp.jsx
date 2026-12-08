import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Box, LayoutGrid, Loader, Maximize2, Minimize2, Move, ScanLine, Search } from "lucide-react";
import EscanerCodigo from "./EscanerCodigo";
import BarraAlmacenes from "./gemelo/BarraAlmacenes";
import PlanoAlmacen from "./gemelo/PlanoAlmacen";
import MuebleVista from "./gemelo/MuebleVista";
import FichaProducto from "./gemelo/FichaProducto";
import DialogoColocar from "./gemelo/DialogoColocar";
import { PanelCaja, PanelRanura, ResumenMueble, ResumenZona } from "./gemelo/PanelDetalle";
import { Aviso, Boton, Confirmar, Rotulo } from "./gemelo/ui";
import { usePantallaCompleta } from "./gemelo/usePantallaCompleta";
import { useUsuarioActual } from "./lib/useAuth";
import {
  abreviaturaUnidad, buscarRanura, cantidad, completo, conUnidad, plural, resumenMueble, rpc,
} from "./lib/gemelo";
import "./gemelo.css";

// Sin intervalos: se lee al abrir, al elegir almacén, después de cada acción y al volver a la ventana.
export default function GemeloDigitalApp() {
  const usuario = useUsuarioActual();
  const esAdmin = usuario?.rol === "admin";
  const esGerente = usuario?.rol === "gerente";
  const puedeOperar = esAdmin || usuario?.rol === "almacenero";

  const [resumen, setResumen] = useState(null);
  const [zonaElegida, setZonaElegida] = useState(null);
  const [zona, setZona] = useState(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [version, setVersion] = useState(0);
  const [vista, setVista] = useState(null); // id del mueble abierto; null = plano
  const [origenZoom, setOrigenZoom] = useState("50% 40%");
  const [seleccion, setSeleccion] = useState(null); // { ubicacionId, productoId|null }
  const [moviendo, setMoviendo] = useState(null);
  const [colocando, setColocando] = useState(null); // producto elegido en Por ubicar, falta la ranura
  const [dialogoColocar, setDialogoColocar] = useState(null);
  const [ficha, setFicha] = useState(null);
  const [confirmacion, setConfirmacion] = useState(null);
  const [editando, setEditando] = useState(false);
  const [compacto, setCompacto] = useState(false);
  const [soloDesfases, setSoloDesfases] = useState(false);
  const [texto, setTexto] = useState("");
  const [busqueda, setBusqueda] = useState({ texto: "", filas: [] });
  const [desplegado, setDesplegado] = useState(false);
  const [escaneando, setEscaneando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);
  const enCurso = useRef(false);
  const panel = useRef(null);
  const pantalla = usePantallaCompleta(escaneando);
  const rotuloPantalla = pantalla.activa ? "Mostrar de nuevo el menú lateral de Almacén" : "Ocultar el menú lateral de Almacén";

  const avisar = useCallback((mensaje, tipo = "ok") => setAviso({ texto: mensaje, tipo }), []);
  const cerrarAviso = useCallback(() => setAviso(null), []);
  const recargar = useCallback(() => setVersion((v) => v + 1), []);

  const zonaId = resumen?.almacenes.some((a) => a.id === zonaElegida) ? zonaElegida : resumen?.almacenes[0]?.id ?? null;

  useEffect(() => {
    let vigente = true;
    rpc("gemelo_almacenes")
      .then((d) => { if (vigente) { setResumen(d); setErrorCarga(""); } })
      .catch((e) => { if (vigente) setErrorCarga(e.message); });
    return () => { vigente = false; };
  }, [version]);

  useEffect(() => {
    if (zonaId == null) return undefined;
    let vigente = true;
    rpc("gemelo_zona", { p_zona_id: zonaId })
      .then((d) => { if (vigente) { setZona(d); setErrorCarga(""); } })
      .catch((e) => { if (vigente) setErrorCarga(e.message); });
    return () => { vigente = false; };
  }, [zonaId, version]);

  useEffect(() => {
    window.addEventListener("focus", recargar);
    return () => window.removeEventListener("focus", recargar);
  }, [recargar]);

  useEffect(() => {
    const buscado = texto.trim();
    if (!buscado) return undefined;
    let vigente = true;
    const t = setTimeout(() => {
      rpc("gemelo_buscar", { p_texto: buscado })
        .then((filas) => { if (vigente) setBusqueda({ texto: buscado, filas: filas || [] }); })
        .catch((e) => { if (vigente) avisar(e.message, "error"); });
    }, 300);
    return () => { vigente = false; clearTimeout(t); };
  }, [texto, version, avisar]);

  // En el celular el detalle queda debajo del plano: llevarlo a la vista.
  useEffect(() => {
    if (seleccion && window.matchMedia?.("(max-width: 760px)").matches) panel.current?.scrollIntoView?.({ block: "nearest" });
  }, [seleccion]);

  const zonaLista = zona && zona.id === zonaId ? zona : null;
  const mueble = zonaLista?.muebles.find((m) => m.id === vista) || null;
  const hallado = seleccion ? buscarRanura(zonaLista, seleccion.ubicacionId) : null;
  const caja = hallado?.ranura.cajas.find((c) => c.producto_id === seleccion.productoId) || null;
  const resultados = busqueda.texto === texto.trim() && texto.trim() ? busqueda.filas : null;
  const filtro = useMemo(
    () => ({ texto, soloDesfases, ids: new Set(busqueda.texto === texto.trim() ? busqueda.filas.map((f) => f.producto_id) : []) }),
    [texto, soloDesfases, busqueda],
  );
  const desfases = (resumen?.almacenes || []).reduce((s, a) => s + a.pendientes, 0);
  const totalCajas = (resumen?.almacenes || []).reduce((s, a) => s + a.cajas, 0);

  /* ── navegación ─────────────────────────────────────────────────────── */
  function elegirZona(id) {
    setZonaElegida(id);
    setVista(null);
    setSeleccion(null);
  }

  function abrirMueble(id, tarjeta) {
    const contenedor = tarjeta?.closest("section")?.getBoundingClientRect();
    if (contenedor?.width) {
      const r = tarjeta.getBoundingClientRect();
      setOrigenZoom(`${((r.left + r.width / 2 - contenedor.left) / contenedor.width) * 100}% ${((r.top + r.height / 2 - contenedor.top) / contenedor.height) * 100}%`);
    }
    setVista(id);
    setSeleccion(null);
  }

  function irA({ zonaId: destino, muebleId, ubicacionId, productoId }) {
    setZonaElegida(destino);
    setVista(muebleId);
    setSeleccion({ ubicacionId, productoId });
    setDesplegado(false);
  }

  function elegirResultado(r) {
    setDesplegado(false);
    if (r.zona_id == null) { setFicha({ productoId: r.producto_id, ubicacionId: r.ubicacion_id }); return; }
    irA({ zonaId: r.zona_id, muebleId: r.mueble_id, ubicacionId: r.ubicacion_id, productoId: r.producto_id });
  }

  const escanear = useCallback(async (codigo) => {
    setEscaneando(false);
    const valor = String(codigo || "").trim();
    if (!valor) return;
    // La etiqueta impresa de producto trae el enlace a su ficha.
    const enlace = /\/productos\/(\d+)\/ficha/.exec(valor);
    if (enlace) { setFicha({ productoId: Number(enlace[1]), ubicacionId: null }); return; }
    try {
      const filas = await rpc("resolver_identificador", { p_codigo: valor });
      if (!filas?.length) { avisar("Código no reconocido", "error"); return; }
      setTexto(valor);
      setDesplegado(true);
    } catch (e) {
      avisar(e.message, "error");
    }
  }, [avisar]);

  /* ── acciones ───────────────────────────────────────────────────────── */
  async function ejecutar(nombre, args, mensaje) {
    if (enCurso.current) return { ok: false };
    enCurso.current = true;
    setOcupado(true);
    try {
      const data = await rpc(nombre, args);
      if (mensaje) avisar(mensaje);
      return { ok: true, data };
    } catch (e) {
      avisar(e.message, "error");
      return { ok: false };
    } finally {
      enCurso.current = false;
      setOcupado(false);
      recargar();
    }
  }

  async function tocarRanura(ranura) {
    const etiqueta = completo(zonaLista.codigo, ranura.codigo);
    if (colocando) {
      setDialogoColocar({ destino: { ubicacionId: ranura.ubicacion_id, etiqueta }, inicial: colocando });
      setColocando(null);
      return;
    }
    if (!moviendo) { setSeleccion({ ubicacionId: ranura.ubicacion_id, productoId: null }); return; }
    if (ranura.ubicacion_id === moviendo.origen) { setMoviendo(null); return; }
    const { ok } = await ejecutar("gemelo_mover",
      { p_producto_id: moviendo.productoId, p_origen: moviendo.origen, p_destino: ranura.ubicacion_id },
      `Caja movida: ${moviendo.nombre} → ${etiqueta}`);
    if (ok) {
      setSeleccion({ ubicacionId: ranura.ubicacion_id, productoId: moviendo.productoId });
      setMoviendo(null);
    }
  }

  const tocarCaja = (ranura, elegida) => {
    if (colocando) { tocarRanura(ranura); return; }
    setSeleccion({ ubicacionId: ranura.ubicacion_id, productoId: elegida.producto_id });
  };

  async function colocar(producto, cantidadBase, origenId) {
    const { destino } = dialogoColocar;
    const { ok } = await ejecutar("gemelo_colocar",
      {
        p_producto_id: producto.producto_id, p_ubicacion_destino: destino.ubicacionId, p_cantidad_base: cantidadBase,
        ...(origenId != null && cantidadBase > 0 ? { p_origen: origenId } : {}),
      },
      `Ubicación asignada: ${producto.nombre} → ${destino.etiqueta}`);
    if (ok) {
      setDialogoColocar(null);
      setSeleccion({ ubicacionId: destino.ubicacionId, productoId: producto.producto_id });
    }
  }

  function contar(contado, sistema) {
    const registrar = () => ejecutar("gemelo_conteo_registrar",
      { p_producto_id: caja.producto_id, p_ubicacion_id: hallado.ranura.ubicacion_id, p_contado_base: contado, p_sistema_visto: sistema },
      contado === sistema ? "Conteo confirmado · sin cambios en el stock" : "Ajuste registrado");
    if (contado === sistema) { registrar(); return; }
    setConfirmacion({
      titulo: "Ajustar al conteo",
      texto: `¿Ajustar ${caja.nombre} en ${completo(zonaLista.codigo, hallado.ranura.codigo)} de ${cantidad(sistema)} a ${cantidad(contado)}? Queda registrado como ajuste a tu nombre.`,
      accion: "Ajustar al conteo",
      tono: "naranja",
      onConfirmar: registrar,
    });
  }

  function quitar() {
    const args = { p_producto_id: caja.producto_id, p_ubicacion_id: hallado.ranura.ubicacion_id };
    setConfirmacion({
      titulo: "Quitar de la ranura",
      texto: `Se mueven ${conUnidad(caja.cantidad_base, caja.unidad_base)} a Por ubicar y se quita esta ubicación del producto.`,
      accion: "Quitar",
      onConfirmar: async () => {
        const { ok } = await ejecutar("gemelo_quitar", args, "Caja quitada de la ranura");
        if (ok) setSeleccion({ ubicacionId: args.p_ubicacion_id, productoId: null });
      },
    });
  }

  async function agregarMueble() {
    const { ok, data } = await ejecutar("gemelo_mueble_crear",
      { p_zona_id: zonaId, p_nombre: null, p_niveles: 5, p_ranuras: 4 }, "Mueble creado");
    if (ok) { setVista(data); setSeleccion(null); setEditando(true); }
  }

  function eliminarMueble(m) {
    setConfirmacion({
      titulo: `Eliminar mueble ${m.letra}`,
      texto: `Se eliminan las ranuras del mueble ${m.letra} de ${zonaLista.codigo}. Solo es posible si está vacío.`,
      accion: "Eliminar mueble",
      tono: "rojo",
      onConfirmar: async () => {
        const { ok } = await ejecutar("gemelo_mueble_eliminar", { p_mueble_id: m.id }, `Mueble ${m.letra} eliminado`);
        if (ok) { setVista(null); setSeleccion(null); }
      },
    });
  }

  async function crearAlmacen(nombre) {
    const { ok, data } = await ejecutar("gemelo_zona_crear", { p_nombre: nombre }, "Almacén creado");
    if (ok) elegirZona(data);
    return ok;
  }

  function borrado(accion) {
    const args = { p_zona_id: zonaId };
    if (accion === "solicitar") ejecutar("gemelo_zona_solicitar_borrado", args, "Borrado solicitado: falta la aprobación del gerente");
    if (accion === "cancelar") ejecutar("gemelo_zona_cancelar_borrado", args, "Solicitud cancelada");
    if (accion === "rechazar") ejecutar("gemelo_zona_resolver_borrado", { ...args, p_aprobar: false }, "Borrado rechazado");
    if (accion === "aprobar") {
      setConfirmacion({
        titulo: `Aprobar el borrado de ${zonaLista.codigo}`,
        texto: "Todas sus cajas pasan a Por ubicar y se eliminan sus muebles. No se puede deshacer.",
        accion: "Aprobar borrado",
        tono: "rojo",
        onConfirmar: async () => {
          const { ok } = await ejecutar("gemelo_zona_resolver_borrado", { ...args, p_aprobar: true }, "Almacén borrado");
          if (ok) { setVista(null); setSeleccion(null); }
        },
      });
    }
  }

  /* ── vista ──────────────────────────────────────────────────────────── */
  if (!resumen) {
    return (
      <div className="gemelo gemelo-panel flex items-center gap-3 p-6 text-sm text-slate-600">
        {errorCarga
          ? <><span role="alert">{errorCarga}</span><Boton onClick={recargar}>Reintentar</Boton></>
          : <><Loader size={18} className="animate-spin" /><span role="status">Cargando el gemelo digital…</span></>}
      </div>
    );
  }

  const enMovimiento = moviendo || colocando;

  return (
    <div className="gemelo flex flex-col gap-4">
      <header className="gemelo-panel relative z-20 flex flex-wrap items-center gap-3 p-3">
        {pantalla.activa && (
          <button type="button" onClick={pantalla.volver}
            className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-blue-700 hover:bg-blue-50">
            <ArrowLeft size={16} aria-hidden="true" />Almacén
          </button>
        )}
        <div className="flex flex-1 basis-60 items-center gap-3">
          <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-slate-800 text-white ${pantalla.activa ? "max-sm:hidden" : ""}`}><Box size={21} aria-hidden="true" /></span>
          <div>
            <div className="gemelo-numero whitespace-nowrap text-lg text-slate-800">Gemelo digital · Almacén</div>
            <div className="text-xs text-slate-500">{plural(totalCajas, "caja ubicada", "cajas ubicadas")} · Mueble – Nivel – Ranura</div>
          </div>
        </div>
        <div className="relative flex flex-[2] basis-72 gap-2">
          <div className="relative flex-1">
            <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-slate-500" />
            <input type="search" value={texto} aria-label="Buscar producto" placeholder="Buscar producto o código…"
              onChange={(e) => { setTexto(e.target.value); setDesplegado(true); }}
              onFocus={() => setDesplegado(true)}
              onKeyDown={(e) => { if (e.key === "Escape") setDesplegado(false); }}
              className="h-11 w-full rounded-xl border border-slate-300 pl-10 pr-3 text-sm" />
          </div>
          <Boton className="min-h-11 w-11 !px-0" aria-label="Escanear código" onClick={() => setEscaneando(true)}><ScanLine size={18} /></Boton>
          {desplegado && resultados && (
            <ul className="gemelo-aparecer absolute left-0 right-0 top-12 z-30 flex max-h-80 flex-col gap-0.5 overflow-auto rounded-xl border border-slate-200 !bg-white p-1.5 shadow-xl">
              {resultados.length === 0 && <li className="p-2 text-[13px] text-slate-500">Ningún producto coincide con la búsqueda.</li>}
              {resultados.map((r) => (
                <li key={`${r.producto_id}:${r.ubicacion_id}`}>
                  <button type="button" onClick={() => elegirResultado(r)} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-slate-100">
                    <span className="gemelo-numero rounded-lg bg-slate-100 px-2 py-1 text-xs">{r.zona_id == null ? "POR UBICAR" : completo(r.zona, r.codigo)}</span>
                    <span className="flex-1 text-[13px]">{r.nombre}</span>
                    <span className="text-xs text-slate-500">{cantidad(r.cantidad_base)} {abreviaturaUnidad(r.unidad_base)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Boton tono={soloDesfases ? "activo" : "neutro"} aria-pressed={soloDesfases} onClick={() => setSoloDesfases((v) => !v)}>
            <span className="h-2 w-2 rounded-full bg-orange-500" />Desfases ({desfases})
          </Boton>
          <Boton tono={compacto ? "activo" : "neutro"} aria-pressed={compacto} onClick={() => setCompacto((v) => !v)}>Vista compacta</Boton>
          {esAdmin && <Boton tono={editando ? "activo" : "neutro"} aria-pressed={editando} onClick={() => setEditando((v) => !v)}>Modo edición</Boton>}
          {pantalla.disponible && (
            <Boton title={rotuloPantalla} aria-label={rotuloPantalla} onClick={pantalla.alternar}>
              {pantalla.activa ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
              <span className="max-sm:hidden">{pantalla.activa ? "Salir de pantalla completa" : "Pantalla completa"}</span>
            </Boton>
          )}
        </div>
      </header>

      <BarraAlmacenes almacenes={resumen.almacenes} zonaId={zonaId} porUbicar={resumen.por_ubicar.cajas} esAdmin={esAdmin}
        ocupado={ocupado} onElegir={elegirZona} onCrear={crearAlmacen} onPorUbicar={() => setDialogoColocar({ destino: null })} />

      {errorCarga && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{errorCarga}</div>}

      <div className="flex flex-wrap items-start gap-4">
        <aside className="gemelo-panel min-w-0 flex-1 basis-52 p-3 xl:max-w-64" aria-label="Muebles">
          <button type="button" onClick={() => { setVista(null); setSeleccion(null); }} aria-current={!mueble ? "page" : undefined}
            className={`mb-2 flex w-full items-center gap-3 rounded-xl border p-2 text-left ${!mueble ? "border-blue-200 bg-white" : "border-transparent hover:bg-white"}`}>
            <span className={`flex h-11 w-11 flex-none items-center justify-center rounded-xl ${!mueble ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-600"}`}><LayoutGrid size={20} aria-hidden="true" /></span>
            <span className="flex flex-col"><span className="text-[13px] font-semibold">Vista general</span><span className="text-[11px] text-slate-500">Todos los muebles</span></span>
          </button>
          <Rotulo className="mx-1 mb-2">Muebles · {zonaLista?.codigo}</Rotulo>
          <div className="flex max-h-72 flex-col gap-1.5 overflow-auto xl:max-h-none">
            {(zonaLista?.muebles || []).map((m) => {
              const r = resumenMueble(m);
              const activo = m.id === mueble?.id;
              return (
                <button key={m.id} type="button" onClick={() => abrirMueble(m.id)} aria-current={activo ? "page" : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl border p-2 text-left ${activo ? "border-blue-200 bg-white" : "border-transparent hover:bg-white"}`}>
                  <span className={`gemelo-numero flex h-11 w-11 flex-none items-center justify-center rounded-xl text-[22px] ${activo ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-700"}`}>{m.letra}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate text-[13px] font-semibold">{m.nombre || `Mueble ${m.letra}`}</span>
                    <span className="text-[11px] text-slate-500">{r.filas} × {r.columnas} · {plural(r.cajas, "caja", "cajas")}</span>
                    <span className="h-1 overflow-hidden rounded bg-slate-200"><span className="block h-full rounded bg-blue-600" style={{ width: `${r.ocupacion}%` }} /></span>
                  </span>
                </button>
              );
            })}
          </div>
          {esAdmin && <Boton className="mt-3 w-full" disabled={ocupado || !zonaLista} onClick={agregarMueble}>+ Agregar mueble</Boton>}
        </aside>

        <div className="min-w-0 flex-[999] basis-[480px]">
          {enMovimiento && (
            <div role="status" className="gemelo-aparecer mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-blue-700 px-3.5 py-2.5 text-white">
              <Move size={19} aria-hidden="true" />
              <span className="flex-1 text-sm">
                {moviendo
                  ? <>Moviendo <b>{moviendo.nombre}</b> desde {moviendo.etiqueta} — toca la ranura destino (puedes cambiar de mueble).</>
                  : <>Colocando <b>{colocando.nombre}</b> — toca la ranura destino.</>}
              </span>
              <Boton onClick={() => { setMoviendo(null); setColocando(null); }}>Cancelar</Boton>
            </div>
          )}
          {!zonaLista ? (
            <div className="gemelo-panel flex items-center gap-2 p-6 text-sm text-slate-600"><Loader size={18} className="animate-spin" />Cargando almacén…</div>
          ) : mueble ? (
            <MuebleVista key={mueble.id} zona={zonaLista} mueble={mueble} origenZoom={origenZoom} editando={editando && esAdmin}
              ocupado={ocupado} compacto={compacto} seleccion={seleccion} moviendo={enMovimiento} filtro={filtro}
              onVolver={() => { setVista(null); setSeleccion(null); }} onRanura={tocarRanura} onCaja={tocarCaja}
              onEstructura={(nombre, args) => ejecutar(nombre, args)} onEliminar={eliminarMueble} />
          ) : (
            <PlanoAlmacen key={zonaLista.id} zona={zonaLista} esAdmin={esAdmin} esGerente={esGerente} ocupado={ocupado}
              filtro={filtro} onAbrir={abrirMueble} onBorrado={borrado} />
          )}
        </div>

        <aside ref={panel} className="gemelo-panel min-w-0 flex-1 basis-80 p-4 xl:max-w-96" aria-label="Detalle">
          {caja ? (
            <PanelCaja key={`${seleccion.ubicacionId}:${caja.producto_id}`} zona={zonaLista} mueble={hallado.mueble} ranura={hallado.ranura}
              caja={caja} sucursalId={resumen.sucursal_id} version={version} puedeOperar={puedeOperar} ocupado={ocupado}
              onCerrar={() => setSeleccion(null)} onIr={irA}
              onFicha={() => setFicha({ productoId: caja.producto_id, ubicacionId: hallado.ranura.ubicacion_id })}
              onTamano={(tamano) => ejecutar("producto_tamano_caja", { p_producto_id: caja.producto_id, p_tamano: tamano })}
              onContar={contar} onQuitar={quitar}
              onMover={() => setMoviendo({
                productoId: caja.producto_id, nombre: caja.nombre, origen: hallado.ranura.ubicacion_id,
                etiqueta: completo(zonaLista.codigo, hallado.ranura.codigo),
              })} />
          ) : hallado ? (
            <PanelRanura ranura={hallado.ranura} puedeOperar={puedeOperar} onCaja={tocarCaja} onCerrar={() => setSeleccion(null)}
              onAgregar={(r) => setDialogoColocar({ destino: { ubicacionId: r.ubicacion_id, etiqueta: completo(zonaLista.codigo, r.codigo) } })} />
          ) : !zonaLista ? null : mueble ? (
            <ResumenMueble mueble={mueble} />
          ) : (
            <ResumenZona zona={zonaLista} onAbrir={abrirMueble} />
          )}
        </aside>
      </div>

      {dialogoColocar && (
        <DialogoColocar destino={dialogoColocar.destino} inicial={dialogoColocar.inicial} puedeOperar={puedeOperar} ocupado={ocupado}
          onCerrar={() => setDialogoColocar(null)} onColocar={colocar}
          onElegirRanura={(producto) => { setDialogoColocar(null); setMoviendo(null); setColocando(producto); }} />
      )}
      {ficha && (
        <FichaProducto productoId={ficha.productoId} ubicacionId={ficha.ubicacionId} puedeOperar={puedeOperar}
          onCerrar={() => setFicha(null)} onIr={irA} onCambio={recargar} />
      )}
      {confirmacion && <Confirmar {...confirmacion} onCerrar={() => setConfirmacion(null)} />}
      {escaneando && <EscanerCodigo onDetect={escanear} onClose={() => setEscaneando(false)} />}
      <Aviso aviso={aviso} onCerrar={cerrarAviso} />
    </div>
  );
}
