// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import ImagenProducto from "./ImagenProducto";

it("utiliza la miniatura, recurre al original si falla y permite ampliarlo", () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    act(() => root.render(<ImagenProducto url="/mini.webp" urlRespaldo="/original.jpg" urlCompleta="/original.jpg" nombre="Caja" ampliable />));
    expect(host.querySelector("img").getAttribute("src")).toBe("/mini.webp");
    act(() => host.querySelector("img").dispatchEvent(new Event("error")));
    expect(host.querySelector("img").getAttribute("src")).toBe("/original.jpg");
    act(() => host.querySelector("button").click());
    expect(document.querySelector("dialog img").getAttribute("src")).toBe("/original.jpg");
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
