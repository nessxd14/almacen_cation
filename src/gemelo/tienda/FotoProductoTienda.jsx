import { useState } from "react";
import ImagenProducto, { VisorImagen } from "../../ImagenProducto";
import "../../catalogo.css";

// La foto es un control independiente de la selección o acción del producto.
export default function FotoProductoTienda({ producto }) {
  const [abierta, setAbierta] = useState(false);
  const [fallida, setFallida] = useState(null);
  const url = producto.imagen_miniatura_url || producto.imagen_url;
  const disponible = Boolean(url) && fallida !== url;
  return (
    <span className="flex-none" onClick={e => e.stopPropagation()}
      onKeyDown={e => { if (abierta) e.stopPropagation(); }}>
      {disponible ? <button type="button" aria-label={`Ampliar imagen de ${producto.nombre}`}
        className="block h-14 w-14 overflow-hidden rounded-lg border border-slate-200 bg-white"
        style={{ minWidth: 56, minHeight: 56 }} onClick={() => setAbierta(true)}
        onError={() => setFallida(url)}>
        <ImagenProducto url={url} nombre={producto.nombre} className="h-14 w-14 !object-contain" />
      </button> : <span role="img" aria-label={`Sin foto: ${producto.nombre}`}
        className="flex h-14 w-14 items-center justify-center rounded-lg bg-slate-100 text-center text-[11px] text-slate-500">Sin foto</span>}
      {abierta && <VisorImagen url={producto.imagen_url || url} nombre={producto.nombre} onClose={() => setAbierta(false)} />}
    </span>
  );
}
