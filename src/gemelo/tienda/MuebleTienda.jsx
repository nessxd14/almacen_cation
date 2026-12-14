import ResumenRanura from "../ResumenRanura";
import { sample } from "../isometrico/contenido";
import { diasDesde } from "../../lib/gemelo";
import { useState } from "react";
import { BookOpen, MapPin, Package, Pencil, QrCode } from "lucide-react";
import { Boton } from "../ui";
import { abreviaturaUnidad, cantidad, nivelAntiguedad, plural } from "../../lib/gemelo";
import {
  coincideTexto, colorTipo, estadoMinimo, ladoDe, nombreNivelTienda, nombreTipoMueble, notaCara, resumenMuebleTienda,
} from "../../lib/tienda";


function Ficha({ producto, ranura, seleccion, moviendo, filtro, hallado, compacto, retraso, onClick }) {
  const [fotosFallidas, setFotosFallidas] = useState([]);
  const estado = estadoMinimo(producto);
  const buscando = Boolean(filtro.texto.trim());
  const foto = [producto.imagen_miniatura_url, producto.imagen_url].find(url => url && !fotosFallidas.includes(url));
  const IconoProducto = producto.tipo === "libro" ? BookOpen : Package;
  const seleccionada = seleccion?.ranuraId === ranura.id && seleccion.productoId === producto.id;
  const enMovimiento = moviendo?.productoId === producto.id && moviendo.desde === ranura.id;
  const clases = [
    "gemelo-ficha",
    producto.hueco && "is-hueco",
    estado === "bajo" && "is-bajo",
    seleccionada && "is-seleccionada",
    enMovimiento && "is-moviendo",
    !seleccionada && !enMovimiento && hallado === true && buscando && "is-hallada",
    hallado === false && !seleccionada && "is-atenuada",
    filtro.antiguedad && `is-edad is-edad-${nivelAntiguedad(producto.ultimo_conteo_en)}`,
  ].filter(Boolean).join(" ");
  const total = `${cantidad(producto.stock_tienda)} ${abreviaturaUnidad(producto.unidad_base)}`;
  const etiqueta = [
    `${producto.nombre}, ${total} en tienda, ${ranura.codigo}`,
    estado === "bajo" && "bajo el mínimo",
    producto.hueco && "se está acabando aquí",
  ].filter(Boolean).join(", ");
  return (
    <button type="button" className={clases} aria-label={etiqueta} title={etiqueta} aria-pressed={seleccionada || undefined}
      style={{ animationDelay: `${retraso}ms` }} onClick={onClick}>
      <span className="gemelo-ficha-franja" style={{ background: colorTipo(producto) }} />
      {!compacto && <span className="gemelo-ficha-imagen" aria-hidden="true">
        {foto ? <img src={foto} alt="" loading="lazy" decoding="async" onError={() => setFotosFallidas(actual => [...actual, foto])} />
          : <IconoProducto size={19} strokeWidth={1.5} style={{ color: colorTipo(producto) }} />}
      </span>}
      <span className="gemelo-ficha-nombre">{producto.nombre}</span>
      <span className="gemelo-ficha-total">{total}</span>
      {producto.hueco && <span className="gemelo-ficha-aviso" aria-hidden="true">Se acaba</span>}
    </button>
  );
}

function RanuraTienda({ ranura, seleccion, moviendo, filtro, compacto, onRanura, onProducto }) {
  const seleccionada = seleccion?.ranuraId === ranura.id && seleccion.productoId == null;
  const destino = moviendo && !ranura.bloqueo_motivo;
  const clases = [
    "gemelo-ranura gemelo-ranura-tienda",
    ranura.productos.length === 0 && "is-vacia",
    seleccionada && "is-seleccionada",
    destino && "is-destino",
    ranura.bloqueo_motivo && "is-bloqueada",
  ].filter(Boolean).join(" ");
  const buscando = filtro.texto.trim();
  const grupo = ranura.productos.map(producto => ({
    producto, match: buscando ? coincideTexto(producto, buscando) : filtro.huecos ? Boolean(producto.hueco) : null,
    alert: Boolean(producto.hueco), days: diasDesde(producto.ultimo_conteo_en) ?? Infinity,
  }));
  const { visible } = sample(grupo, filtro.antiguedad ? "age" : "normal");
  return (
    <div className={clases} data-ranura-gemelo={ranura.id} data-compartida={grupo.length > 1 ? '' : undefined}>
      {visible.map(({producto: p, match}, i) => (
        <Ficha key={p.id} producto={p} ranura={ranura} seleccion={seleccion} moviendo={moviendo}
          filtro={filtro} hallado={match} compacto={compacto} retraso={i * 60}
          onClick={(e) => (moviendo ? onRanura(ranura, e) : onProducto(ranura, p, e))} />
      ))}
      <ResumenRanura codigo={ranura.codigo} bloqueo={ranura.bloqueo_motivo} total={grupo.length} visibles={visible.length}
        destino={moviendo && (moviendo.exhibir ? "Exhibir aquí" : "Mover aquí")} onAbrir={e => onRanura(ranura, e)}/>
    </div>
  );
}

export default function MuebleTienda({
  mueble, cara, origenZoom, editando, ocupado, compacto, seleccion, moviendo, filtro,
  onCara, onRanura, onProducto, onEstructura, onEliminar, onEtiquetas, onEditar, onPonerEnPlano,
}) {
  const lado = ladoDe(mueble, cara);
  const resumen = resumenMuebleTienda(mueble);
  const niveles = [...(lado?.niveles || [])].sort((a, b) => b.nivel - a.nivel);

  return (
    <section className={`gd-frente gemelo-acercar${compacto ? " is-compacto" : ""}`} style={{ transformOrigin: origenZoom }} aria-label={`Mueble ${mueble.letra}`}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <div className="text-[13px] text-slate-500">
            {nombreTipoMueble(mueble.tipo)} · {mueble.caras > 1 ? "2 caras · " : ""}{plural(resumen.niveles, "nivel", "niveles")} · {plural(resumen.productos, "producto", "productos")}
          </div>
        </div>
        {mueble.caras > 1 && (
          <div className="gemelo-segmento" role="group" aria-label="Cara del mueble">
            {[1, 2].map((n) => (
              <button key={n} type="button" aria-pressed={cara === n} className={cara === n ? "is-activo" : ""} onClick={() => onCara(n)}>Cara {n}</button>
            ))}
          </div>
        )}
        <Boton onClick={() => onEtiquetas(mueble)}><QrCode size={15} aria-hidden="true" />Etiquetas QR</Boton>
        {editando && (
          <div className="gemelo-aparecer flex flex-wrap items-center gap-2">
            <Boton disabled={ocupado} onClick={() => onEditar(mueble)}><Pencil size={14} aria-hidden="true" />Editar</Boton>
            {!mueble.plano && <Boton disabled={ocupado} onClick={() => onPonerEnPlano(mueble)}><MapPin size={14} aria-hidden="true" />Poner en el plano</Boton>}
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white py-1 pl-3 pr-1 text-[13px] font-semibold">
              Niveles
              <Boton className="w-10 !px-0" disabled={ocupado} aria-label="Quitar nivel (el de arriba)"
                onClick={() => onEstructura("tienda_nivel_quitar", { p_mueble_id: mueble.id, p_cara: lado.cara })}>−</Boton>
              <span className="gemelo-numero min-w-6 text-center text-base">{niveles.length}</span>
              <Boton className="w-10 !px-0" disabled={ocupado} aria-label="Agregar nivel"
                onClick={() => onEstructura("tienda_nivel_agregar", { p_mueble_id: mueble.id, p_cara: lado.cara })}>+</Boton>
            </span>
            <Boton tono="peligro" disabled={ocupado} onClick={() => onEliminar(mueble)}>Eliminar mueble</Boton>
          </div>
        )}
      </div>

      {lado && (
        <div key={`${mueble.id}:${lado.cara}`} className={mueble.caras > 1 ? "gemelo-girar" : ""}>
          <div className="mb-1.5 text-xs font-semibold text-slate-500">{notaCara(mueble, lado.cara)}</div>
          <div className="overflow-x-auto">
            <div data-gd-niveles className="min-w-fit rounded-t-lg border-x-[10px] border-[#8fa3bf] bg-[#f7faff] px-2 pt-1">
              {niveles.map((nivel) => (
                <div key={nivel.nivel} className="flex items-stretch gap-2">
                  <div className="flex w-12 flex-none flex-col items-center justify-end pb-3">
                    <span className="gemelo-numero text-[22px] leading-none text-slate-800">{nivel.nivel}</span>
                    <span className="text-[10px] uppercase tracking-wider text-slate-500">{nombreNivelTienda(nivel.nivel)}</span>
                  </div>
                  <div className={`grid min-w-0 flex-1 gap-2 pt-2 ${nivel.nivel === 0 ? "border-b-4 border-[#8fa3bf]" : "border-b-[7px] border-[#a9b9cf]"}`}
                    style={{ gridTemplateColumns: `repeat(${nivel.ranuras.length}, minmax(92px, 1fr))` }}>
                    {nivel.ranuras.map((r) => (
                      <RanuraTienda key={r.id} ranura={{ ...r, cara: lado.cara, nivel: nivel.nivel, mueble }}
                        seleccion={seleccion} moviendo={moviendo} filtro={filtro} compacto={compacto}
                        onRanura={onRanura} onProducto={onProducto} />
                    ))}
                  </div>
                  {editando && (
                    <div className="gemelo-aparecer flex flex-col justify-center gap-1.5">
                      <Boton className="w-10 !px-0" disabled={ocupado} aria-label={`Agregar ranura al nivel ${nivel.nivel}`}
                        onClick={() => onEstructura("tienda_ranura_agregar", { p_mueble_id: mueble.id, p_cara: lado.cara, p_nivel: nivel.nivel })}>+</Boton>
                      <Boton className="w-10 !px-0" disabled={ocupado} aria-label={`Quitar ranura del nivel ${nivel.nivel}`}
                        onClick={() => onEstructura("tienda_ranura_quitar", { p_mueble_id: mueble.id, p_cara: lado.cara, p_nivel: nivel.nivel })}>−</Boton>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="h-2.5 min-w-fit rounded-b-md bg-[#6b7f9c]" />
          </div>
        </div>
      )}
    </section>
  );
}
