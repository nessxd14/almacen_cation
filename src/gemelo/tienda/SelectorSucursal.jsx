import { Smartphone } from "lucide-react";

const OPCIONES = [["almacen", "Almacén Central"], ["tienda", "Tienda"]];

// La sucursal es el primer nivel del gemelo. La elección se recuerda en el navegador.
export default function SelectorSucursal({ valor, onCambiar }) {
  return (
    <div className="gemelo-segmento flex-none" role="group" aria-label="Sucursal del gemelo">
      {OPCIONES.map(([id, texto]) => (
        <button key={id} type="button" aria-pressed={valor === id} className={valor === id ? "is-activo" : ""}
          onClick={() => { if (valor !== id) onCambiar(id); }}>
          {texto}
        </button>
      ))}
    </div>
  );
}

export function TiendaEnCelular({ selector }) {
  return (
    <div className="gemelo gemelo-celular">
      <div className="gemelo-panel flex justify-center p-3">{selector}</div>
      <div className="gemelo-panel flex flex-col items-center gap-3 p-6 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-800 text-white"><Smartphone size={24} aria-hidden="true" /></span>
        <p className="text-base font-bold text-slate-800">Para la tienda usa el Seller en modo tienda.</p>
        <p className="text-[13px] text-slate-500">El mapa de exhibición de la tienda se usa en tablet o en computadora.</p>
      </div>
    </div>
  );
}
