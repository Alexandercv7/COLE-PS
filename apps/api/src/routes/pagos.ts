import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { schema } from "../db/client";
import { auditar } from "../lib/audit";
import { calcularDescuento } from "../lib/rules";
import { GESTION, LECTURA_FINANZAS, ipDe, requiereRol, requiereSesion, type AppEnv } from "../middleware/auth";

export const pagos = new Hono<AppEnv>();
pagos.use("*", requiereSesion);

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use el formato AAAA-MM-DD.");
const pagoSchema = z.object({
  cuotaId: z.number().int().positive(),
  fechaOperacion: fecha,
  banco: z.enum(["BCP", "BBVA"]),
  nroOperacion: z.string().trim().min(4, "El número de operación es obligatorio.").max(40),
  monto: z.number().positive("El monto debe ser mayor que cero."),
  voucherUrl: z.string().url().optional().or(z.literal("")),
  hermanos: z.number().int().min(1).max(10).default(1),
});

const codigoComprobante = (id: number) => `PAGO-2027-${String(id).padStart(5, "0")}`;
const n = (v: string | number | null | undefined) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;

/** REQ-11: historial de pagos con estudiante, concepto y estado. */
pagos.get("/", requiereRol(...LECTURA_FINANZAS), async (c) => {
  const db = c.get("db");
  const q = c.req.query();
  const filtros = [
    q.matriculaId ? eq(schema.pagos.matriculaId, Number(q.matriculaId)) : undefined,
    q.estado ? eq(schema.pagos.estado, q.estado as never) : undefined,
    q.desde ? gte(schema.pagos.fechaOperacion, q.desde) : undefined,
    q.hasta ? lte(schema.pagos.fechaOperacion, q.hasta) : undefined,
  ].filter(Boolean) as ReturnType<typeof eq>[];

  const filas = await db.select({
    id: schema.pagos.id, fechaOperacion: schema.pagos.fechaOperacion, banco: schema.pagos.banco,
    nroOperacion: schema.pagos.nroOperacion, montoBase: schema.pagos.montoBase,
    descuento: schema.pagos.descuento, montoNeto: schema.pagos.montoNeto,
    montoPagado: schema.pagos.montoPagado, estado: schema.pagos.estado,
    voucherUrl: schema.pagos.voucherUrl, matriculaId: schema.pagos.matriculaId,
    cuotaId: schema.pagos.cuotaId, concepto: schema.cuotas.concepto, numero: schema.cuotas.numero,
    vencimiento: schema.cuotas.vencimiento, estudiante: schema.estudiantes.apellidosNombres,
    dni: schema.estudiantes.dni, aula: schema.aulas.codigo,
  }).from(schema.pagos)
    .innerJoin(schema.cuotas, eq(schema.cuotas.id, schema.pagos.cuotaId))
    .innerJoin(schema.matriculas, eq(schema.matriculas.id, schema.pagos.matriculaId))
    .innerJoin(schema.estudiantes, eq(schema.estudiantes.id, schema.matriculas.estudianteId))
    .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .where(and(...filtros))
    .orderBy(desc(schema.pagos.fechaOperacion), desc(schema.pagos.id))
    .limit(200);

  return c.json({ total: filas.length, filas });
});

/** Comprobante interno (REQ-11). */
pagos.get("/:id", requiereRol(...LECTURA_FINANZAS), async (c) => {
  const db = c.get("db");
  const id = Number(c.req.param("id"));
  const [fila] = await db.select({
    pago: schema.pagos, cuota: schema.cuotas, matricula: schema.matriculas,
    estudiante: schema.estudiantes, aula: schema.aulas, grado: schema.grados,
  }).from(schema.pagos)
    .innerJoin(schema.cuotas, eq(schema.cuotas.id, schema.pagos.cuotaId))
    .innerJoin(schema.matriculas, eq(schema.matriculas.id, schema.pagos.matriculaId))
    .innerJoin(schema.estudiantes, eq(schema.estudiantes.id, schema.matriculas.estudianteId))
    .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId))
    .where(eq(schema.pagos.id, id)).limit(1);
  if (!fila) return c.json({ error: "Pago no encontrado." }, 404);
  const [descuento] = await db.select().from(schema.descuentos).where(eq(schema.descuentos.pagoId, id)).limit(1);
  return c.json({
    ...fila,
    codigo: codigoComprobante(id),
    descuentoAplicado: descuento ?? null,
  });
});

/** Vista previa del descuento y del neto esperado antes de conciliar. */
pagos.post("/simular", requiereRol(...LECTURA_FINANZAS), zValidator("json", z.object({
  cuotaId: z.number().int().positive(),
  fechaOperacion: fecha,
  hermanos: z.number().int().min(1).max(10).default(1),
})), async (c) => {
  const db = c.get("db");
  const d = c.req.valid("json");
  const [fila] = await db.select({
    cuota: schema.cuotas, matricula: schema.matriculas, estudiante: schema.estudiantes,
  }).from(schema.cuotas)
    .innerJoin(schema.matriculas, eq(schema.matriculas.id, schema.cuotas.matriculaId))
    .innerJoin(schema.estudiantes, eq(schema.estudiantes.id, schema.matriculas.estudianteId))
    .where(eq(schema.cuotas.id, d.cuotaId)).limit(1);
  if (!fila) return c.json({ error: "Cuota no encontrada." }, 404);
  const montoBase = n(fila.cuota.montoBase);
  const fechaMatricula = fila.matricula.fechaConfirmacion
    ?? new Date(fila.matricula.creadoEn as unknown as string).toISOString().slice(0, 10);
  const desc = calcularDescuento({
    concepto: fila.cuota.concepto, montoBase, fechaPago: d.fechaOperacion,
    fechaMatricula, condicion: fila.estudiante.condicion, hermanos: d.hermanos,
  });
  return c.json({
    montoBase, descuento: desc.monto, montoNeto: r2(montoBase - desc.monto),
    tipoDescuento: desc.tipo, descripcionDescuento: desc.descripcion,
    concepto: fila.cuota.concepto, numero: fila.cuota.numero, vencimiento: fila.cuota.vencimiento,
    estudiante: fila.estudiante.apellidosNombres, condicion: fila.estudiante.condicion,
    fechaMatricula,
  });
});

/** REQ-08 / REQ-09 / REQ-11: registra, calcula el mayor descuento y concilia. */
pagos.post("/", requiereRol(...GESTION), zValidator("json", pagoSchema), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const d = c.req.valid("json");

  const [fila] = await db.select({
    cuota: schema.cuotas, matricula: schema.matriculas, estudiante: schema.estudiantes,
  }).from(schema.cuotas)
    .innerJoin(schema.matriculas, eq(schema.matriculas.id, schema.cuotas.matriculaId))
    .innerJoin(schema.estudiantes, eq(schema.estudiantes.id, schema.matriculas.estudianteId))
    .where(eq(schema.cuotas.id, d.cuotaId)).limit(1);

  if (!fila) return c.json({ error: "Cuota no encontrada." }, 404);
  if (fila.matricula.estado !== "CONFIRMADA") return c.json({ error: "La matrícula no está confirmada." }, 409);
  if (fila.cuota.estado === "PAGADA") return c.json({ error: "La cuota ya está pagada." }, 409);

  const [dup] = await db.select({ id: schema.pagos.id }).from(schema.pagos)
    .where(eq(schema.pagos.nroOperacion, d.nroOperacion)).limit(1);
  if (dup) return c.json({ error: "El número de operación ya fue registrado.", campo: "nroOperacion" }, 409);

  const montoBase = n(fila.cuota.montoBase);
  const fechaMatricula = fila.matricula.fechaConfirmacion
    ?? new Date(fila.matricula.creadoEn as unknown as string).toISOString().slice(0, 10);
  const desc = calcularDescuento({
    concepto: fila.cuota.concepto, montoBase, fechaPago: d.fechaOperacion,
    fechaMatricula, condicion: fila.estudiante.condicion, hermanos: d.hermanos,
  });
  const montoNeto = r2(montoBase - desc.monto);

  if (Math.abs(d.monto - montoNeto) > 0.009) {
    return c.json({
      error: "El monto no coincide con el neto esperado. Corrija el pago para conciliar.",
      montoBase, descuento: desc.monto, montoNeto, tipoDescuento: desc.tipo,
      descripcionDescuento: desc.descripcion,
    }, 409);
  }

  let id = 0;
  try {
    id = await db.transaction(async (tx) => {
      const [p] = await tx.insert(schema.pagos).values({
        matriculaId: fila.matricula.id, cuotaId: fila.cuota.id, fechaOperacion: d.fechaOperacion,
        banco: d.banco, nroOperacion: d.nroOperacion, montoBase: montoBase.toFixed(2),
        descuento: desc.monto.toFixed(2), montoNeto: montoNeto.toFixed(2),
        montoPagado: d.monto.toFixed(2), voucherUrl: d.voucherUrl || null,
        estado: d.voucherUrl ? "VALIDADO" : "PENDIENTE_EVIDENCIA", registradoPor: u.id,
      }).returning({ id: schema.pagos.id });

      await tx.update(schema.cuotas).set({
        descuento: desc.monto.toFixed(2), montoPagado: d.monto.toFixed(2), estado: "PAGADA",
      }).where(eq(schema.cuotas.id, fila.cuota.id));

      if (desc.tipo && desc.monto > 0) {
        await tx.insert(schema.descuentos).values({
          pagoId: p!.id, matriculaId: fila.matricula.id, cuotaId: fila.cuota.id,
          tipo: desc.tipo, porcentaje: desc.porcentaje == null ? null : desc.porcentaje.toFixed(2),
          monto: desc.monto.toFixed(2), causal: desc.descripcion,
          fechaSolicitud: d.fechaOperacion, creadoPor: u.id,
        });
      }
      return p!.id;
    });
  } catch (err) {
    const msg = String((err as Error)?.message ?? err) + String((err as { cause?: Error })?.cause?.message ?? "");
    if (msg.includes("pagos_nro_operacion_uq") || msg.includes("duplicate key")) {
      return c.json({ error: "El número de operación ya fue registrado.", campo: "nroOperacion" }, 409);
    }
    throw err;
  }

  await auditar(db, {
    usuarioId: u.id, usuarioDni: u.dni, accion: "PAGO_REGISTRAR", entidad: "pago", entidadId: id,
    detalle: {
      cuotaId: d.cuotaId, matriculaId: fila.matricula.id, nroOperacion: d.nroOperacion,
      montoBase, descuento: desc.monto, montoNeto, tipoDescuento: desc.tipo,
    }, ip: ipDe(c),
  });

  return c.json({
    id, codigo: codigoComprobante(id), estado: d.voucherUrl ? "VALIDADO" : "PENDIENTE_EVIDENCIA",
    montoBase, descuento: desc.monto, montoNeto, montoPagado: d.monto,
    tipoDescuento: desc.tipo, descripcionDescuento: desc.descripcion,
  }, 201);
});
