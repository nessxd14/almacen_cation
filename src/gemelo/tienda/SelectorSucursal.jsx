import ConteoTiendaMovil from "./ConteoTiendaMovil";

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

export function TiendaEnCelular({ selector }) { return <ConteoTiendaMovil selector={selector} />; }
