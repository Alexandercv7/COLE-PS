import { describe, expect, it } from "vitest";
import { crearApp } from "../src/app";
import { conectarNode, migrar } from "../src/db/node-client";
import { CARPETA_MIGRACIONES } from "../src/db/ruta";

describe("CORS entre la web (Pages) y la API (Workers)", () => {
  it("autoriza PATCH desde el origen configurado, porque la web lo usa para tutor, rol y estado", async () => {
    const conexion = await conectarNode();
    await migrar(conexion, CARPETA_MIGRACIONES);
    const app = crearApp(async () => conexion, { compartida: true });
    const env = { JWT_SECRET: "clave-de-pruebas-0123456789", ENVIRONMENT: "test", CORS_ORIGIN: "https://sgp-mps.pages.dev" };
    const res = await app.fetch(new Request("http://x/api/estructura/aulas/1", {
      method: "OPTIONS", headers: { origin: "https://sgp-mps.pages.dev", "access-control-request-method": "PATCH", "access-control-request-headers": "content-type,authorization" },
    }), env as never);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://sgp-mps.pages.dev");
    expect(res.headers.get("access-control-allow-methods")).toContain("PATCH");
    await conexion.cerrar();
  });
});
