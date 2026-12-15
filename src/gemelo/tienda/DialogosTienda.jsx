import { MiniMueble } from "../isometrico/Plano";
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import CatalogDialog from "../../CatalogDialog";
import { Boton, Rotulo } from "../ui";
import { cantidad, nombreUnidad, rpc } from "../../lib/gemelo";
import { TIPOS_MUEBLE, colorTipo, estadoMinimo, sugerenciaReposicion } from "../../lib/tienda";
import { NotaEnCamino } from "./PanelesTienda";

const campo = "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm";

const ANCHOS = { normal: "!w-[min(460px,calc(100vw-32px))]", ancho: "!w-[min(520px,calc(100vw-32px))]" };

function Marco({ titulo, nota, onCerrar, children, ancho = "normal" }) {
  return (
    <CatalogDialog onClose={onCerrar} label={titulo} className={`gemelo-dialogo ${ANCHOS[ancho]}`}>
      <div className="flex flex-col gap-4 p-5">
        <div>
          <h2 className="text-base font-bold text-slate-800">{titulo}</h2>
          {nota && <p className="mt-1 text-[13px] text-slate-500">{nota}</p>}
        </div>
        {children}
      </div>
    </CatalogDialog>
  );
}

// Pedir reposición = la solicitud de traslado normal del almacén a la tienda.
export function DialogoReponer({ producto, ocupado, onCerrar, onSolicitar }) {
  const sugerida = sugerenciaReposicion(producto);
  const tope = Math.floor(Number(producto.stock_almacen) || 0);
  const [valor, setValor] = useState(String(sugerida));
  const n = Number(valor);
  const valida = Number.isFinite(n) && n > 0 && n <= tope;
  const minimo = Number(producto.minimo) || 0;
  return (
    <Marco titulo="Pedir reposición al almacén" nota={producto.nombre} onCerrar={onCerrar}>
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        {[["En tienda", producto.stock_tienda], ["Mínimo", minimo || "—"], ["En almacén", tope]].map(([t, v]) => (
          <div key={t} className="rounded-xl bg-slate-50 px-2 py-2">
            <div className="text-slate-500">{t}</div><div className="gemelo-numero text-xl text-slate-800">{typeof v === "number" ? cantidad(v) : v}</div>
          </div>
        ))}
      </div>
      {producto.en_camino && <NotaEnCamino producto={producto} />}
      <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-slate-700">
        Cantidad a pedir ({nombreUnidad(producto.unidad_base, 2)})
        <input type="number" inputMode="numeric" min="1" max={tope} step="1" value={valor} className={campo}
          onChange={(e) => setValor(e.target.value)} aria-describedby="reponer-pista" />
      </label>
      <p id="reponer-pista" className="text-xs text-slate-500">
        {tope === 0
          ? "No hay stock en el almacén para este producto."
          : minimo > 0
            ? `Sugerido: lo que falta para llegar al doble del mínimo (${cantidad(2 * minimo)}), sin pasar de lo que hay en el almacén.`
            : "Sin mínimo cargado para la tienda: indica la cantidad."}
        {n > tope && tope > 0 ? ` Máximo ${cantidad(tope)}.` : ""}
      </p>
      <div className="flex justify-end gap-2">
        <Boton onClick={onCerrar}>Cancelar</Boton>
        <Boton tono="primario" disabled={!valida || ocupado} onClick={() => onSolicitar(n)}>Solicitar traslado</Boton>
      </div>
    </Marco>
  );
}

export function DialogoConteo({ producto, ocupado, onCerrar, onContar }) {
  const [valor, setValor] = useState("");
  const n = Number(valor);
  const valido = valor !== "" && Number.isFinite(n) && n >= 0;
  return (
    <Marco titulo="Conteo en tienda" nota={`${producto.nombre} · cuenta todo lo que hay en la tienda, en todos sus lugares.`} onCerrar={onCerrar}>
      <div className="rounded-xl bg-slate-50 px-3 py-2 text-[13px] text-slate-600">
        El sistema dice <b className="text-slate-800">{cantidad(producto.stock_tienda)} {nombreUnidad(producto.unidad_base, producto.stock_tienda)}</b>.
        Si cuentas otra cantidad, se registra un ajuste en el Kardex.
      </div>
      <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-slate-700">
        Cantidad contada
        <input type="number" inputMode="decimal" min="0" step="any" value={valor} autoFocus className={campo} onChange={(e) => setValor(e.target.value)} />
      </label>
      <div className="flex justify-end gap-2">
        <Boton onClick={onCerrar}>Cancelar</Boton>
        <Boton tono="primario" disabled={!valido || ocupado} onClick={() => onContar(n)}>Registrar conteo</Boton>
      </div>
    </Marco>
  );
}

// Primero lo que tiene stock en tienda y ningún lugar; después lo ya exhibido en otro lugar;
// al escribir, también lo que hay en el almacén (si el rol puede leer el gemelo del almacén).
export function DialogoExhibir({ ranura, datos, indice, ocupado, onCerrar, onExhibir }) {
  const [texto, setTexto] = useState("");
  const [productoElegido, setProductoElegido] = useState(null);
  const [delAlmacen, setDelAlmacen] = useState({ texto: "", filas: [] });
  const buscado = texto.trim().toLowerCase();

  useEffect(() => {
    if (buscado.length < 2) return undefined;
    let vigente = true;
    const t = setTimeout(() => {
      rpc("gemelo_buscar", { p_texto: buscado })
        .then((filas) => { if (vigente) setDelAlmacen({ texto: buscado, filas: filas || [] }); })
        .catch(() => {}); // sin acceso al almacén quedan los de la tienda
    }, 300);
    return () => { vigente = false; clearTimeout(t); };
  }, [buscado]);

  const grupos = useMemo(() => {
    const coincide = (p) => !buscado || p.nombre.toLowerCase().includes(buscado) || String(p.sku || "").toLowerCase().includes(buscado);
    const aqui = new Set(ranura.productos.map((p) => p.id));
    const sinLugar = datos.sin_ubicacion.filter(coincide);
    const otros = [...indice.values()].map((x) => x.producto).filter((p) => !aqui.has(p.id) && coincide(p));
    const vistos = new Set([...sinLugar, ...otros].map((p) => p.id).concat([...aqui]));
    const almacen = [];
    if (buscado.length >= 2 && delAlmacen.texto === buscado) {
      for (const f of delAlmacen.filas) {
        if (vistos.has(f.producto_id)) continue;
        vistos.add(f.producto_id);
        almacen.push({ id: f.producto_id, nombre: f.nombre, tipo: f.tipo, sku: f.sku_interno });
      }
    }
    return [
      ["Con stock en tienda y sin lugar", sinLugar, (p) => `${cantidad(p.stock_tienda)} u en tienda`],
      ["Ya se exhiben en otro lugar", otros.slice(0, 30), (p) => `${cantidad(p.stock_tienda)} u en tienda`],
      ["Del almacén", almacen.slice(0, 20), () => "sin stock en tienda"],
    ].filter(([, filas]) => filas.length);
  }, [buscado, datos, indice, ranura, delAlmacen]);

  if (productoElegido) {
    const repetido = ranura.productos.some(p => p.id === productoElegido.id);
    const aviso = ranura.bloqueo_motivo ? `Ranura bloqueada: ${ranura.bloqueo_motivo}`
      : repetido ? "El producto ya se exhibe en esta ranura." : "";
    return <Marco titulo="Confirmar destino" nota={`${productoElegido.nombre} → Tienda · ${ranura.codigo}`} onCerrar={onCerrar}>
      <p className="text-sm text-slate-600">Cambia solo la exhibición.</p>
      {aviso && <p role="alert" className="text-sm text-red-700">{aviso}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Boton autoFocus disabled={ocupado} onClick={() => setProductoElegido(null)}>Elegir otro producto</Boton>
        <Boton tono="primario" disabled={ocupado || Boolean(aviso)} onClick={() => onExhibir(productoElegido)}>Exhibir aquí</Boton>
      </div>
    </Marco>;
  }

  return (
    <Marco titulo={`Exhibir en ${ranura.codigo}`} nota="Primero los que tienen stock en tienda y no están en ningún mueble." onCerrar={onCerrar} ancho="ancho">
      <div className="relative">
        <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-slate-500" />
        <input type="search" value={texto} placeholder="Buscar producto…" aria-label="Buscar producto para exhibir" autoFocus
          className={`${campo} pl-10`} onChange={(e) => setTexto(e.target.value)} />
      </div>
      <div className="flex max-h-[50vh] flex-col gap-3 overflow-auto">
        {grupos.length === 0 && <p className="text-[13px] text-slate-500">Ningún producto coincide.</p>}
        {grupos.map(([titulo, filas, nota]) => (
          <div key={titulo}>
            <Rotulo className="mb-1.5">{titulo}</Rotulo>
            <ul className="flex flex-col gap-1">
              {filas.map((p) => (
                <li key={p.id}>
                  <button type="button" disabled={ocupado} onClick={() => setProductoElegido(p)}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 text-left hover:border-blue-400 disabled:opacity-50">
                    <span className="h-7 w-[5px] flex-none rounded" style={{ background: colorTipo(p) }} />
                    <span className="min-w-0 flex-1 truncate text-[13px] text-slate-800">{p.nombre}</span>
                    <span className={`text-xs ${estadoMinimo(p) === "bajo" ? "text-red-700" : "text-slate-500"}`}>{nota(p)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="flex justify-end"><Boton onClick={onCerrar}>Cerrar</Boton></div>
    </Marco>
  );
}

export function DialogoMueble({ mueble, ocupado, onCerrar, onGuardar }) {
  const nuevo = !mueble;
  const [f, setF] = useState(() => ({
    letra: "", nombre: mueble?.nombre ?? "", tipo: mueble?.tipo ?? "estante", caras: 1, niveles: 4, ranuras: 4,
    cara1: mueble?.cara1_nota ?? "", cara2: mueble?.cara2_nota ?? "",
  }));
  const cambiar = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const dosCaras = nuevo ? Number(f.caras) === 2 : mueble.caras > 1;
  return (
    <Marco titulo={nuevo ? "Nuevo mueble de la tienda" : `Editar mueble ${mueble.letra}`} onCerrar={onCerrar}>
      <div className="grid grid-cols-2 gap-3 text-[13px] font-semibold text-slate-700">
        {nuevo && (
          <label className="flex flex-col gap-1.5">Letra (opcional)
            <input value={f.letra} maxLength={2} placeholder="Siguiente libre" className={campo} onChange={cambiar("letra")} />
          </label>
        )}
        <label className={`flex flex-col gap-1.5 ${nuevo ? "" : "col-span-2"}`}>Nombre
          <input value={f.nombre} placeholder="Ej. Góndola central" className={campo} onChange={cambiar("nombre")} />
        </label>
        {nuevo ? <fieldset className="col-span-2">
          <legend className="mb-2">Tipo de mueble</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TIPOS_MUEBLE.map(([id, nombre]) => <button key={id} type="button" aria-pressed={f.tipo === id}
              className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-1.5 text-xs ${f.tipo === id ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-200 bg-white"}`}
              onClick={() => setF(v => ({ ...v, tipo: id }))}>
              <span className="block h-16 w-20 [&>svg]:h-full [&>svg]:w-full"><MiniMueble tipo={id}/></span>{nombre}
            </button>)}
          </div>
        </fieldset> : <label className="flex flex-col gap-1.5">Tipo
          <select value={f.tipo} className={campo} onChange={cambiar("tipo")}>
            {TIPOS_MUEBLE.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
          </select>
        </label>}
        {nuevo && (
          <label className="flex flex-col gap-1.5">Caras
            <select value={f.caras} className={campo} onChange={cambiar("caras")}>
              <option value={1}>1 cara</option><option value={2}>2 caras</option>
            </select>
          </label>
        )}
        {nuevo && (
          <>
            <label className="flex flex-col gap-1.5">Niveles (1 a 10)
              <input type="number" min="1" max="10" value={f.niveles} className={campo} onChange={cambiar("niveles")} />
            </label>
            <label className="flex flex-col gap-1.5">Ranuras por nivel (1 a 8)
              <input type="number" min="1" max="8" value={f.ranuras} className={campo} onChange={cambiar("ranuras")} />
            </label>
          </>
        )}
        {!nuevo && (
          <>
            <label className="col-span-2 flex flex-col gap-1.5">Texto de la cara 1
              <input value={f.cara1} placeholder="hacia la entrada" className={campo} onChange={cambiar("cara1")} />
            </label>
            {dosCaras && (
              <label className="col-span-2 flex flex-col gap-1.5">Texto de la cara 2
                <input value={f.cara2} placeholder="hacia la pared" className={campo} onChange={cambiar("cara2")} />
              </label>
            )}
          </>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Boton onClick={onCerrar}>Cancelar</Boton>
        <Boton tono="primario" disabled={ocupado} onClick={() => onGuardar(f)}>{nuevo ? "Crear mueble" : "Guardar"}</Boton>
      </div>
    </Marco>
  );
}
