import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import { fechaSistema } from "../lib/env";
import { ANIO_LECTIVO } from "../lib/rules";
import { LECTURA_BI_IA, requiereRol, requiereSesion, type AppEnv } from "../middleware/auth";

export const bi = new Hono<AppEnv>();
bi.use("*", requiereSesion, requiereRol(...LECTURA_BI_IA));

const n = (v: string | number | null | undefined) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;
const pct = (parte: number, total: number) => (total > 0 ? r2((parte / total) * 100) : 0);
const diasEntre = (desde: string, hasta: string) =>
  Math.max(0, Math.floor((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000));

async function cuotasBI(db: Db) {
  return db.select({
    cuotaId: schema.cuotas.id, matriculaId: schema.matriculas.id, estudianteId: schema.estudiantes.id,
    estudiante: schema.estudiantes.apellidosNombres, dni: schema.estudiantes.dni,
    concepto: schema.cuotas.concepto, numero: schema.cuotas.numero, vencimiento: schema.cuotas.vencimiento,
    montoBase: schema.cuotas.montoBase, descuento: schema.cuotas.descuento, montoPagado: schema.cuotas.montoPagado,
    estado: schema.cuotas.estado, aula: schema.aulas.codigo, grado: schema.grados.nombre,
    nivel: schema.niveles.nombre, gradoId: schema.grados.id, aulaId: schema.aulas.id,
  }).from(schema.cuotas)
    .innerJoin(schema.matriculas, eq(schema.matriculas.id, schema.cuotas.matriculaId))
    .innerJoin(schema.estudiantes, eq(schema.estudiantes.id, schema.matriculas.estudianteId))
    .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId))
    .innerJoin(schema.niveles, eq(schema.niveles.id, schema.grados.nivelId));
}

async function pagosBI(db: Db) {
  return db.select({
    pagoId: schema.pagos.id, fechaOperacion: schema.pagos.fechaOperacion, montoPagado: schema.pagos.montoPagado,
    montoBase: schema.pagos.montoBase, descuento: schema.pagos.descuento, estado: schema.pagos.estado,
    vencimiento: schema.cuotas.vencimiento, concepto: schema.cuotas.concepto, numero: schema.cuotas.numero,
    estudianteId: schema.estudiantes.id, estudiante: schema.estudiantes.apellidosNombres, dni: schema.estudiantes.dni,
    aula: schema.aulas.codigo, grado: schema.grados.nombre, nivel: schema.niveles.nombre,
    gradoId: schema.grados.id, aulaId: schema.aulas.id,
  }).from(schema.pagos)
    .innerJoin(schema.cuotas, eq(schema.cuotas.id, schema.pagos.cuotaId))
    .innerJoin(schema.matriculas, eq(schema.matriculas.id, schema.pagos.matriculaId))
    .innerJoin(schema.estudiantes, eq(schema.estudiantes.id, schema.matriculas.estudianteId))
    .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId))
    .innerJoin(schema.niveles, eq(schema.niveles.id, schema.grados.nivelId));
}

async function matriculasBI(db: Db) {
  return db.select({
    matriculaId: schema.matriculas.id, estudianteId: schema.estudiantes.id,
    estudiante: schema.estudiantes.apellidosNombres, aula: schema.aulas.codigo,
    grado: schema.grados.nombre, nivel: schema.niveles.nombre, aforo: schema.aulas.aforo,
    gradoId: schema.grados.id, aulaId: schema.aulas.id,
  }).from(schema.matriculas)
    .innerJoin(schema.estudiantes, eq(schema.estudiantes.id, schema.matriculas.estudianteId))
    .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId))
    .innerJoin(schema.niveles, eq(schema.niveles.id, schema.grados.nivelId))
    .where(and(eq(schema.matriculas.anio, ANIO_LECTIVO), eq(schema.matriculas.estado, "CONFIRMADA")));
}

/** REQ-14 / REQ-15 / REQ-16: indicadores y series para el tablero BI. */
bi.get("/resumen", async (c) => {
  const db = c.get("db");
  const q = c.req.query();
  const fechaCorte = q.fechaFin ?? q.fechaCorte ?? fechaSistema(c.env); // fin del periodo
  const fechaInicio = q.fechaInicio || null; // sin inicio = desde el comienzo del año lectivo
  if ((fechaInicio && !/^\d{4}-\d{2}-\d{2}$/.test(fechaInicio)) || !/^\d{4}-\d{2}-\d{2}$/.test(fechaCorte)) return c.json({ error: "Fecha no válida." }, 400);
  if (fechaInicio && fechaInicio > fechaCorte) return c.json({ error: "La fecha de inicio no puede ser posterior a la fecha de fin." }, 400);
  const gradoId = q.gradoId ? Number(q.gradoId) : null;
  const aulaId = q.aulaId ? Number(q.aulaId) : null;

  const [cuotas, pagos, matriculas] = await Promise.all([cuotasBI(db), pagosBI(db), matriculasBI(db)]);
  const filtrar = <T extends { gradoId: number; aulaId: number }>(rows: T[]) =>
    rows.filter((r) => (gradoId ? r.gradoId === gradoId : true) && (aulaId ? r.aulaId === aulaId : true));

  // Con periodo: los pagos se miden por fecha de operación y las cuotas por fecha de vencimiento dentro del rango.
  const cuotasF = filtrar(cuotas).filter((x) => !fechaInicio || (x.vencimiento >= fechaInicio && x.vencimiento <= fechaCorte));
  const pagosF = filtrar(pagos).filter((p) => p.fechaOperacion <= fechaCorte && (!fechaInicio || p.fechaOperacion >= fechaInicio));
  const matriculasF = filtrar(matriculas);

  const totalEmitido = r2(cuotasF.reduce((s, c) => s + Math.max(0, n(c.montoBase) - n(c.descuento)), 0));
  const totalPagado = r2(pagosF.reduce((s, p) => s + n(p.montoPagado), 0));
  const saldoTotal = r2(cuotasF.reduce((s, c) => s + Math.max(0, n(c.montoBase) - n(c.descuento) - n(c.montoPagado)), 0));
  const vencidas = cuotasF
    .filter((c) => c.vencimiento <= fechaCorte && c.estado !== "PAGADA")
    .map((c) => ({ ...c, saldo: r2(Math.max(0, n(c.montoBase) - n(c.descuento) - n(c.montoPagado))), dias: diasEntre(c.vencimiento, fechaCorte) }))
    .filter((c) => c.saldo > 0);
  const deudaVencida = r2(vencidas.reduce((s, c) => s + c.saldo, 0));
  const cuotasVencidasEmitidas = cuotasF.filter((c) => c.vencimiento <= fechaCorte).length;
  const cuotasPagadas = cuotasF.filter((c) => c.estado === "PAGADA").length;

  const meses = new Map<string, { mes: string; monto: number; pagos: number }>();
  for (const p of pagosF) {
    const mes = p.fechaOperacion.slice(0, 7);
    const actual = meses.get(mes) ?? { mes, monto: 0, pagos: 0 };
    actual.monto = r2(actual.monto + n(p.montoPagado));
    actual.pagos += 1;
    meses.set(mes, actual);
  }
  const recaudacionMensual = [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes));

  const grados = new Map<string, { grado: string; recaudado: number; deuda: number; alumnos: number; aforo: number }>();
  for (const p of pagosF) {
    const g = grados.get(p.grado) ?? { grado: p.grado, recaudado: 0, deuda: 0, alumnos: 0, aforo: 0 };
    g.recaudado = r2(g.recaudado + n(p.montoPagado));
    grados.set(p.grado, g);
  }
  for (const c of cuotasF) {
    const g = grados.get(c.grado) ?? { grado: c.grado, recaudado: 0, deuda: 0, alumnos: 0, aforo: 0 };
    g.deuda = r2(g.deuda + Math.max(0, n(c.montoBase) - n(c.descuento) - n(c.montoPagado)));
    grados.set(c.grado, g);
  }
  for (const m of matriculasF) {
    const g = grados.get(m.grado) ?? { grado: m.grado, recaudado: 0, deuda: 0, alumnos: 0, aforo: 0 };
    g.alumnos += 1;
    g.aforo += m.aforo;
    grados.set(m.grado, g);
  }
  const porGrado = [...grados.values()].sort((a, b) => b.recaudado - a.recaudado);

  const tramos = ["1-30", "31-60", "61+"].map((tramo) => ({
    tramo, cantidad: vencidas.filter((c) => (c.dias <= 30 ? "1-30" : c.dias <= 60 ? "31-60" : "61+") === tramo).length,
    monto: r2(vencidas.filter((c) => (c.dias <= 30 ? "1-30" : c.dias <= 60 ? "31-60" : "61+") === tramo).reduce((s, c) => s + c.saldo, 0)),
  }));

  const deudores = new Map<number, { estudianteId: number; estudiante: string; dni: string; aula: string; grado: string; monto: number; cuotas: number; dias: number }>();
  for (const c of vencidas) {
    const d = deudores.get(c.estudianteId) ?? { estudianteId: c.estudianteId, estudiante: c.estudiante, dni: c.dni, aula: c.aula, grado: c.grado, monto: 0, cuotas: 0, dias: 0 };
    d.monto = r2(d.monto + c.saldo);
    d.cuotas += 1;
    d.dias = Math.max(d.dias, c.dias);
    deudores.set(c.estudianteId, d);
  }
  const topDeudores = [...deudores.values()].sort((a, b) => b.monto - a.monto).slice(0, 8);

  const puntuales = pagosF.filter((p) => p.fechaOperacion <= p.vencimiento);
  const tardios = pagosF.filter((p) => p.fechaOperacion > p.vencimiento);

  return c.json({
    fechaCorte, fechaInicio, fechaFin: fechaCorte,
    filtros: { gradoId, aulaId },
    kpi: {
      recaudacionTotal: totalPagado,
      deudaPendiente: saldoTotal,
      deudaVencida,
      tasaMorosidad: pct(deudaVencida, totalEmitido),
      cumplimiento: pct(cuotasPagadas, cuotasF.length),
      alumnosMatriculados: matriculasF.length,
      totalEmitido,
      pagosRegistrados: pagosF.length,
    },
    recaudacionMensual,
    porGrado,
    morosidadPorTramo: tramos,
    pagos: {
      puntuales: puntuales.length, tardios: tardios.length,
      montoPuntual: r2(puntuales.reduce((s, p) => s + n(p.montoPagado), 0)),
      montoTardio: r2(tardios.reduce((s, p) => s + n(p.montoPagado), 0)),
    },
    topDeudores,
    cuotasVencidasEmitidas,
  });
});
