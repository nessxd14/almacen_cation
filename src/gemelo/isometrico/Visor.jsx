import { useEffect, useMemo, useState } from "react";
import { Box, Grid2x2, Pencil, X } from "lucide-react";
import CatalogDialog from "../../CatalogDialog";
import { supabase } from "../../supabaseClient";
import { armarPlano, parametros } from "./adaptador";
import { area } from "./modelo";
import Editor from "./Editor";
import Plano from "./Plano";
import "./isometrico.css";

export default function Visor({ zona, nombre, muebles, tienda = false, puedeEditar, abrirMueble, cerrar, fullscreen }) {
  const [estado, cambiar] = useState(null);
  const [editando, editar] = useState(false);
  const [sucio, marcar] = useState(false);
  const [ocupado, guardar] = useState(false);
  const [error, avisar] = useState("");
  const [planta, verPlanta] = useState(false);
  const [capa, verCapa] = useState("normal");
  const [foco, enfocar] = useState(null);
  const plano = useMemo(() => estado && armarPlano(muebles, estado, tienda), [muebles, estado, tienda]);

  useEffect(() => {
    let vigente = true;
    async function leer() {
      try {
        const { data, error } = await supabase.rpc("gemelo_iso_leer", { p_zona_id: zona });
        if (!vigente) return;
        if (error?.code === "PGRST202") cambiar({ revision: 0, muebles: [], pendiente: true });
        else if (error) throw error;
        else cambiar(data);
      } catch {
        if (vigente) avisar("No se pudo cargar el plano. Ciérralo y vuelve a intentarlo.");
      }
    }
    leer();
    return () => { vigente = false; };
  }, [zona]);

  function salir() {
    if (ocupado || (sucio && !window.confirm("¿Descartar los cambios del plano?"))) return;
    if (editando) {
      editar(false);
      marcar(false);
      avisar("");
    } else cerrar();
  }

  async function guardarPlano(plano) {
    if (ocupado || !puedeEditar || estado.pendiente) return;
    guardar(true);
    avisar("");
    const args = parametros(zona, estado.revision, plano);
    try {
      const { data, error } = await supabase.rpc("gemelo_iso_guardar", args);
      if (error) throw error;
      cambiar({ revision: data, muebles: args.p_muebles, superficie: args.p_superficie });
      marcar(false);
      editar(false);
    } catch (e) {
      avisar(e.message?.startsWith("GEMELO_ISO_CAMBIO")
        ? "Cambió el plano o la lista de muebles. No se guardaron tus cambios. Cierra el plano y actualiza la zona."
        : "No se pudo guardar. Revisa tu conexión y permisos. Tus cambios siguen en el editor.");
    } finally {
      guardar(false);
    }
  }

  function abrir(m) {
    cerrar();
    abrirMueble(m.dbId);
  }

  return <CatalogDialog label="Plano isométrico" className="gemelo-iso" onClose={salir}>
    {error && <div role="alert" className="aviso">{error}</div>}
    {ocupado && <div role="status" className="aviso">Guardando plano…</div>}
    {!estado ? <div className="row bar">
      {!error && <span role="status">Cargando plano…</span>}
      <button className="btn" onClick={cerrar}>Cerrar</button>
    </div> : editando && puedeEditar ?
      <div className="editor" inert={ocupado}>
        <Editor plano={plano} store={tienda} fullscreen={fullscreen}
          save={guardarPlano} exit={salir} onDirty={marcar} />
      </div> : <>
        <div className="row bar">
          <h2>{nombre}</h2>
          <div className="segments row">
            <button aria-pressed={!planta} onClick={() => verPlanta(false)}><Box />Isométrico</button>
            <button aria-pressed={planta} onClick={() => verPlanta(true)}><Grid2x2 />Planta</button>
          </div>
          <div className="spacer" />
          <select aria-label="Capa del plano" value={capa} onChange={e => verCapa(e.target.value)}>
            <option value="normal">Vista general</option>
            <option value="alert">{tienda ? "Huecos" : "Conteos pendientes"}</option>
            {!tienda && <option value="age">Antigüedad del conteo</option>}
          </select>
          {puedeEditar && !estado.pendiente && <button className="btn primary" onClick={() => editar(true)}><Pencil />Editar plano</button>}
          {fullscreen}
          <button className="icon" aria-label="Cerrar plano" onClick={cerrar}><X /></button>
        </div>
        <Vista plano={plano} estado={estado} tienda={tienda} foco={foco} enfocar={enfocar}
          abrir={abrir} planta={planta} capa={capa} />
      </>}
  </CatalogDialog>;
}

function Vista({ plano, estado, tienda, foco, enfocar, abrir, planta, capa }) {
  const { items, s } = plano;
  return <div className="board">
    <section className="panel canvas">
      <Plano items={items} s={s} store={tienda} hover={foco} go={abrir} top={planta} layer={capa} />
      <footer className="row">
        <b>{area(s) / 4} m²</b>
        <span>{capa === "age" ? "Rojo · más de 30 días o sin conteo" : "Selecciona un mueble para abrir sus ranuras."}</span>
      </footer>
    </section>
    <aside className="panel inspector">
      <div className="inner">
        <h3>Muebles · {items.length}</h3>
        {estado.pendiente ? <p className="warning">Vista previa. El guardado requiere habilitar el plano en la base de datos.</p>
          : !estado.revision && <small>Distribución sugerida, todavía sin guardar.</small>}
        {!items.length && <small>Agrega un mueble desde el modo edición del gemelo.</small>}
        {items.map(m => <button className="entry row" key={m.dbId} onClick={() => abrir(m)}
          onMouseEnter={() => enfocar(m.id)} onMouseLeave={() => enfocar(null)}
          onFocus={() => enfocar(m.id)} onBlur={() => enfocar(null)}>
          <b className="code">{m.id}</b>
          <span>{m.name}<small>{m.off ? "Sin colocar · " : ""}{m.cells.length} ranuras</small></span>
        </button>)}
      </div>
    </aside>
  </div>;
}
