import { useEffect } from "react";
import { AlertCircle, Check } from "lucide-react";
import CatalogDialog from "../CatalogDialog";

const TONOS = {
  neutro: "border-slate-300 bg-white text-slate-700 hover:border-blue-500 hover:text-blue-700",
  primario: "border-blue-600 bg-blue-600 text-white hover:bg-blue-700",
  naranja: "border-orange-600 bg-orange-600 text-white hover:bg-orange-700",
  rojo: "border-red-700 bg-red-700 text-white hover:bg-red-800",
  peligro: "border-red-200 bg-white text-red-700 hover:bg-red-50",
  activo: "border-slate-800 bg-slate-800 text-white",
};

export function Boton({ tono = "neutro", className = "", children, ...rest }) {
  return (
    <button type="button" {...rest}
      className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold transition-colors disabled:opacity-50 ${TONOS[tono]} ${className}`}>
      {children}
    </button>
  );
}

export const Rotulo = ({ children, className = "" }) => (
  <div className={`text-[11px] font-semibold uppercase tracking-wider text-slate-500 ${className}`}>{children}</div>
);

export const Dato = ({ titulo, valor, nota, naranja }) => (
  <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
    <div className="text-[11px] text-slate-500">{titulo}</div>
    <div className={`gemelo-numero text-2xl ${naranja ? "text-orange-700" : "text-slate-800"}`}>{valor}</div>
    {nota && <div className="text-[11px] text-slate-500">{nota}</div>}
  </div>
);

export function Aviso({ aviso, onCerrar }) {
  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(onCerrar, 4000);
    return () => clearTimeout(t);
  }, [aviso, onCerrar]);
  if (!aviso) return null;
  const error = aviso.tipo === "error";
  return (
    <div role={error ? "alert" : "status"}
      className={`gemelo-aparecer fixed bottom-4 left-4 right-4 z-50 flex items-center gap-2 rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg sm:left-auto ${error ? "bg-red-600" : "bg-emerald-600"}`}>
      {error ? <AlertCircle size={16} /> : <Check size={16} />}
      {aviso.texto}
    </div>
  );
}

export function Confirmar({ titulo, texto, accion, tono = "primario", cancelar = "Cancelar", onConfirmar, onCerrar }) {
  return (
    <CatalogDialog onClose={onCerrar} label={titulo} className="gemelo-dialogo !w-[min(440px,calc(100vw-32px))]">
      <div className="flex flex-col gap-4 p-5">
        <h2 className="text-base font-bold text-slate-800">{titulo}</h2>
        <p className="text-sm text-slate-600">{texto}</p>
        <div className="flex justify-end gap-2">
          <Boton onClick={onCerrar}>{cancelar}</Boton>
          <Boton tono={tono} onClick={() => { onCerrar(); onConfirmar(); }}>{accion}</Boton>
        </div>
      </div>
    </CatalogDialog>
  );
}
