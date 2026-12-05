import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { asc, eq } from "drizzle-orm";
import { schema } from "../db/client";
import { auditar } from "../lib/audit";
import { claveTemporal, hashPassword, passwordValida } from "../lib/security";
import { DNI_RE } from "../lib/rules";
import { ipDe, requiereRol, requiereSesion, type AppEnv } from "../middleware/auth";
import type { Rol } from "../db/schema";

export const usuariosRoutes = new Hono<AppEnv>();
usuariosRoutes.use("*", requiereSesion, requiereRol("PROMOTORIA", "DIRECCION"));

/** Promotoría asigna cualquier rol; Dirección solo los roles operativos. */
const ROLES_QUE_ASIGNA: Record<string, Rol[]> = {
  PROMOTORIA: ["PROMOTORIA", "DIRECCION", "ADMINISTRACION", "DOCENTE", "SOPORTE"],
  DIRECCION: ["ADMINISTRACION", "DOCENTE", "SOPORTE"],
};
const rolSchema = z.enum(schema.rolEnum.enumValues);

const publico = (u: typeof schema.usuarios.$inferSelect) => ({
  id: u.id, dni: u.dni, nombres: u.nombres, email: u.email, rol: u.rol, activo: u.activo,
  bloqueado: !!u.bloqueadoHasta && u.bloqueadoHasta > new Date(), debeCambiarClave: u.debeCambiarClave, creadoEn: u.creadoEn,
});

usuariosRoutes.get("/", async (c) => {
  const filas = await c.get("db").select().from(schema.usuarios).orderBy(asc(schema.usuarios.nombres));
  return c.json({ filas: filas.map(publico), rolesAsignables: ROLES_QUE_ASIGNA[c.get("usuario").rol] });
});

usuariosRoutes.post("/", zValidator("json", z.object({
  dni: z.string().regex(DNI_RE), nombres: z.string().trim().min(5).max(120),
  email: z.string().email().optional().or(z.literal("")), rol: rolSchema, clave: z.string().optional(),
})), async (c) => {
  const db = c.get("db"); const yo = c.get("usuario"); const d = c.req.valid("json");
  if (!ROLES_QUE_ASIGNA[yo.rol].includes(d.rol)) return c.json({ error: "No puede asignar ese rol." }, 403);
  const [existe] = await db.select({ id: schema.usuarios.id }).from(schema.usuarios).where(eq(schema.usuarios.dni, d.dni)).limit(1);
  if (existe) return c.json({ error: "Ya existe un usuario con ese DNI." }, 409);
  let docenteId: number | null = null;
  if (d.rol === "DOCENTE") {
    const [doc] = await db.select().from(schema.docentes).where(eq(schema.docentes.dni, d.dni)).limit(1);
    docenteId = doc?.id ?? (await db.insert(schema.docentes).values({ dni: d.dni, nombres: d.nombres.toUpperCase(), email: d.email || null }).returning({ id: schema.docentes.id }))[0].id;
  }
  if (d.clave && !passwordValida(d.clave)) return c.json({ error: "La clave debe tener al menos 8 caracteres con letras y números." }, 400);
  const temporal = d.clave || claveTemporal();
  const [u] = await db.insert(schema.usuarios).values({
    dni: d.dni, nombres: d.nombres.toUpperCase(), email: d.email || null, rol: d.rol, docenteId, passwordHash: await hashPassword(temporal), debeCambiarClave: true,
  }).returning();
  await auditar(db, { usuarioId: yo.id, usuarioDni: yo.dni, accion: "USUARIO_CREAR", entidad: "usuario", entidadId: u.id, detalle: { rol: u.rol }, ip: ipDe(c) });
  return c.json({ usuario: publico(u), claveTemporal: temporal }, 201);
});

usuariosRoutes.patch("/:id", zValidator("json", z.object({
  dni: z.string().regex(DNI_RE).optional(), nombres: z.string().trim().min(5).max(120).optional(), email: z.string().email().nullable().optional().or(z.literal("")),
  rol: rolSchema.optional(), activo: z.boolean().optional(),
})), async (c) => {
  const db = c.get("db"); const yo = c.get("usuario"); const id = Number(c.req.param("id")); const d = c.req.valid("json");
  const [u] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.id, id)).limit(1);
  if (!u) return c.json({ error: "Usuario no encontrado." }, 404);
  const asignables = ROLES_QUE_ASIGNA[yo.rol];
  if (!asignables.includes(u.rol)) return c.json({ error: "No puede modificar a este usuario." }, 403);
  if (d.rol && !asignables.includes(d.rol)) return c.json({ error: "No puede asignar ese rol." }, 403);
  if (id === yo.id && ((d.rol && d.rol !== u.rol) || d.activo === false)) return c.json({ error: "No puede cambiar su propio rol ni desactivarse." }, 400);
  if (d.dni && d.dni !== u.dni) {
    if (id === yo.id) return c.json({ error: "No puede cambiar su propio DNI." }, 400);
    const [dup] = await db.select({ id: schema.usuarios.id }).from(schema.usuarios).where(eq(schema.usuarios.dni, d.dni)).limit(1);
    if (dup) return c.json({ error: "Ya existe un usuario con ese DNI." }, 409);
    const [docDup] = await db.select({ id: schema.docentes.id }).from(schema.docentes).where(eq(schema.docentes.dni, d.dni)).limit(1);
    if (docDup && docDup.id !== u.docenteId) return c.json({ error: "Ya existe un docente registrado con ese DNI." }, 409);
  }
  const cambios: Partial<typeof schema.usuarios.$inferInsert> = {};
  if (d.dni && d.dni !== u.dni) cambios.dni = d.dni;
  if (d.nombres) cambios.nombres = d.nombres.toUpperCase();
  if (d.email !== undefined) cambios.email = d.email || null;
  if (d.rol) {
    cambios.rol = d.rol;
    if (d.rol === "DOCENTE" && !u.docenteId) {
      const [doc] = await db.select().from(schema.docentes).where(eq(schema.docentes.dni, u.dni)).limit(1);
      cambios.docenteId = doc?.id ?? (await db.insert(schema.docentes).values({ dni: u.dni, nombres: u.nombres }).returning({ id: schema.docentes.id }))[0].id;
    }
  }
  if (d.activo !== undefined) cambios.activo = d.activo;
  if (!Object.keys(cambios).length) return c.json({ error: "No hay cambios para guardar." }, 400);
  const [n] = await db.update(schema.usuarios).set(cambios).where(eq(schema.usuarios.id, id)).returning();
  // El docente vinculado mantiene los mismos datos que su usuario.
  const docId = cambios.docenteId ?? u.docenteId;
  if (docId && (cambios.dni || cambios.nombres || cambios.email !== undefined)) {
    const sync: Partial<typeof schema.docentes.$inferInsert> = {};
    if (cambios.dni) sync.dni = cambios.dni;
    if (cambios.nombres) sync.nombres = cambios.nombres;
    if (cambios.email !== undefined) sync.email = cambios.email;
    await db.update(schema.docentes).set(sync).where(eq(schema.docentes.id, docId));
  }
  await auditar(db, { usuarioId: yo.id, usuarioDni: yo.dni, accion: d.rol && d.rol !== u.rol ? "USUARIO_CAMBIAR_ROL" : "USUARIO_EDITAR", entidad: "usuario", entidadId: id, detalle: { antes: { dni: u.dni, nombres: u.nombres, email: u.email, rol: u.rol, activo: u.activo }, despues: { dni: n.dni, nombres: n.nombres, email: n.email, rol: n.rol, activo: n.activo } }, ip: ipDe(c) });
  return c.json({ usuario: publico(n) });
});

/** Restablece la clave: genera una temporal que se muestra una sola vez (reemplaza la recuperación por correo). */
usuariosRoutes.post("/:id/restablecer", zValidator("json", z.object({ clave: z.string().optional() }).default({})), async (c) => {
  const db = c.get("db"); const yo = c.get("usuario"); const id = Number(c.req.param("id"));
  const [u] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.id, id)).limit(1);
  if (!u) return c.json({ error: "Usuario no encontrado." }, 404);
  if (!ROLES_QUE_ASIGNA[yo.rol].includes(u.rol)) return c.json({ error: "No puede modificar a este usuario." }, 403);
  const pedida = c.req.valid("json").clave;
  if (pedida && !passwordValida(pedida)) return c.json({ error: "La clave debe tener al menos 8 caracteres con letras y números." }, 400);
  const temporal = pedida || claveTemporal();
  if (!passwordValida(temporal)) return c.json({ error: "No se pudo generar la clave." }, 500);
  await db.update(schema.usuarios).set({ passwordHash: await hashPassword(temporal), intentosFallidos: 0, bloqueadoHasta: null, debeCambiarClave: true }).where(eq(schema.usuarios.id, id));
  await auditar(db, { usuarioId: yo.id, usuarioDni: yo.dni, accion: "USUARIO_RESTABLECER_CLAVE", entidad: "usuario", entidadId: id, ip: ipDe(c) });
  return c.json({ claveTemporal: temporal });
});
