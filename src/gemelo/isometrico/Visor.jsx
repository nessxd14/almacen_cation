import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Box, Grid2x2, Layers, List, SlidersHorizontal, ChevronDown, ArrowLeft, Info } from "lucide-react";
import CatalogDialog from "../../CatalogDialog";
import { supabase } from "../../supabaseClient";
import { ActividadContext } from "../actividadContext";
import { armarPlano, parametros } from "./adaptador";
import Menu from "./Menu";
import { nombreTipoMueble, coincideTexto } from "../../lib/tienda";
import { resalte, peorAntiguedad, plural } from "../../lib/gemelo";
import { area, models } from "./modelo";
import Editor from "./Editor";
import Plano from "./Plano";
import "./isometrico.css";

export default function Visor({ zona, nombre, muebles, tienda = false, puedeEditar, abrirMueble, selector, capas, detalleAntiguedad, filtro = { texto: "" }, mueble, volver, children, estructura, agregar, editarEstructura, recargarMuebles, iniciarEdicion, alAbrirEdicion, alCerrarEdicion, fullscreen }) {
  const actividad = useContext(ActividadContext);
  const [estado, cambiar] = useState(null);
  const [edicionManual, editar] = useState(false);
  const [muebleEdicion, elegirMuebleEdicion] = useState(null);
  const [sucio, marcar] = useState(false);
  const [ocupado, guardar] = useState(false);
  const [error, avisar] = useState("");
  const [confirmacion, confirmar] = useState(null);
  const tituloConfirmacion = useId();
  const cancelarConfirmacion = useRef(null);
  const focoConfirmacion = useRef(null);
  const editor = useRef(null);
  const [verLista, setVerLista] = useState(false);
  const [planta, verPlanta] = useState(false);
  const [intento, reintentar] = useState(0);
  const seccion = useRef(null);
  const botonVolver = useRef(null);
  const botonLista = useRef(null);
  const focoPendiente = useRef(null);
  const capa = filtro.antiguedad ? "age" : filtro.huecos || filtro.soloDesfases ? "alert" : "normal";
  const nombreCapa = capa === "age" ? "Antigüedad" : capa === "alert" ? (tienda ? "Huecos" : "Desfases") : "Capas";
  const plano = useMemo(() => estado && armarPlano(muebles, estado, tienda), [muebles, estado, tienda]);
  const puedeDibujar = puedeEditar && estado && !estado.pendiente;
  const edicionAbierta = puedeEditar && (edicionManual || iniciarEdicion);
  const muebleId = mueble?.id;

  useLayoutEffect(() => {
    if (confirmacion) {
      cancelarConfirmacion.current?.focus();
      return;
    }
    const origen = focoConfirmacion.current;
    focoConfirmacion.current = null;
    if (origen?.isConnected) origen.focus({ preventScroll: true });
    else if (origen) editor.current?.querySelector('[aria-label="Salir de edición"]')?.focus();
  }, [confirmacion]);

  useLayoutEffect(() => {
    const destino = focoPendiente.current;
    if (destino == null) return;
    focoPendiente.current = null;
    if (muebleId != null) {
      botonVolver.current?.focus();
      return;
    }
    const id = CSS.escape(String(destino));
    const origen = seccion.current?.querySelector(`[data-gd-mueble="${id}"]`) ?? botonLista.current;
    origen?.focus?.();
  }, [muebleId]);

  useEffect(() => {
    let vigente = true;
    async function leer() {
      try {
        if (!zona) return;
        const { data, error } = await supabase.rpc("gemelo_iso_leer", { p_zona_id: zona });
        if (!vigente) return;
        if (error?.code === "PGRST202") cambiar({ revision: 0, muebles: [], pendiente: true });
        else if (error) throw error;
        else if (Array.isArray(data?.muebles)) cambiar(data);
        else throw new Error("Respuesta de plano inválida");
      } catch {
        if (vigente) cambiar({ revision: 0, muebles: [], pendiente: true, fallo: true });
      }
    }
    leer();
    return () => { vigente = false; };
  }, [zona, intento]);

  function solicitarConfirmacion(opciones) {
    focoConfirmacion.current = document.activeElement;
    confirmar(opciones);
  }

  function salir(despues) {
    if (ocupado || !edicionAbierta) return;
    function cerrar() {
      editar(false);
      elegirMuebleEdicion(null);
      alCerrarEdicion?.();
      marcar(false);
      avisar("");
      despues?.();
    }
    if (sucio) solicitarConfirmacion({
      titulo: "¿Descartar los cambios del plano?", accion: "Descartar", ejecutar: cerrar,
    });
    else cerrar();
  }

  function abrirEditor(letra = null) {
    alAbrirEdicion?.();
    elegirMuebleEdicion(letra);
    editar(true);
  }

  async function guardarPlano(plano) {
    if (ocupado || !puedeEditar || estado.pendiente) return;
    guardar(true);
    avisar("");
    const args = parametros(zona, estado.revision, plano);
    try {
      const conEstructura = Boolean(args.p_altas);
      const rpc = args.p_ajustes ? "gemelo_iso_guardar_distribucion"
        : conEstructura ? "gemelo_iso_guardar_estructura" : "gemelo_iso_guardar";
      const { data, error } = await supabase.rpc(rpc, args);
      if (error) throw error;
      actividad?.registrar(`Plano guardado · ${nombre}`);
      cambiar(conEstructura ? data : { revision: data, muebles: args.p_muebles, superficie: args.p_superficie });
      marcar(false);
      editar(false);
      elegirMuebleEdicion(null);
      alCerrarEdicion?.();
      if (conEstructura) recargarMuebles?.();
    } catch (e) {
      avisar(args.p_altas && e.code === "PGRST202"
        ? "Falta habilitar el guardado de estructura desde el plano. Tus cambios siguen en el editor."
        : e.message?.startsWith("GEMELO_ISO_CAMBIO")
        ? "Cambió el plano o la lista de muebles. No se guardaron tus cambios. Sal de la edición y recarga la página."
        : "No se pudo guardar. Revisa tu conexión y permisos. Tus cambios siguen en el editor.");
    } finally {
      guardar(false);
    }
  }

  const filtrando = filtro.pedido || filtro.texto.trim() || capa === "alert";
  const filas = muebles.map(m => {
    const ranuras = (m.lados || [m]).flatMap(l => l.niveles.flatMap(n => n.ranuras));
    const hallado = ranuras.some(r => tienda
      ? r.productos.some(p => filtro.texto.trim() ? coincideTexto(p, filtro.texto.trim()) : filtro.huecos && p.hueco)
      : r.cajas.some(c => filtro.pedido ? filtro.pedido.has(r.ubicacion_id + ":" + c.producto_id) : resalte(c, filtro)));
    return { m, ranuras, hallado };
  });
  const foco = filtrando ? filas.filter(f => f.hallado).map(f => f.m.letra) : null;
  const figuras = new Map(plano?.items.map(mueble => [mueble.dbId, mueble]));
  const etiquetaEditor = figuras.get(muebleId)?.off ? "Ubicar en el plano" : "Editar plano";
  const sueltos = plano?.items.filter(m => m.off) ?? [];
  function entrar(id, el) {
    if (id === muebleId) botonVolver.current?.focus();
    else focoPendiente.current = id;
    abrirMueble(id, el);
  }

  function regresar() {
    focoPendiente.current = muebleId;
    volver();
  }

  const abrir = (item, el) => entrar(item.dbId, el);
  const lista = <div className="gd-lista">
    {filas.map(({m, ranuras, hallado}) => {
      const figura = figuras.get(m.id);
      const ocupadas = ranuras.filter(r => (r.cajas ?? r.productos).length > 0).length;
      const porcentaje = ranuras.length ? Math.round(ocupadas * 100 / ranuras.length) : 0;
      const modelo = models[figura?.type]?.[0] ?? (tienda ? nombreTipoMueble(m.tipo) : "Rack industrial");
      return (
      <button key={m.id} type="button" aria-label={"Abrir " + (tienda && m.nombre || "mueble " + m.letra)}
        data-gd-mueble={m.id}
        aria-current={m.id === mueble?.id ? "page" : undefined}
        className={filtrando ? hallado ? "is-hallado" : "is-atenuado" : ""}
        onClick={e => entrar(m.id, e.currentTarget)}>
        <b>{m.letra}</b><span>{m.nombre || "Mueble " + m.letra}
          <small>{modelo}{figura?.off && " · Sin colocar"}</small>
        </span>
        <span className="gd-lista-ocupacion"><small>{ocupadas} de {ranuras.length} ocupadas</small>
          <progress value={porcentaje} max={100} aria-label={"Ocupación del mueble " + m.letra}/>
        </span><strong>{porcentaje}%</strong>
        <span className="gd-mini" aria-hidden="true">{ranuras.map(r => {
          const grupo = r.cajas ?? r.productos;
          const edad = filtro.antiguedad && peorAntiguedad(grupo);
          const pedido = filtro.pedido && grupo.some(c => filtro.pedido.has(r.ubicacion_id + ":" + c.producto_id));
          const color = pedido ? "is-pedido" : edad ? "is-edad-" + edad : grupo.some(c => c.conteo_pendiente || c.hueco)
            ? "is-desfase" : grupo.length ? "is-ocupada" : "";
          return <i key={r.ubicacion_id ?? r.id} className={"gemelo-celda " + color}/>;
        })}</span>
      </button>
    ); })}
    {agregar}
  </div>;

  return <>
    <section ref={seccion} className="gd-plano gemelo-plano" aria-label={tienda ? "Plano de tienda" : "Almacén " + nombre}>
      <div className="gd-herramientas">
        {mueble && <button ref={botonVolver} type="button" className="gd-volver" onClick={regresar}
          aria-label={tienda ? "Volver al plano" : "Volver a la vista general"}>
          <ArrowLeft size={18} />Mueble {mueble.letra}
        </button>}
        {selector || (!mueble && <h2>{tienda ? "Plano de tienda" : nombre}</h2>)}
        <span className="gd-total">{mueble ? mueble.nombre : plural(muebles.length, "mueble", "muebles")}</span>
        <div className="gd-vistas">
          {puedeDibujar &&
            <button type="button" onClick={() => abrirEditor()} aria-label={etiquetaEditor} title={etiquetaEditor}>
              <SlidersHorizontal size={16}/><span>{etiquetaEditor}</span>
            </button>}
          {capas && <Menu clase={capa !== "normal" ? "gd-activo" : ""} etiqueta="Capas"
            descripcion={capa !== "normal" ? `Capa activa: ${nombreCapa}` : undefined}
            titulo={<><Layers size={17}/><span>{nombreCapa}</span><ChevronDown size={14}/></>}>{capas}</Menu>}
          {!mueble && !verLista && <button type="button" aria-label={planta ? "Isométrico" : "Planta"}
            title={planta ? "Cambiar a isométrico" : "Cambiar a planta"} onClick={() => verPlanta(!planta)}>
            {planta ? <Grid2x2 size={18}/> : <Box size={18}/>}
          </button>}
          {mueble ? <Menu clase="gd-muebles" etiqueta="Cambiar de mueble" titulo={<List size={18}/>}>{lista}</Menu>
            : <button ref={botonLista} type="button" aria-label={verLista ? "Mostrar plano" : "Lista de muebles"}
                aria-pressed={verLista} onClick={() => setVerLista(!verLista)}>{verLista ? <Box size={18}/> : <List size={18}/>}</button>}
          {fullscreen}
        </div>
      </div>
      {estructura}
      {children || (verLista ? lista : <>
        {!plano ? <div role="status" className="gd-mensaje">Cargando plano…</div> : <>
          {estado.pendiente && <div className="gd-mensaje" role="status">
            {estado.fallo ? "No se pudo leer la distribución. Se muestra una propuesta temporal." : "Vista previa sin guardado."}
            <button type="button" onClick={() => reintentar(n => n + 1)}>Reintentar</button>
          </div>}
          {!!sueltos.length && <div className="gd-sueltos">Sin colocar
            {sueltos.map(m => <button key={m.dbId} type="button" data-gd-mueble={m.dbId}
              className={foco ? foco.includes(m.id) ? "is-hallado" : "is-atenuado" : undefined}
              onClick={e => abrir(m, e.currentTarget)}>{m.id} · {m.name}</button>)}
            <button type="button" onClick={() => setVerLista(true)}>Ver lista</button>
            {puedeDibujar && <button type="button" onClick={() => abrirEditor(sueltos[0].id)}>Reubicar</button>}
          </div>}
          <div className="gd-escena">
            <Plano items={plano.items} s={plano.s} store={tienda} focus={foco} go={abrir} top={planta} layer={capa}/>
            {!muebles.length && <div className="gd-vacio">Aún no hay muebles en esta zona.{agregar}</div>}
          </div>
        </>}
      </>)}
      <footer className="gd-leyenda" aria-label={capa === "age" ? "Antigüedad del último conteo" : "Leyenda de ocupación"}>
        {capa === "age" ? <>
          <span data-estado="reciente">Hasta 7 días</span><span data-estado="media">8 a 30 días</span>
          <span data-estado="vieja">Más de 30 días o nunca</span><span data-estado="vacia">Vacía</span>
          {detalleAntiguedad && <b>{detalleAntiguedad}</b>}
        </> : <>
          <span data-estado="ocupada">{tienda ? "Exhibición" : "Con cajas"}</span><span data-estado="vacia">Vacía</span>
          <span data-estado="aviso">{tienda ? "Hueco" : "Desfase"}</span>
        </>}
        {!mueble && plano && <small><Info size={13}/>{area(plano.s)/4} m² · {estado.revision ? "Plano esquemático" : "Distribución sugerida"}</small>}
      </footer>
    </section>
    {edicionAbierta && puedeDibujar && <CatalogDialog label="Editar plano" className="gemelo-iso"
      onClose={() => confirmacion ? confirmar(null) : salir()}>
      {error && <div role="alert" className="aviso">{error}</div>}
      {ocupado && <div role="status" className="aviso">Guardando plano…</div>}
      <div ref={editor} className="editor" inert={ocupado || !!confirmacion}>
        <Editor plano={plano} muebleInicial={muebleEdicion ?? mueble?.letra} store={tienda} fullscreen={fullscreen} save={guardarPlano} exit={() => salir()} onDirty={marcar}
          confirmarEliminar={(letra, ejecutar) => solicitarConfirmacion({
            titulo: `¿Eliminar el mueble vacío ${letra}?`,
            detalle: "El mueble y sus ranuras se eliminarán cuando guardes el plano.",
            accion: "Marcar para eliminar", ejecutar,
          })}
          onEstructura={editarEstructura && (id => salir(() => editarEstructura(id)))}/>
      </div>
      {confirmacion && <div className="editor-velo">
        <section className="panel editor-confirmacion" role="alertdialog" aria-modal="true" aria-labelledby={tituloConfirmacion}
          aria-describedby={confirmacion.detalle ? tituloConfirmacion + "-detalle" : undefined}>
          <h2 id={tituloConfirmacion}>{confirmacion.titulo}</h2>
          {confirmacion.detalle && <p id={tituloConfirmacion + "-detalle"}>{confirmacion.detalle}</p>}
          <div className="row">
            <button ref={cancelarConfirmacion} type="button" className="btn" onClick={() => confirmar(null)}>Cancelar</button>
            <button type="button" className="btn danger" onClick={() => {
              confirmar(null);
              confirmacion.ejecutar();
            }}>{confirmacion.accion}</button>
          </div>
        </section>
      </div>}
    </CatalogDialog>}
    {edicionAbierta && !puedeDibujar && <CatalogDialog label="Editar plano" onClose={() => salir()}>
      <div className="flex flex-col gap-3 p-5">
        <h2 className="text-lg font-bold">Editar plano</h2>
        <p role="status">{estado?.fallo
          ? "No se pudo leer la distribución."
          : estado?.pendiente
            ? "El guardado del plano aún no está disponible."
            : "Cargando la distribución…"}</p>
        <div className="gd-mensaje">
          {estado?.pendiente && <button type="button" onClick={() => { cambiar(null); reintentar(n => n + 1); }}>Reintentar</button>}
          {editarEstructura && <button type="button" onClick={() => salir(() => editarEstructura(mueble?.id))}>Administrar estructura</button>}
          <button type="button" onClick={() => salir()}>Cerrar</button>
        </div>
      </div>
    </CatalogDialog>}
  </>;
}
