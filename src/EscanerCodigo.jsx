import { useRef, useEffect, useState } from "react";

// Escáner de códigos reutilizable.
// BarcodeDetector nativo (Android/Chrome) con fallback a @zxing/browser (iOS/Safari).
// Extraído de ConteoApp para compartir el mismo comportamiento en todo el WMS.
// `incrustado`: solo la cámara, llenando a su contenedor (lee una vez; remontar para leer de nuevo).
export default function EscanerCodigo({ onDetect, onClose, incrustado = false, entradaManual = false }) {
  const videoRef = useRef(null);
  const entregar = useRef(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let stopped = false;
    let stream = null;
    let controles = null;
    let leido = false;
    const detectar = (valor) => {
      if (stopped || leido) return;
      leido = true;
      controles?.stop();
      onDetect(valor);
    };
    entregar.current = detectar;

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
        if (videoRef.current) videoRef.current.srcObject = stream;

        if (typeof BarcodeDetector !== "undefined") {
          const bd = new BarcodeDetector({ formats: ["ean_13", "ean_8", "code_128", "qr_code", "upc_a"] });
          const tick = async () => {
            if (stopped || leido) return;
            if (videoRef.current?.readyState === 4) {
              const results = await bd.detect(videoRef.current).catch(() => []);
              if (results.length) { detectar(results[0].rawValue); return; }
            }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        } else {
          const { BrowserMultiFormatReader } = await import("@zxing/browser");
          if (stopped) return;
          const reader = new BrowserMultiFormatReader();
          controles = await reader.decodeFromVideoElement(videoRef.current, (result) => {
            if (result) detectar(result.getText());
          });
          if (stopped || leido) controles.stop();
        }
      } catch {
        if (!stopped) setError("No se pudo acceder a la cámara. Verifica el permiso y abre Almacén con HTTPS en el celular.");
      }
    }
    start();
    return () => {
      stopped = true;
      entregar.current = null;
      stream?.getTracks().forEach((t) => t.stop());
      controles?.stop();
    };
  }, [onDetect]);

  if (incrustado) {
    return error
      ? <p className="absolute inset-x-6 top-4 text-center text-xs text-white/80">{error}</p>
      : <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 h-full w-full object-cover" />;
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 overflow-y-auto bg-black/80 p-4"
      role={entradaManual ? "dialog" : undefined} aria-label={entradaManual ? "Escáner de códigos" : undefined}
      onKeyDown={entradaManual ? e => { if (e.key === "Escape") onClose(); } : undefined}>
      {error
        ? <p className="px-6 text-center text-sm text-white">{error}</p>
        : <video ref={videoRef} autoPlay playsInline className="w-full max-w-sm rounded-lg" />}
      {entradaManual && <form className="flex w-full max-w-sm flex-col gap-2 rounded-xl bg-white p-4"
        onSubmit={e => {
          e.preventDefault();
          const codigo = new FormData(e.currentTarget).get("codigo").trim();
          if (codigo) entregar.current?.(codigo);
        }}>
        <label className="text-sm font-semibold" htmlFor="gemelo-codigo-manual">Código de la etiqueta</label>
        <div className="flex gap-2">
          <input id="gemelo-codigo-manual" name="codigo" required autoFocus autoComplete="off" spellCheck={false}
            placeholder="Ranura o código de barras" className="min-w-0 flex-1 rounded-lg border px-3 text-sm" />
          <button type="submit" className="min-h-10 rounded-lg bg-blue-700 px-3 text-sm font-semibold text-white">Abrir código</button>
        </div>
      </form>}
      <button onClick={onClose} className="rounded-full bg-white px-6 py-2 text-sm font-medium">
        Cerrar
      </button>
    </div>
  );
}
