import { useState } from "react";
import { Warehouse } from "lucide-react";
import { Boton, Rotulo } from "./ui";
import { plural } from "../lib/gemelo";

export default function BarraAlmacenes({ almacenes, zonaId, porUbicar, esAdmin, ocupado, onElegir, onCrear, onPorUbicar }) {
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState("");
  const cerrar = () => { setCreando(false); setNombre(""); };

  async function crear(e) {
    e.preventDefault();
    if (!nombre.trim()) return;
    if (await onCrear(nombre.trim())) cerrar();
  }

  return (
    <nav className="gemelo-panel flex flex-wrap items-center gap-x-3 gap-y-2 p-3" aria-label="Almacenes">
      <Rotulo>Almacén</Rotulo>
      <div className="flex min-w-0 flex-1 basis-80 flex-wrap items-center gap-1.5">
        {almacenes.map((a) => {
          const activo = a.id === zonaId;
          return (
            <button key={a.id} type="button" onClick={() => onElegir(a.id)} aria-pressed={activo}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl border py-1 pl-1.5 pr-3 text-[13px] font-semibold transition-colors ${activo ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-blue-500"}`}>
              <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${activo ? "bg-white/15" : "bg-slate-100"}`}>
                <Warehouse size={17} aria-hidden="true" />
              </span>
              <span className="flex flex-col items-start leading-tight">
                <span>{a.codigo}</span>
                <span className="text-[11px] font-medium opacity-75">{plural(a.muebles, "mueble", "muebles")}</span>
              </span>
              {a.estado === "borrado_pendiente" && (
                <span className="gemelo-punto !static" title="Borrado pendiente de aprobación" />
              )}
            </button>
          );
        })}
        {esAdmin && !creando && <Boton onClick={() => setCreando(true)}>+ Nuevo almacén</Boton>}
        {esAdmin && creando && (
          <form className="gemelo-aparecer flex flex-wrap items-center gap-1.5" onSubmit={crear}>
            <input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40}
              aria-label="Nombre del almacén nuevo" placeholder="Nombre (ej. DEPÓSITO 2)"
              className="h-10 w-52 rounded-lg border px-3 text-[13px]" />
            <Boton tono="primario" type="submit" disabled={ocupado || !nombre.trim()}>Crear</Boton>
            <Boton onClick={cerrar}>Cancelar</Boton>
          </form>
        )}
      </div>
      <button type="button" onClick={onPorUbicar}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-orange-50 px-3 text-xs font-semibold text-orange-800 hover:bg-orange-100">
        Por ubicar: {plural(porUbicar, "caja", "cajas")}
      </button>
    </nav>
  );
}
