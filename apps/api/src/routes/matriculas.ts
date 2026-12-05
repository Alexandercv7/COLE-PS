import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, desc, eq, ne } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import { auditar } from "../lib/audit";
import { fechaSistema } from "../lib/env";
import { ocupacionDeAula } from "../lib/ocupacion";
import {
  ANIO_LECTIVO, DOCUMENTOS, NOMBRE_DOCUMENTO, documentosObligatorios, evaluarConfirmacion,
  generarEstadoCuenta, totalEstadoCuenta, totalPensiones,
} from "../lib/rules";
import type { Documento } from "../db/schema";
import { GESTION, LECTURA_FINANZAS, SOLO_DIRECCION, ipDe, requiereRol, requiereSesion, type AppEnv } from "../middleware/auth";

export const matriculas = new Hono<AppEnv>();
matriculas.use("*", requiereSesion);

async function cargar(db: Pick<Db, "select">, id: number) {
  const [m] = await db.select().from(schema.matriculas).where(eq(schema.matriculas.id, id)).limit(1);
  if (!m) return null;
  const [e] = await db.select().from(schema.estudiantes).where(eq(schema.estudiantes.id, m.estudianteId)).limit(1);
  const docs = await db.select().from(schema.matriculaDocumentos).where(eq(schema.matriculaDocumentos.matriculaId, id));
  const presentes: Partial<Record<Documento, boolean>> = {};
  for (const d of docs) presentes[d.documento] = d.presente;
  return { m, e: e!, presentes };
}

async function evaluar(db: Pick<Db, "select">, id: number, fecha: string) {
  const datos = await cargar(db, id);
  if (!datos) return null;
  const { m, e, presentes } = datos;
  const ocupacion = (await ocupacionDeAula(db, m.aulaId, m.anio))!;
  const ctx = { condicion: e.condicion, procedeOtraIe: m.procedeOtraIe, solicitaVacanteReservada: e.solicitaVacanteReservada };
  const ev = evaluarConfirmacion({ ...ctx, fecha, documentosPresentes: presentes, deuda2026: Number(e.deuda2026), ocupacion });
  const obligatorios = new Set(documentosObligatorios(ctx));
  return {
    ...datos, ...ev,
    checklist: DOCUMENTOS.map((d) => ({ documento: d, nombre: NOMBRE_DOCUMENTO[d], obligatorio: obligatorios.has(d), presente: !!presentes[d] })),
  };
}

matriculas.get("/", requiereRol(...LECTURA_FINANZAS), async (c) => {
  const q = c.req.query();
  const filas = await c.get("db").select({
    id: schema.matriculas.id, estado: schema.matriculas.estado, tipo: schema.matriculas.tipo,
    fechaConfirmacion: schema.matriculas.fechaConfirmacion, vacanteReservada: schema.matriculas.vacanteReservada,
    estudiante: schema.estudiantes.apellidosNombres, dni: schema.estudiantes.dni, condicion: schema.estudiantes.condicion,
    aula: schema.aulas.codigo, grado: schema.grados.nombre,
  }).from(schema.matriculas)
    .innerJoin(schema.estudiantes, eq(schema.estudiantes.id, schema.matriculas.estudianteId))
    .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId))
    .where(and(eq(schema.matriculas.anio, ANIO_LECTIVO),
      q.estado ? eq(schema.matriculas.estado, q.estado as never) : undefined,
      q.aulaId ? eq(schema.matriculas.aulaId, Number(q.aulaId)) : undefined))
    .orderBy(desc(schema.matriculas.id)).limit(200);
  return c.json({ filas });
});

/** REQ-05: abre la matrícula en borrador con el checklist documental. */
matriculas.post("/", requiereRol(...GESTION), zValidator("json", z.object({
  estudianteId: z.number().int(), aulaId: z.number().int(), procedeOtraIe: z.boolean().default(false),
})), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const d = c.req.valid("json");
  const [e] = await db.select().from(schema.estudiantes).where(eq(schema.estudiantes.id, d.estudianteId)).limit(1);
  if (!e || !e.activo) return c.json({ error: "Estudiante no encontrado." }, 404);
  const [aula] = await db.select().from(schema.aulas).where(eq(schema.aulas.id, d.aulaId)).limit(1);
  if (!aula) return c.json({ error: "Aula no encontrada." }, 404);
  if (!aula.activo) return c.json({ error: "El aula está desactivada y no admite matrículas nuevas." }, 409);
  const [vig] = await db.select({ id: schema.matriculas.id }).from(schema.matriculas).where(and(
    eq(schema.matriculas.estudianteId, d.estudianteId), eq(schema.matriculas.anio, ANIO_LECTIVO), ne(schema.matriculas.estado, "ANULADA"))).limit(1);
  if (vig) return c.json({ error: "El estudiante ya tiene una matrícula vigente para 2027.", matriculaId: vig.id }, 409);

  const id = await db.transaction(async (tx) => {
    const [m] = await tx.insert(schema.matriculas).values({
      estudianteId: d.estudianteId, anio: ANIO_LECTIVO, aulaId: d.aulaId, procedeOtraIe: d.procedeOtraIe, creadoPor: u.id,
    }).returning({ id: schema.matriculas.id });
    await tx.insert(schema.matriculaDocumentos).values(DOCUMENTOS.map((documento) => ({ matriculaId: m!.id, documento, presente: false })));
    return m!.id;
  });
  await auditar(db, { usuarioId: u.id, usuarioDni: u.dni, accion: "MATRICULA_CREAR", entidad: "matricula", entidadId: id, ip: ipDe(c) });
  return c.json({ id }, 201);
});

matriculas.get("/:id", requiereRol(...LECTURA_FINANZAS), async (c) => {
  const r = await evaluar(c.get("db"), Number(c.req.param("id")), fechaSistema(c.env));
  if (!r) return c.json({ error: "Matrícula no encontrada." }, 404);
  const cuotas = await c.get("db").select().from(schema.cuotas).where(eq(schema.cuotas.matriculaId, r.m.id));
  return c.json({
    matricula: r.m, estudiante: r.e, checklist: r.checklist, bloqueos: r.bloqueos, tipoPrevisto: r.tipo,
    puedeConfirmar: r.m.estado === "BORRADOR" && r.bloqueos.length === 0, cuotas: r.m.estado === "CONFIRMADA" ? cuotas : [],
  });
});

/** Marca los documentos presentes y el origen (otra I.E.). */
matriculas.put("/:id/documentos", requiereRol(...GESTION), zValidator("json", z.object({
  documentos: z.record(z.enum(schema.documentoEnum.enumValues), z.boolean()),
  procedeOtraIe: z.boolean().optional(),
})), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const id = Number(c.req.param("id"));
  const datos = await cargar(db, id);
  if (!datos) return c.json({ error: "Matrícula no encontrada." }, 404);
  if (datos.m.estado !== "BORRADOR") return c.json({ error: "Solo se edita el checklist de matrículas en borrador." }, 409);
  const { documentos, procedeOtraIe } = c.req.valid("json");
  await db.transaction(async (tx) => {
    for (const [documento, presente] of Object.entries(documentos)) {
      await tx.update(schema.matriculaDocumentos).set({ presente })
        .where(and(eq(schema.matriculaDocumentos.matriculaId, id), eq(schema.matriculaDocumentos.documento, documento as Documento)));
    }
    if (procedeOtraIe !== undefined) await tx.update(schema.matriculas).set({ procedeOtraIe }).where(eq(schema.matriculas.id, id));
  });
  await auditar(db, { usuarioId: u.id, usuarioDni: u.dni, accion: "MATRICULA_CHECKLIST", entidad: "matricula", entidadId: id, detalle: documentos, ip: ipDe(c) });
  const r = await evaluar(db, id, fechaSistema(c.env));
  return c.json({ checklist: r!.checklist, bloqueos: r!.bloqueos });
});

/** Confirma: valida plazo, documentos, deuda 2026 y aforo; genera el estado de cuenta (REQ-05, 06, 07). */
matriculas.post("/:id/confirmar", requiereRol(...GESTION), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const id = Number(c.req.param("id"));
  const fecha = fechaSistema(c.env);
  const r = await evaluar(db, id, fecha);
  if (!r) return c.json({ error: "Matrícula no encontrada." }, 404);
  if (r.m.estado !== "BORRADOR") return c.json({ error: "La matrícula ya no está en borrador." }, 409);
  if (r.bloqueos.length || !r.tipo) {
    await db.update(schema.matriculas).set({ motivoBloqueo: r.bloqueos.map((b) => b.codigo).join(",") }).where(eq(schema.matriculas.id, id));
    await auditar(db, { usuarioId: u.id, usuarioDni: u.dni, accion: "MATRICULA_CONFIRMAR", entidad: "matricula", entidadId: id, resultado: "DENEGADO", detalle: r.bloqueos, ip: ipDe(c) });
    return c.json({ error: "No se puede confirmar la matrícula.", bloqueos: r.bloqueos }, 409);
  }
  const tipo = r.tipo;
  try {
    await db.transaction(async (tx) => {
      await tx.update(schema.matriculas).set({
        estado: "CONFIRMADA", tipo, vacanteReservada: r.vacanteReservada, fechaConfirmacion: fecha, motivoBloqueo: null,
      }).where(eq(schema.matriculas.id, id)); // el trigger valida el aforo con bloqueo de fila
      await tx.insert(schema.cuotas).values(generarEstadoCuenta(tipo).map((i) => ({
        matriculaId: id, concepto: i.concepto, numero: i.numero, vencimiento: i.vencimiento, montoBase: i.montoBase.toFixed(2),
      })));
    });
  } catch (err) {
    const msg = String((err as Error)?.message ?? err) + String((err as { cause?: Error })?.cause?.message ?? "");
    if (msg.includes("AFORO_")) {
      const bloqueo = { codigo: "SIN_VACANTES", mensaje: "El aula alcanzó su aforo mientras se confirmaba la matrícula." };
      await auditar(db, { usuarioId: u.id, usuarioDni: u.dni, accion: "MATRICULA_CONFIRMAR", entidad: "matricula", entidadId: id, resultado: "DENEGADO", detalle: [bloqueo], ip: ipDe(c) });
      return c.json({ error: "No se puede confirmar la matrícula.", bloqueos: [bloqueo] }, 409);
    }
    throw err;
  }
  await auditar(db, { usuarioId: u.id, usuarioDni: u.dni, accion: "MATRICULA_CONFIRMAR", entidad: "matricula", entidadId: id, detalle: { tipo, vacanteReservada: r.vacanteReservada }, ip: ipDe(c) });
  return c.json({ id, estado: "CONFIRMADA", tipo, vacanteReservada: r.vacanteReservada });
});

matriculas.post("/:id/anular", requiereRol(...SOLO_DIRECCION), zValidator("json", z.object({ motivo: z.string().trim().min(5) })), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const id = Number(c.req.param("id"));
  const [m] = await db.select().from(schema.matriculas).where(eq(schema.matriculas.id, id)).limit(1);
  if (!m) return c.json({ error: "Matrícula no encontrada." }, 404);
  if (m.estado === "ANULADA") return c.json({ error: "La matrícula ya está anulada." }, 409);
  await db.update(schema.matriculas).set({ estado: "ANULADA", motivoBloqueo: c.req.valid("json").motivo }).where(eq(schema.matriculas.id, id));
  await auditar(db, { usuarioId: u.id, usuarioDni: u.dni, accion: "MATRICULA_ANULAR", entidad: "matricula", entidadId: id, detalle: c.req.valid("json"), ip: ipDe(c) });
  return c.json({ id, estado: "ANULADA" });
});

/** REQ-07: estado de cuenta anual del estudiante. */
matriculas.get("/:id/estado-cuenta", requiereRol(...LECTURA_FINANZAS), async (c) => {
  const id = Number(c.req.param("id"));
  const db = c.get("db");
  const [m] = await db.select().from(schema.matriculas).where(eq(schema.matriculas.id, id)).limit(1);
  if (!m) return c.json({ error: "Matrícula no encontrada." }, 404);
  const filas = await db.select().from(schema.cuotas).where(eq(schema.cuotas.matriculaId, id))
    .orderBy(schema.cuotas.vencimiento, schema.cuotas.numero);
  const items = filas.map((f) => ({
    concepto: f.concepto as "MATRICULA" | "CUOTA" | "PACK_MODULOS", numero: f.numero, vencimiento: f.vencimiento, montoBase: Number(f.montoBase),
  }));
  return c.json({
    matriculaId: id, estado: m.estado, cuotas: filas,
    resumen: { total: totalEstadoCuenta(items), totalPensiones: totalPensiones(items) },
  });
});
