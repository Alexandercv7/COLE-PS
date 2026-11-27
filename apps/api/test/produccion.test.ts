import { describe, expect, it } from "vitest";
import { crearApp } from "../src/app";
import { schema } from "../src/db/client";
import { conectarNode, migrar } from "../src/db/node-client";
import { CARPETA_MIGRACIONES } from "../src/db/ruta";
import { sembrarProduccion, USUARIOS_PRODUCCION } from "../src/db/seed";
import { passwordValida } from "../src/lib/security";

describe("carga inicial de producción (aplicación en cero)", () => {
  it("crea solo estructura y equipo, con claves temporales aleatorias y sin datos de demostración", async () => {
    const conexion = await conectarNode();
    await migrar(conexion, CARPETA_MIGRACIONES);
    const primera = await sembrarProduccion(conexion.db);

    expect(primera).toHaveLength(USUARIOS_PRODUCCION.length);
    const claves = primera.map((u) => u.clave!);
    expect(new Set(claves).size).toBe(claves.length); // todas distintas
    claves.forEach((k) => expect(passwordValida(k)).toBe(true));
    expect(claves).not.toContain("Demo2027!");

    const usuarios = await conexion.db.select().from(schema.usuarios);
    expect(usuarios.map((u) => u.dni).sort()).toEqual(USUARIOS_PRODUCCION.map((u) => u.dni).sort());
    expect(usuarios.every((u) => u.debeCambiarClave)).toBe(true);
    expect(await conexion.db.select().from(schema.estudiantes)).toHaveLength(0);
    expect(await conexion.db.select().from(schema.matriculas)).toHaveLength(0);
    expect(await conexion.db.select().from(schema.cuotas)).toHaveLength(0);
    expect((await conexion.db.select().from(schema.docentes)).map((d) => d.nombres)).toEqual(["SOTO GÓMEZ, WILLY"]);
    expect((await conexion.db.select().from(schema.aulas)).length).toBeGreaterThan(0);

    // La clave temporal permite ingresar y obliga a cambiarla.
    const app = crearApp(async () => conexion, { compartida: true });
    const u = primera[0]!;
    const res = await app.fetch(new Request("http://x/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dni: u.dni, password: u.clave, rol: u.rol }) }), { JWT_SECRET: "clave-de-pruebas-0123456789", ENVIRONMENT: "production" });
    const cuerpo = (await res.json()) as any;
    expect(res.status).toBe(200);
    expect(cuerpo.debeCambiarClave).toBe(true);

    // Idempotente: una segunda ejecución no cambia claves ni duplica usuarios.
    const segunda = await sembrarProduccion(conexion.db);
    expect(segunda.every((x) => x.clave === null)).toBe(true);
    expect(await conexion.db.select().from(schema.usuarios)).toHaveLength(USUARIOS_PRODUCCION.length);
  });
});
