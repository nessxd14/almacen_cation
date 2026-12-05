import { ChevronDown, CircleHelp } from "lucide-react";
import "./homologacion.css";

const EJEMPLOS = [
  ["1 marcador suelto", "1", "UNIDAD", "el del marcador"],
  ["10 marcadores sueltos", "10", "UNIDAD", "el del marcador"],
  ["1 cajita de 10 marcadores, cerrada", "1", "CAJA", "el de la cajita"],
  ["Marcadores de 12 colores en estuche", "1", "UNIDAD", "es un solo artículo"],
  ["2 resmas de papel bond", "2", "RESMA", "el de la resma"],
  ["1 Álgebra de Baldor", "1", "UNIDAD", "factura aparte, sin IVA"],
];

function Tarjeta({ etiqueta, color = "text-blue-600", titulo, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <p className={`text-[11px] font-bold uppercase tracking-wider ${color}`}>{etiqueta}</p>
      <p className="mt-1.5 text-[15px] font-bold">{titulo}</p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-slate-700">{children}</p>
    </div>
  );
}

// Ayuda para quien da de alta. `compacta` (Nuevo producto): tarjetas y pasos, cerrada.
export default function AyudaSin({ compacta = false }) {
  return (
    <section className="sin-ayuda">
      <details open={!compacta} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-5 py-4">
          <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-blue-50 text-blue-600">
            <CircleHelp size={18} aria-hidden="true" />
          </span>
          <span className="flex-1">
            <span className="block text-[15px] font-bold">Ayuda · ¿Cómo funciona esto del SIN?</span>
            <span className="block text-xs text-slate-500">Para quien da de alta productos en Almacén. Leelo una vez y listo.</span>
          </span>
          <ChevronDown size={18} className="sin-chevron text-slate-500" aria-hidden="true" />
        </summary>
        <div className="flex flex-col gap-4 px-5 pb-5">
          <div className={`grid gap-3 ${compacta ? "" : "md:grid-cols-3"}`}>
            <Tarjeta etiqueta="1 · Código SIN" titulo="Dice QUÉ es el producto">
              Impuestos no conoce nuestros nombres: cada producto se declara con un código de su lista. Cuadernos, bolígrafos,
              gomas y lápices van todos con <strong>1003646 · papelería</strong>, y casi todo el catálogo también. Lo pone el sistema solo.
            </Tarjeta>
            <Tarjeta etiqueta="2 · Unidad" titulo="Dice CÓMO se vende">
              Sale de la presentación, no del producto. El mismo marcador va como <strong>UNIDAD</strong> si se vende suelto y
              como <strong>CAJA</strong> si se vende la cajita cerrada. El código SIN no cambia.
            </Tarjeta>
            <Tarjeta etiqueta="3 · Libro o producto" color="text-violet-600" titulo="Los libros van en otra factura">
              Un libro impreso (Baldor, un texto escolar, una novela) no paga IVA y sale en una factura aparte. Un{" "}
              <strong>libro de actas</strong>, una agenda o un cuaderno <strong>no</strong> son libros: son papelería.
            </Tarjeta>
          </div>
          <div className="flex flex-wrap items-start gap-4">
            {!compacta && (
              <div className="min-w-0 flex-[999_1_520px]">
                <p className="mb-2 text-[13px] font-bold">Ejemplos: así sale en la factura</p>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[480px] text-[13px]">
                    <thead>
                      <tr className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                        {["Si vendés…", "Cantidad", "Unidad", "Precio"].map((t) => <th key={t} className="px-3.5 py-2 font-semibold">{t}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {EJEMPLOS.map(([caso, cantidad, unidad, precio]) => (
                        <tr key={caso} className="border-t border-slate-200">
                          <td className="px-3.5 py-2">{caso}</td>
                          <td className="px-3.5 py-2">{cantidad}</td>
                          <td className="px-3.5 py-2 font-semibold">{unidad}</td>
                          <td className="px-3.5 py-2 text-slate-600">{precio}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <div className="flex-[1_1_300px] rounded-xl border border-green-200 bg-green-50 p-4 text-green-900">
              <p className="mb-2 text-[13px] font-bold">Qué hacés vos al dar de alta</p>
              <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[13px] leading-relaxed">
                <li>Escribí bien las presentaciones: <strong>Unidad</strong>, <strong>Cajita ×10</strong>, <strong>Caja ×120</strong>. La unidad SIN se completa sola desde ese nombre.</li>
                <li>Si es un libro impreso, elegí <strong>Libro</strong> en Nuevo producto.</li>
                <li>¿No sabés dónde va (una tinta, un juguete, un regalo)? Cargalo igual: queda con la regla por defecto y el admin lo revisa en esta pantalla.</li>
                <li>Nunca inventes un código. Si algo no calza, avisá al admin.</li>
              </ol>
            </div>
          </div>
        </div>
      </details>
    </section>
  );
}
