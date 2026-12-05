import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, asc, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { schema } from "../db/client";
import { auditar } from "../lib/audit";
import { DNI_RE, ANIO_LECTIVO } from "../lib/rules";
import { GESTION, LECTURA_ESTUDIANTES, SOLO_DIRECCION, ipDe, requiereRol, requiereSesion, type AppEnv } from "../middleware/auth";

export const estudiantes = new Hono<AppEnv>();
estudiantes.use("*", requiereSesion);

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use el formato AAAA-MM-DD.");
const apoderadoSchema = z.object({
  dni: z.string().regex(DNI_RE, "El DNI debe tener 8 dígitos."),
  nombres: z.string().trim().min(3),
  celular: z.string().trim().regex(/^9\d{8}$/, "El celular debe tener 9 dígitos y empezar con 9.").optional().or(z.literal("")),
  email: z.string().email().optional().or(z.literal("")),
  parentesco: z.string().trim().min(3),
});
const estudianteSchema = z.object({
  dni: z.string().regex(DNI_RE, "El DNI debe tener 8 dígitos."),
  apellidosNombres: z.string().trim().min(5),
  fechaNacimiento: fecha,
  condicion: z.enum(schema.condicionEnum.enumValues),
  solicitaVacanteReservada: z.boolean().default(false),
  deuda2026: z.number().min(0).default(0),
  apoderado: apoderadoSchema,
});

const mayus = (s: string) => s.trim().replace(/\s+/g, " ").toUpperCase();

/** Listado con búsqueda y filtros (REQ-03). El docente solo ve los estudiantes de su aula. */
estudiantes.get("/", requiereRol(...LECTURA_ESTUDIANTES), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const q = c.req.query();
  const pagina = Math.max(1, Number(q.pagina ?? 1) || 1);
  const limite = Math.min(1000, Number(q.limite ?? 20) || 20);
  const m = schema.matriculas;
  const filtros = [
    eq(schema.estudiantes.activo, true),
    q.q ? or(ilike(schema.estudiantes.apellidosNombres, `%${q.q}%`), ilike(schema.estudiantes.dni, `${q.q}%`), ilike(schema.estudiantes.codigo, `%${q.q}%`)) : undefined,
    q.condicion ? eq(schema.estudiantes.condicion, q.condicion as never) : undefined,
    q.deuda === "1" && u.rol !== "DOCENTE" ? sql`${schema.estudiantes.deuda2026} > 0` : undefined,
    q.gradoId ? eq(schema.aulas.gradoId, Number(q.gradoId)) : undefined,
    q.aulaId ? eq(schema.aulas.id, Number(q.aulaId)) : undefined,
    u.rol === "DOCENTE" ? eq(schema.aulas.docenteTutorId, u.docenteId ?? -1) : undefined,
  ].filter(Boolean) as ReturnType<typeof eq>[];

  const base = db.select({
    id: schema.estudiantes.id, codigo: schema.estudiantes.codigo, dni: schema.estudiantes.dni,
    apellidosNombres: schema.estudiantes.apellidosNombres, condicion: schema.estudiantes.condicion,
    origen: schema.estudiantes.origen, deuda2026: schema.estudiantes.deuda2026,
    matriculaId: m.id, estadoMatricula: m.estado, aula: schema.aulas.codigo, grado: schema.grados.nombre,
    nivel: schema.niveles.nombre,
  }).from(schema.estudiantes)
    .leftJoin(m, and(eq(m.estudianteId, schema.estudiantes.id), eq(m.anio, ANIO_LECTIVO), ne(m.estado, "ANULADA")))
    .leftJoin(schema.aulas, eq(schema.aulas.id, m.aulaId))
    .leftJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId))
    .leftJoin(schema.niveles, eq(schema.niveles.id, schema.grados.nivelId))
    .where(and(...filtros));

  const filas = await base.orderBy(asc(schema.estudiantes.apellidosNombres)).limit(limite).offset((pagina - 1) * limite);
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(schema.estudiantes)
    .leftJoin(m, and(eq(m.estudianteId, schema.estudiantes.id), eq(m.anio, ANIO_LECTIVO), ne(m.estado, "ANULADA")))
    .leftJoin(schema.aulas, eq(schema.aulas.id, m.aulaId))
    .where(and(...filtros));
  // El Docente consulta la nómina, no la situación de pagos.
  const salida = u.rol === "DOCENTE" ? filas.map(({ deuda2026: _d, ...f }) => f) : filas;
  return c.json({ total, pagina, limite, filas: salida });
});

estudiantes.get("/:id", requiereRol(...LECTURA_ESTUDIANTES), async (c) => {
  const db = c.get("db");
  const id = Number(c.req.param("id"));
  const [e] = await db.select().from(schema.estudiantes).where(eq(schema.estudiantes.id, id)).limit(1);
  if (!e) return c.json({ error: "Estudiante no encontrado." }, 404);
  const u = c.get("usuario");
  if (u.rol === "DOCENTE") {
    const [propio] = await db.select({ id: schema.matriculas.id }).from(schema.matriculas)
      .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
      .where(and(eq(schema.matriculas.estudianteId, id), eq(schema.matriculas.anio, ANIO_LECTIVO), ne(schema.matriculas.estado, "ANULADA"),
        eq(schema.aulas.docenteTutorId, u.docenteId ?? -1))).limit(1);
    if (!propio) return c.json({ error: "No tiene permiso para esta operación." }, 403);
  }
  const apoderados = await db.select({
    id: schema.apoderados.id, dni: schema.apoderados.dni, nombres: schema.apoderados.nombres,
    celular: schema.apoderados.celular, email: schema.apoderados.email,
    parentesco: schema.estudianteApoderados.parentesco, principal: schema.estudianteApoderados.principal,
  }).from(schema.estudianteApoderados).innerJoin(schema.apoderados, eq(schema.apoderados.id, schema.estudianteApoderados.apoderadoId))
    .where(eq(schema.estudianteApoderados.estudianteId, id));
  const matriculas = await db.select({
    id: schema.matriculas.id, anio: schema.matriculas.anio, estado: schema.matriculas.estado, tipo: schema.matriculas.tipo,
    aula: schema.aulas.codigo, grado: schema.grados.nombre, vacanteReservada: schema.matriculas.vacanteReservada,
  }).from(schema.matriculas).innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId))
    .where(eq(schema.matriculas.estudianteId, id)).orderBy(desc(schema.matriculas.anio), desc(schema.matriculas.id));
  const historial = await db.select().from(schema.historialAcademico).where(eq(schema.historialAcademico.estudianteId, id)).orderBy(desc(schema.historialAcademico.anio));
  const { deuda2026: _deuda, ...sinDeuda } = e;
  return c.json({ ...(u.rol === "DOCENTE" ? sinDeuda : e), apoderados, matriculas, historial });
});

async function guardarApoderado(db: Parameters<typeof auditar>[0], estudianteId: number, a: z.infer<typeof apoderadoSchema>) {
  const datos = { dni: a.dni, nombres: mayus(a.nombres), celular: a.celular || null, email: a.email || null };
  const [ex] = await db.select().from(schema.apoderados).where(eq(schema.apoderados.dni, a.dni)).limit(1);
  const apoderadoId = ex
    ? (await db.update(schema.apoderados).set(datos).where(eq(schema.apoderados.id, ex.id)).returning({ id: schema.apoderados.id }))[0]!.id
    : (await db.insert(schema.apoderados).values(datos).returning({ id: schema.apoderados.id }))[0]!.id;
  await db.delete(schema.estudianteApoderados).where(eq(schema.estudianteApoderados.estudianteId, estudianteId));
  await db.insert(schema.estudianteApoderados).values({ estudianteId, apoderadoId, parentesco: a.parentesco, principal: true });
}

/** Registro de estudiante con apoderado (REQ-03). DNI único. */
estudiantes.post("/", requiereRol(...GESTION), zValidator("json", estudianteSchema), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const d = c.req.valid("json");
  const [dup] = await db.select({ id: schema.estudiantes.id }).from(schema.estudiantes).where(eq(schema.estudiantes.dni, d.dni)).limit(1);
  if (dup) return c.json({ error: "Ya existe un estudiante con ese DNI.", campo: "dni" }, 409);

  const nuevo = await db.transaction(async (tx) => {
    const [ins] = await tx.insert(schema.estudiantes).values({
      codigo: `TMP-${crypto.randomUUID()}`, dni: d.dni, apellidosNombres: mayus(d.apellidosNombres),
      fechaNacimiento: d.fechaNacimiento, condicion: d.condicion,
      solicitaVacanteReservada: d.solicitaVacanteReservada, deuda2026: d.deuda2026.toFixed(2),
    }).returning({ id: schema.estudiantes.id });
    const codigo = `E${ANIO_LECTIVO}-${String(ins!.id).padStart(4, "0")}`;
    await tx.update(schema.estudiantes).set({ codigo }).where(eq(schema.estudiantes.id, ins!.id));
    await guardarApoderado(tx as never, ins!.id, d.apoderado);
    return { id: ins!.id, codigo };
  });
  await auditar(db, { usuarioId: u.id, usuarioDni: u.dni, accion: "ESTUDIANTE_CREAR", entidad: "estudiante", entidadId: nuevo.id, detalle: { dni: d.dni, condicion: d.condicion }, ip: ipDe(c) });
  return c.json(nuevo, 201);
});

estudiantes.put("/:id", requiereRol(...GESTION), zValidator("json", estudianteSchema), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const id = Number(c.req.param("id"));
  const d = c.req.valid("json");
  const [ex] = await db.select().from(schema.estudiantes).where(eq(schema.estudiantes.id, id)).limit(1);
  if (!ex) return c.json({ error: "Estudiante no encontrado." }, 404);
  const [dup] = await db.select({ id: schema.estudiantes.id }).from(schema.estudiantes).where(and(eq(schema.estudiantes.dni, d.dni), ne(schema.estudiantes.id, id))).limit(1);
  if (dup) return c.json({ error: "Ya existe otro estudiante con ese DNI.", campo: "dni" }, 409);
  await db.transaction(async (tx) => {
    await tx.update(schema.estudiantes).set({
      dni: d.dni, apellidosNombres: mayus(d.apellidosNombres), fechaNacimiento: d.fechaNacimiento,
      condicion: d.condicion, solicitaVacanteReservada: d.solicitaVacanteReservada,
      deuda2026: d.deuda2026.toFixed(2), actualizadoEn: new Date(),
    }).where(eq(schema.estudiantes.id, id));
    await guardarApoderado(tx as never, id, d.apoderado);
  });
  await auditar(db, { usuarioId: u.id, usuarioDni: u.dni, accion: "ESTUDIANTE_ACTUALIZAR", entidad: "estudiante", entidadId: id, ip: ipDe(c) });
  return c.json({ id });
});

/** Baja lógica: no se elimina información académica ni de pagos. */
estudiantes.delete("/:id", requiereRol(...SOLO_DIRECCION), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const id = Number(c.req.param("id"));
  const [vig] = await db.select({ id: schema.matriculas.id }).from(schema.matriculas)
    .where(and(eq(schema.matriculas.estudianteId, id), eq(schema.matriculas.estado, "CONFIRMADA"))).limit(1);
  if (vig) return c.json({ error: "No se puede dar de baja: tiene una matrícula confirmada. Anule la matrícula primero." }, 409);
  await db.update(schema.estudiantes).set({ activo: false, actualizadoEn: new Date() }).where(eq(schema.estudiantes.id, id));
  await auditar(db, { usuarioId: u.id, usuarioDni: u.dni, accion: "ESTUDIANTE_BAJA", entidad: "estudiante", entidadId: id, ip: ipDe(c) });
  return c.json({ id });
});
