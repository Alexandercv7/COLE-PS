import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import { fechaSistema } from "../lib/env";
import { LECTURA_FINANZAS, requiereRol, requiereSesion, type AppEnv } from "../middleware/auth";

export const deudas = new Hono<AppEnv>();
deudas.use("*", requiereSesion, requiereRol(...LECTURA_FINANZAS));

const n = (v: string | number | null | undefined) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;
const diasEntre = (desde: string, hasta: string) =>
  Math.max(0, Math.floor((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000));
const tramo = (dias: number) => (dias <= 30 ? "1-30" : dias <= 60 ? "31-60" : "61+");

async function cuotasConEstudiante(db: Db) {
  return db.select({
    cuotaId: schema.cuotas.id, concepto: schema.cuotas.concepto, numero: schema.cuotas.numero,
    vencimiento: schema.cuotas.vencimiento, montoBase: schema.cuotas.montoBase,
    descuento: schema.cuotas.descuento, montoPagado: schema.cuotas.montoPagado,
    estado: schema.cuotas.estado, matriculaId: schema.matriculas.id,
    estudianteId: schema.estudiantes.id, estudiante: schema.estudiantes.apellidosNombres,
    dni: schema.estudiantes.dni, aula: schema.aulas.codigo, grado: schema.grados.nombre,
    nivel: schema.niveles.nombre, gradoId: schema.grados.id, aulaId: schema.aulas.id,
  }).from(schema.cuotas)
    .innerJoin(schema.matriculas, eq(schema.matriculas.id, schema.cuotas.matriculaId))
    .innerJoin(schema.estudiantes, eq(schema.estudiantes.id, schema.matriculas.estudianteId))
    .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId))
    .innerJoin(schema.niveles, eq(schema.niveles.id, schema.grados.nivelId));
}

/** REQ-12 / REQ-13: deudas vencidas, antigüedad y resumen de morosidad. */
deudas.get("/", async (c) => {
  const db = c.get("db");
  const q = c.req.query();
  const fechaCorte = q.fechaFin ?? q.fechaCorte ?? fechaSistema(c.env); // fin del periodo
  const fechaInicio = q.fechaInicio || null; // sin inicio = todas las cuotas vencidas
  if ((fechaInicio && !/^\d{4}-\d{2}-\d{2}$/.test(fechaInicio)) || !/^\d{4}-\d{2}-\d{2}$/.test(fechaCorte)) return c.json({ error: "Fecha no válida." }, 400);
  if (fechaInicio && fechaInicio > fechaCorte) return c.json({ error: "La fecha de inicio no puede ser posterior a la fecha de fin." }, 400);
  const filasBase = await cuotasConEstudiante(db);

  const filas = filasBase
    .map((f) => {
      const saldo = r2(Math.max(0, n(f.montoBase) - n(f.descuento) - n(f.montoPagado)));
      const dias = diasEntre(f.vencimiento, fechaCorte);
      return { ...f, montoBase: n(f.montoBase), descuento: n(f.descuento), montoPagado: n(f.montoPagado), saldo, diasAtraso: dias, tramo: tramo(dias) };
    })
    .filter((f) => f.estado !== "PAGADA" && f.saldo > 0 && f.vencimiento < fechaCorte && (!fechaInicio || f.vencimiento >= fechaInicio))
    .filter((f) => (q.gradoId ? f.gradoId === Number(q.gradoId) : true))
    .filter((f) => (q.aulaId ? f.aulaId === Number(q.aulaId) : true))
    .filter((f) => (q.tramo ? f.tramo === q.tramo : true))
    .sort((a, b) => b.diasAtraso - a.diasAtraso || b.saldo - a.saldo);

  const totalVencido = r2(filas.reduce((s, f) => s + f.saldo, 0));
  const porTramo = ["1-30", "31-60", "61+"].map((t) => ({
    tramo: t, cantidad: filas.filter((f) => f.tramo === t).length,
    monto: r2(filas.filter((f) => f.tramo === t).reduce((s, f) => s + f.saldo, 0)),
  }));
  const porGrado = [...new Set(filas.map((f) => f.grado))].map((grado) => ({
    grado, cantidad: filas.filter((f) => f.grado === grado).length,
    monto: r2(filas.filter((f) => f.grado === grado).reduce((s, f) => s + f.saldo, 0)),
  })).sort((a, b) => b.monto - a.monto);
  const estudiantes = new Set(filas.map((f) => f.estudianteId)).size;
  const promedioDias = filas.length ? Math.round(filas.reduce((s, f) => s + f.diasAtraso, 0) / filas.length) : 0;

  return c.json({
    fechaCorte, fechaInicio, fechaFin: fechaCorte,
    resumen: { totalVencido, cuotasVencidas: filas.length, estudiantes, promedioDias, porTramo, porGrado },
    filas,
  });
});

/** Estado de cuenta completo de un estudiante con saldos y antigüedad. */
deudas.get("/estudiante/:id", async (c) => {
  const db = c.get("db");
  const id = Number(c.req.param("id"));
  const fechaCorte = c.req.query("fechaCorte") ?? fechaSistema(c.env);
  const filasBase = await cuotasConEstudiante(db);
  const filas = filasBase.filter((f) => f.estudianteId === id).map((f) => {
    const saldo = r2(Math.max(0, n(f.montoBase) - n(f.descuento) - n(f.montoPagado)));
    const dias = diasEntre(f.vencimiento, fechaCorte);
    return { ...f, montoBase: n(f.montoBase), descuento: n(f.descuento), montoPagado: n(f.montoPagado), saldo, diasAtraso: dias, tramo: tramo(dias) };
  });
  if (!filas.length) return c.json({ error: "El estudiante no tiene estado de cuenta." }, 404);
  return c.json({
    estudianteId: id, estudiante: filas[0]!.estudiante, dni: filas[0]!.dni, aula: filas[0]!.aula,
    grado: filas[0]!.grado, fechaCorte, filas,
    resumen: {
      total: r2(filas.reduce((s, f) => s + f.montoBase, 0)),
      pagado: r2(filas.reduce((s, f) => s + f.montoPagado, 0)),
      descuentos: r2(filas.reduce((s, f) => s + f.descuento, 0)),
      saldo: r2(filas.reduce((s, f) => s + f.saldo, 0)),
      vencido: r2(filas.filter((f) => f.vencimiento < fechaCorte && f.estado !== "PAGADA").reduce((s, f) => s + f.saldo, 0)),
    },
  });
});
