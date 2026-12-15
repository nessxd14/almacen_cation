import { describe, expect, it, vi } from "vitest";
import { crearCacheProducto } from "./cacheProducto";

describe("caché de producto del gemelo", () => {
  it("comparte consultas, caduca y se invalida tras una operación", async () => {
    let tiempo = 0;
    const leer = vi.fn(async id => ({ id }));
    const cache = crearCacheProducto(leer, { vigencia: 100, ahora: () => tiempo });
    const [a, b] = await Promise.all([cache.obtener(1), cache.obtener(1)]);
    expect(a).toEqual({ id: 1 });
    expect(b).toBe(a);
    await cache.obtener(1);
    expect(leer).toHaveBeenCalledTimes(1);
    tiempo = 100;
    await cache.obtener(1);
    cache.limpiar();
    await cache.obtener(1);
    expect(leer).toHaveBeenCalledTimes(3);
  });

  it("no guarda errores ni recupera respuestas anteriores a la invalidación", async () => {
    let resolver;
    const leer = vi.fn().mockImplementationOnce(() => new Promise(resolve => { resolver = resolve; }))
      .mockRejectedValueOnce(new Error("sin conexión")).mockResolvedValueOnce("actualizado");
    const cache = crearCacheProducto(leer);
    const anterior = cache.obtener(1);
    await Promise.resolve();
    cache.limpiar();
    resolver("anterior");
    await anterior;
    await expect(cache.obtener(1)).rejects.toThrow("sin conexión");
    await expect(cache.obtener(1)).resolves.toBe("actualizado");
    expect(leer).toHaveBeenCalledTimes(3);
  });
});
