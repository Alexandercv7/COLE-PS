import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { schema } from "../db/client";
import { auditar } from "../lib/audit";
import { ANIO_LECTIVO } from "../lib/rules";
import { ocupadasConfirmadas } from "../lib/ocupacion";
import { ipDe, requiereRol, requiereSesion, type AppEnv } from "../middleware/auth";

/** REQ-04: administración de grados, secciones y aulas. Solo Inicial y Primaria; nunca se borra, se desactiva. */
export const estructuraRoutes = new Hono<AppEnv>();
estructuraRoutes.use("*", requiereSesion, requiereRol("PROMOTORIA", "DIRECCION"));

const ORDEN_NIVEL: Record<string, number> = { Inicial: 0, Primaria: 1 };

estructuraRoutes.get("/", async (c) => {
  const db = c.get("db");
  const niveles = (await db.select().from(schema.niveles)).filter((n) => n.nombre in ORDEN_NIVEL).sort((a, b) => ORDEN_NIVEL[a.nombre] - ORDEN_NIVEL[b.nombre]);
  const grados = await db.select().from(schema.grados).orderBy(asc(schema.grados.orden));
  const aulas = await db.select({
    id: schema.aulas.id, codigo: schema.aulas.codigo, gradoId: schema.aulas.gradoId, seccion: schema.aulas.seccion,
    aforo: schema.aulas.aforo, reserva: schema.aulas.reservaLey32289, activo: schema.aulas.activo,
    docenteTutorId: schema.aulas.docenteTutorId, tutor: schema.docentes.nombres,
    ocupadas: sql<number>`(select count(*) from matriculas m where m.aula_id = ${schema.aulas.id} and m.anio = ${ANIO_LECTIVO} and m.estado = 'CONFIRMADA')::int`,
  }).from(schema.aulas).leftJoin(schema.docentes, eq(schema.docentes.id, schema.aulas.docenteTutorId)).orderBy(asc(schema.aulas.seccion));
  const docentes = await db.select({ id: schema.docentes.id, nombres: schema.docentes.nombres }).from(schema.docentes).orderBy(asc(schema.docentes.nombres));
  return c.json({
    anio: ANIO_LECTIVO, docentes,
    niveles: niveles.map((n) => ({
      id: n.id, nombre: n.nombre,
      grados: grados.filter((g) => g.nivelId === n.id).map((g) => ({ ...g, aulas: aulas.filter((a) => a.gradoId === g.id) })),
    })),
  });
});

const seccionSchema = z.string().trim().min(1).max(3).transform((s) => s.toUpperCase());
const codigoSchema = z.string().trim().regex(/^[A-Za-z0-9-]{2,8}$/, "El código debe tener de 2 a 8 letras o números.");
const aforoSchema = z.number().int().min(1).max(60);
const reservaSchema = z.number().int().min(0).max(10);

estructuraRoutes.post("/grados", zValidator("json", z.object({ nivelId: z.number().int(), nombre: z.string().trim().min(3).max(40) })), async (c) => {
  const db = c.get("db"); const yo = c.get("usuario"); const d = c.req.valid("json");
  const [n] = await db.select().from(schema.niveles).where(eq(schema.niveles.id, d.nivelId)).limit(1);
  if (!n || !(n.nombre in ORDEN_NIVEL)) return c.json({ error: "El colegio solo tiene los niveles Inicial y Primaria." }, 400);
  const [dup] = await db.select({ id: schema.grados.id }).from(schema.grados).where(and(eq(schema.grados.nivelId, d.nivelId), eq(schema.grados.nombre, d.nombre))).limit(1);
  if (dup) return c.json({ error: "Ya existe un grado con ese nombre en este nivel." }, 409);
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${schema.grados.orden}), 0)::int` }).from(schema.grados).where(eq(schema.grados.nivelId, d.nivelId));
  const [g] = await db.insert(schema.grados).values({ nivelId: d.nivelId, nombre: d.nombre, orden: max + 1 }).returning();
  await auditar(db, { usuarioId: yo.id, usuarioDni: yo.dni, accion: "ESTRUCTURA_GRADO_CREAR", entidad: "grado", entidadId: g.id, detalle: { nombre: g.nombre, nivel: n.nombre }, ip: ipDe(c) });
  return c.json({ grado: g }, 201);
});

estructuraRoutes.patch("/grados/:id", zValidator("json", z.object({ nombre: z.string().trim().min(3).max(40).optional(), activo: z.boolean().optional() })), async (c) => {
  const db = c.get("db"); const yo = c.get("usuario"); const id = Number(c.req.param("id")); const d = c.req.valid("json");
  const [g] = await db.select().from(schema.grados).where(eq(schema.grados.id, id)).limit(1);
  if (!g) return c.json({ error: "Grado no encontrado." }, 404);
  if (d.activo === false) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.aulas).where(and(eq(schema.aulas.gradoId, id), eq(schema.aulas.activo, true)));
    if (n > 0) return c.json({ error: "Desactive primero las aulas de este grado." }, 409);
  }
  if (d.nombre && d.nombre !== g.nombre) {
    const [dup] = await db.select({ id: schema.grados.id }).from(schema.grados).where(and(eq(schema.grados.nivelId, g.nivelId), eq(schema.grados.nombre, d.nombre), ne(schema.grados.id, id))).limit(1);
    if (dup) return c.json({ error: "Ya existe un grado con ese nombre en este nivel." }, 409);
  }
  const cambios: Partial<typeof schema.grados.$inferInsert> = {};
  if (d.nombre) cambios.nombre = d.nombre; if (d.activo !== undefined) cambios.activo = d.activo;
  if (!Object.keys(cambios).length) return c.json({ error: "No hay cambios para guardar." }, 400);
  const [n] = await db.update(schema.grados).set(cambios).where(eq(schema.grados.id, id)).returning();
  await auditar(db, { usuarioId: yo.id, usuarioDni: yo.dni, accion: "ESTRUCTURA_GRADO_EDITAR", entidad: "grado", entidadId: id, detalle: { antes: { nombre: g.nombre, activo: g.activo }, despues: { nombre: n.nombre, activo: n.activo } }, ip: ipDe(c) });
  return c.json({ grado: n });
});

async function validarTutor(db: any, docenteTutorId: number | null | undefined) {
  if (!docenteTutorId) return true;
  const [d] = await db.select({ id: schema.docentes.id }).from(schema.docentes).where(eq(schema.docentes.id, docenteTutorId)).limit(1);
  return !!d;
}

estructuraRoutes.post("/aulas", zValidator("json", z.object({
  gradoId: z.number().int(), seccion: seccionSchema, codigo: codigoSchema,
  aforo: aforoSchema.default(20), reserva: reservaSchema.default(2), docenteTutorId: z.number().int().nullable().optional(),
})), async (c) => {
  const db = c.get("db"); const yo = c.get("usuario"); const d = c.req.valid("json");
  if (d.reserva > d.aforo) return c.json({ error: "La reserva no puede superar el aforo." }, 400);
  const [g] = await db.select().from(schema.grados).where(eq(schema.grados.id, d.gradoId)).limit(1);
  if (!g || !g.activo) return c.json({ error: "El grado no existe o está desactivado." }, 400);
  const [cod] = await db.select({ id: schema.aulas.id }).from(schema.aulas).where(eq(schema.aulas.codigo, d.codigo)).limit(1);
  if (cod) return c.json({ error: `El código ${d.codigo} ya está en uso por otra aula.` }, 409);
  const [sec] = await db.select({ id: schema.aulas.id }).from(schema.aulas).where(and(eq(schema.aulas.gradoId, d.gradoId), eq(schema.aulas.seccion, d.seccion))).limit(1);
  if (sec) return c.json({ error: `La sección ${d.seccion} ya existe en este grado.` }, 409);
  if (!(await validarTutor(db, d.docenteTutorId))) return c.json({ error: "El docente tutor no existe." }, 400);
  const [a] = await db.insert(schema.aulas).values({ codigo: d.codigo, gradoId: d.gradoId, seccion: d.seccion, aforo: d.aforo, reservaLey32289: d.reserva, docenteTutorId: d.docenteTutorId ?? null }).returning();
  await auditar(db, { usuarioId: yo.id, usuarioDni: yo.dni, accion: "ESTRUCTURA_AULA_CREAR", entidad: "aula", entidadId: a.id, detalle: { codigo: a.codigo, grado: g.nombre, seccion: a.seccion, aforo: a.aforo }, ip: ipDe(c) });
  return c.json({ aula: a }, 201);
});

estructuraRoutes.patch("/aulas/:id", zValidator("json", z.object({
  codigo: codigoSchema.optional(), seccion: seccionSchema.optional(), aforo: aforoSchema.optional(), reserva: reservaSchema.optional(),
  docenteTutorId: z.number().int().nullable().optional(), activo: z.boolean().optional(),
})), async (c) => {
  const db = c.get("db"); const yo = c.get("usuario"); const id = Number(c.req.param("id")); const d = c.req.valid("json");
  const [a] = await db.select().from(schema.aulas).where(eq(schema.aulas.id, id)).limit(1);
  if (!a) return c.json({ error: "Aula no encontrada." }, 404);
  const ocupadas = await ocupadasConfirmadas(db, id, ANIO_LECTIVO);
  const aforo = d.aforo ?? a.aforo; const reserva = d.reserva ?? a.reservaLey32289;
  if (reserva > aforo) return c.json({ error: "La reserva no puede superar el aforo." }, 400);
  if ((d.aforo !== undefined) && aforo < ocupadas) return c.json({ error: `El aula ya tiene ${ocupadas} matrículas confirmadas; el aforo no puede ser menor.` }, 409);
  if (d.activo === false && ocupadas > 0) return c.json({ error: `No se puede desactivar: tiene ${ocupadas} matrículas confirmadas en ${ANIO_LECTIVO}.` }, 409);
  if (d.activo === true) {
    const [g] = await db.select().from(schema.grados).where(eq(schema.grados.id, a.gradoId)).limit(1);
    if (!g?.activo) return c.json({ error: "Active primero el grado de esta aula." }, 409);
  }
  if (d.codigo && d.codigo !== a.codigo) {
    const [x] = await db.select({ id: schema.aulas.id }).from(schema.aulas).where(and(eq(schema.aulas.codigo, d.codigo), ne(schema.aulas.id, id))).limit(1);
    if (x) return c.json({ error: `El código ${d.codigo} ya está en uso por otra aula.` }, 409);
  }
  if (d.seccion && d.seccion !== a.seccion) {
    const [x] = await db.select({ id: schema.aulas.id }).from(schema.aulas).where(and(eq(schema.aulas.gradoId, a.gradoId), eq(schema.aulas.seccion, d.seccion), ne(schema.aulas.id, id))).limit(1);
    if (x) return c.json({ error: `La sección ${d.seccion} ya existe en este grado.` }, 409);
  }
  if (d.docenteTutorId !== undefined && !(await validarTutor(db, d.docenteTutorId))) return c.json({ error: "El docente tutor no existe." }, 400);
  const cambios: Partial<typeof schema.aulas.$inferInsert> = {};
  if (d.codigo) cambios.codigo = d.codigo; if (d.seccion) cambios.seccion = d.seccion;
  if (d.aforo !== undefined) cambios.aforo = d.aforo; if (d.reserva !== undefined) cambios.reservaLey32289 = d.reserva;
  if (d.docenteTutorId !== undefined) cambios.docenteTutorId = d.docenteTutorId; if (d.activo !== undefined) cambios.activo = d.activo;
  if (!Object.keys(cambios).length) return c.json({ error: "No hay cambios para guardar." }, 400);
  const [n] = await db.update(schema.aulas).set(cambios).where(eq(schema.aulas.id, id)).returning();
  await auditar(db, { usuarioId: yo.id, usuarioDni: yo.dni, accion: "ESTRUCTURA_AULA_EDITAR", entidad: "aula", entidadId: id,
    detalle: { antes: { codigo: a.codigo, seccion: a.seccion, aforo: a.aforo, reserva: a.reservaLey32289, tutor: a.docenteTutorId, activo: a.activo }, despues: { codigo: n.codigo, seccion: n.seccion, aforo: n.aforo, reserva: n.reservaLey32289, tutor: n.docenteTutorId, activo: n.activo } }, ip: ipDe(c) });
  return c.json({ aula: n });
});
