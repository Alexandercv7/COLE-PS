import { Hono } from "hono";
import { and, desc, eq, gte, ilike, lte, sql } from "drizzle-orm";
import { schema } from "../db/client";
import { requiereRol, requiereSesion, type AppEnv } from "../middleware/auth";

export const auditoriaRoutes = new Hono<AppEnv>();
auditoriaRoutes.use("*", requiereSesion, requiereRol("PROMOTORIA", "DIRECCION", "SOPORTE"));

/** REQ-02: consulta de la bitácora con filtros por usuario, acción y fechas. */
auditoriaRoutes.get("/", async (c) => {
  const q = c.req.query();
  const filtros = [
    q.usuario ? ilike(schema.auditoria.usuarioDni, `%${q.usuario}%`) : undefined,
    q.accion ? eq(schema.auditoria.accion, q.accion) : undefined,
    q.resultado ? eq(schema.auditoria.resultado, q.resultado) : undefined,
    q.desde ? gte(schema.auditoria.fecha, new Date(q.desde)) : undefined,
    q.hasta ? lte(schema.auditoria.fecha, new Date(`${q.hasta}T23:59:59-05:00`)) : undefined,
  ].filter(Boolean) as ReturnType<typeof eq>[];
  const limite = Math.min(Number(q.limite ?? 100) || 100, 500);
  const where = filtros.length ? and(...filtros) : undefined;
  const filas = await c.get("db").select().from(schema.auditoria).where(where).orderBy(desc(schema.auditoria.fecha), desc(schema.auditoria.id)).limit(limite);
  const [{ total }] = await c.get("db").select({ total: sql<number>`count(*)::int` }).from(schema.auditoria).where(where);
  return c.json({ total, filas });
});
