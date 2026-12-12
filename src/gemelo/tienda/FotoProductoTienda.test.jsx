// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import FotoProductoTienda from "./FotoProductoTienda";

let root, host;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

it("carga miniatura diferida y abre el original sin activar la fila; cierra por botón, fuera y Escape", () => {
  const seleccionar = vi.fn();
  act(() => root.render(<div onClick={seleccionar}><FotoProductoTienda producto={{ nombre: "Resma", imagen_miniatura_url: "/mini.webp", imagen_url: "/original.jpg" }} /></div>));
  const foto = host.querySelector("button");
  expect(foto.style.minHeight).toBe("56px");
  expect(host.querySelector("img").getAttribute("loading")).toBe("lazy");
  expect(host.querySelector("img").getAttribute("src")).toBe("/mini.webp");
  for (const cierre of ["boton", "fuera", "escape"]) {
    foto.focus();
    act(() => foto.click());
    const dialog = document.querySelector("dialog");
    expect(dialog.querySelector("img").getAttribute("src")).toBe("/original.jpg");
    act(() => {
      if (cierre === "boton") dialog.querySelector("button").click();
      if (cierre === "fuera") dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: -10, clientY: -10 }));
      if (cierre === "escape") dialog.dispatchEvent(new Event("cancel", { bubbles: true, cancelable: true }));
    });
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(foto);
  }
  expect(seleccionar).not.toHaveBeenCalled();
});

it("muestra Sin foto cuando falta o falla la imagen", () => {
  act(() => root.render(<FotoProductoTienda producto={{ nombre: "Resma" }} />));
  expect(host.textContent).toBe("Sin foto");
  expect(host.querySelector("button")).toBeNull();
  act(() => root.render(<FotoProductoTienda producto={{ nombre: "Resma", imagen_url: "/rota.jpg" }} />));
  act(() => host.querySelector("img").dispatchEvent(new Event("error")));
  expect(host.textContent).toBe("Sin foto");
});
