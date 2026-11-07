import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { desc } from "drizzle-orm";
import { schema } from "../db/client";
import { auditar } from "../lib/audit";
import { cargarHistorico } from "../lib/migracion";
import { ipDe, requiereRol, requiereSesion, type AppEnv } from "../middleware/auth";

export const migracion = new Hono<AppEnv>();
migracion.use("*", requiereSesion, requiereRol("PROMOTORIA", "DIRECCION", "SOPORTE"));

const fila = z.object({
  dni: z.union([z.string(), z.number()]).transform(String).optional(), apellidosNombres: z.string().optional(),
  fechaNacimiento: z.string().optional(), anio: z.union([z.string(), z.number()]).optional(), grado: z.string().optional(),
  seccion: z.string().optional(), estado: z.string().optional(), apoderadoDni: z.union([z.string(), z.number()]).transform(String).optional(),
  apoderadoNombres: z.string().optional(), apoderadoCelular: z.string().optional(), parentesco: z.string().optional(),
});

/** REQ-23/24: simula o ejecuta la carga del histórico. `simular` es verdadero por defecto. */
migracion.post("/estudiantes", zValidator("json", z.object({
  fuente: z.string().min(3), simular: z.boolean().default(true), filas: z.array(fila).min(1).max(5000),
})), async (c) => {
  const u = c.get("usuario");
  const d = c.req.valid("json");
  const r = await cargarHistorico(c.get("db"), d.filas, { fuente: d.fuente, usuarioId: u.id, simular: d.simular });
  await auditar(c.get("db"), { usuarioId: u.id, usuarioDni: u.dni, accion: d.simular ? "MIGRACION_SIMULAR" : "MIGRACION_CARGAR", entidad: "lote_migracion", entidadId: "loteId" in r ? r.loteId : null, detalle: { fuente: d.fuente, leidas: r.leidas, cargadas: r.cargadas, rechazadas: r.rechazadas }, ip: ipDe(c) });
  return c.json(r);
});

migracion.get("/lotes", async (c) => c.json({ lotes: await c.get("db").select().from(schema.lotesMigracion).orderBy(desc(schema.lotesMigracion.id)).limit(50) }));
