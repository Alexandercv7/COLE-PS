import { and, desc, eq, ne, or } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import { ANIO_LECTIVO } from "./rules";

export type HerramientaIA =
  | "consultar_estudiantes"
  | "consultar_estudiante"
  | "consultar_deudores"
  | "consultar_recaudacion"
  | "consultar_morosidad"
  | "comparar_periodos"
  | "generar_reporte";

export interface ContextoIA {
  fechaCorte: string;
  gradoId?: number | null;
  /** Varios grados (p. ej. todo un nivel) detectados en la pregunta. */
  gradoIds?: number[] | null;
  aulaId?: number | null;
  /** Texto del filtro aplicado, para mostrarlo en la respuesta. */
  filtroEtiqueta?: string;
  /** Rol del usuario; limita la consulta individual de alumnos. */
  rol?: string;
  /** Aulas visibles para un docente tutor. */
  aulasPermitidas?: number[];
}

export interface ResultadoHerramienta {
  herramienta: HerramientaIA;
  resumen: string;
  datos: unknown;
}

const n = (v: string | number | null | undefined) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;
const money = (v: number) => `S/ ${r2(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** AAAA-MM-DD → DD/MM/AAAA para mostrar al usuario. */
export const fechaLarga = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const pct = (parte: number, total: number) => (total > 0 ? r2((parte / total) * 100) : 0);
const diasEntre = (desde: string, hasta: string) =>
  Math.max(0, Math.floor((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000));
const tramo = (dias: number) => (dias <= 30 ? "1-30" : dias <= 60 ? "31-60" : "61+");

async function cuotas(db: Db) {
  return db.select({
    cuotaId: schema.cuotas.id, estudianteId: schema.estudiantes.id,
    estudiante: schema.estudiantes.apellidosNombres, dni: schema.estudiantes.dni,
    concepto: schema.cuotas.concepto, numero: schema.cuotas.numero,
    vencimiento: schema.cuotas.vencimiento, montoBase: schema.cuotas.montoBase,
    descuento: schema.cuotas.descuento, montoPagado: schema.cuotas.montoPagado,
    estado: schema.cuotas.estado, aula: schema.aulas.codigo, grado: schema.grados.nombre,
    gradoId: schema.grados.id, aulaId: schema.aulas.id,
  }).from(schema.cuotas)
    .innerJoin(schema.matriculas, eq(schema.matriculas.id, schema.cuotas.matriculaId))
    .innerJoin(schema.estudiantes, eq(schema.estudiantes.id, schema.matriculas.estudianteId))
    .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId));
}

async function pagos(db: Db) {
  return db.select({
    pagoId: schema.pagos.id, fechaOperacion: schema.pagos.fechaOperacion,
    montoPagado: schema.pagos.montoPagado, estado: schema.pagos.estado,
    vencimiento: schema.cuotas.vencimiento, grado: schema.grados.nombre,
    gradoId: schema.grados.id, aulaId: schema.aulas.id,
  }).from(schema.pagos)
    .innerJoin(schema.cuotas, eq(schema.cuotas.id, schema.pagos.cuotaId))
    .innerJoin(schema.matriculas, eq(schema.matriculas.id, schema.pagos.matriculaId))
    .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId));
}

const filtrar = <T extends { gradoId: number; aulaId: number }>(rows: T[], ctx: ContextoIA) =>
  rows.filter((r) =>
    (!ctx.gradoId || r.gradoId === ctx.gradoId) &&
    (!ctx.gradoIds?.length || ctx.gradoIds.includes(r.gradoId)) &&
    (!ctx.aulaId || r.aulaId === ctx.aulaId) &&
    (!ctx.aulasPermitidas || ctx.aulasPermitidas.includes(r.aulaId)));

/** Herramienta autorizada: alumnos registrados, matriculados y matrícula por aula. */
export async function consultarEstudiantes(db: Db, ctx: ContextoIA): Promise<ResultadoHerramienta> {
  const filas = filtrar(await db.select({
    estudianteId: schema.estudiantes.id, estudiante: schema.estudiantes.apellidosNombres,
    condicion: schema.estudiantes.condicion, aula: schema.aulas.codigo,
    grado: schema.grados.nombre, nivel: schema.niveles.nombre,
    gradoId: schema.grados.id, aulaId: schema.aulas.id,
    estado: schema.matriculas.estado, vacanteReservada: schema.matriculas.vacanteReservada,
  }).from(schema.matriculas)
    .innerJoin(schema.estudiantes, eq(schema.estudiantes.id, schema.matriculas.estudianteId))
    .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId))
    .innerJoin(schema.niveles, eq(schema.niveles.id, schema.grados.nivelId))
    .where(eq(schema.matriculas.anio, ANIO_LECTIVO)), ctx)
    .filter((f) => f.estado !== "ANULADA");

  const catalogo = filtrar(await db.select({
    aula: schema.aulas.codigo, grado: schema.grados.nombre, nivel: schema.niveles.nombre,
    aforo: schema.aulas.aforo, reservaLey: schema.aulas.reservaLey32289,
    gradoId: schema.grados.id, aulaId: schema.aulas.id,
  }).from(schema.aulas)
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId))
    .innerJoin(schema.niveles, eq(schema.niveles.id, schema.grados.nivelId)), ctx);

  const matriculados = filas.filter((f) => f.estado === "CONFIRMADA");
  const aulasConAlumnos = new Set(filas.map((f) => f.aula)).size;

  type Fila = (typeof filas)[number];
  const agrupar = (clave: (f: Fila) => string) => {
    const mapa = new Map<string, { nombre: string; registrados: number; matriculados: number }>();
    for (const f of filas) {
      const nombre = clave(f);
      const g = mapa.get(nombre) ?? { nombre, registrados: 0, matriculados: 0 };
      g.registrados += 1;
      if (f.estado === "CONFIRMADA") g.matriculados += 1;
      mapa.set(nombre, g);
    }
    return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
  };

  const porGrado = agrupar((f) => f.grado);
  const porNivel = agrupar((f) => f.nivel);
  const porCondicion = agrupar((f) => f.condicion);
  const porAula = catalogo.map((a) => {
    const delAula = filas.filter((f) => f.aulaId === a.aulaId);
    const confirmadas = delAula.filter((f) => f.estado === "CONFIRMADA");
    return {
      aula: a.aula, grado: a.grado, nivel: a.nivel, aforo: a.aforo, reservaLey: a.reservaLey,
      registrados: delAula.length, matriculados: confirmadas.length,
      reservadas: confirmadas.filter((f) => f.vacanteReservada).length,
      disponibles: Math.max(0, a.aforo - confirmadas.length),
    };
  }).sort((a, b) => `${a.grado} ${a.aula}`.localeCompare(`${b.grado} ${b.aula}`));

  const detalleAulas = porAula.filter((a) => a.registrados > 0)
    .map((a) => `${a.aula} (${a.grado}): ${a.matriculados}/${a.aforo}`).join("; ");
  const resumen = filas.length
    ? `Al año ${ANIO_LECTIVO} hay ${filas.length} alumno(s) registrado(s): ${matriculados.length} matriculado(s) confirmado(s) ` +
      `y ${filas.length - matriculados.length} en proceso, en ${aulasConAlumnos} aula(s). ` +
      `Matrícula por aula: ${detalleAulas}.`
    : `No se registran alumnos para ${ANIO_LECTIVO} con los filtros indicados.`;

  return {
    herramienta: "consultar_estudiantes", resumen,
    datos: {
      anio: ANIO_LECTIVO, registrados: filas.length, matriculados: matriculados.length,
      enProceso: filas.length - matriculados.length, aulas: aulasConAlumnos,
      porGrado, porNivel, porCondicion, porAula,
    },
  };
}

const ROLES_DATOS_ALUMNO = ["DIRECCION", "ADMINISTRACION", "PROMOTORIA"];

/** Herramienta autorizada: consulta individual por DNI o código exacto. */
export async function consultarEstudiante(db: Db, ctx: ContextoIA, identificador: string): Promise<ResultadoHerramienta> {
  const esDocente = ctx.rol === "DOCENTE";
  if (!ROLES_DATOS_ALUMNO.includes(ctx.rol ?? "") && !esDocente) {
    return {
      herramienta: "consultar_estudiante", datos: null,
      resumen: "No tiene permiso para consultar datos individuales de alumnos. Use una consulta agregada o solicite acceso a Dirección, Administración o Promotoría.",
    };
  }

  const [est] = await db.select({
    id: schema.estudiantes.id, codigo: schema.estudiantes.codigo,
    nombre: schema.estudiantes.apellidosNombres, condicion: schema.estudiantes.condicion,
    activo: schema.estudiantes.activo,
  }).from(schema.estudiantes)
    .where(or(eq(schema.estudiantes.dni, identificador), eq(schema.estudiantes.codigo, identificador.toUpperCase())))
    .limit(1);

  if (!est) {
    return {
      herramienta: "consultar_estudiante", datos: null,
      resumen: `No se encontró un alumno con DNI o código ${identificador}. Verifique el dato e intente nuevamente.`,
    };
  }

  const [mat] = await db.select({
    estado: schema.matriculas.estado, aula: schema.aulas.codigo, aulaId: schema.aulas.id,
    grado: schema.grados.nombre, nivel: schema.niveles.nombre,
    vacanteReservada: schema.matriculas.vacanteReservada,
  }).from(schema.matriculas)
    .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId))
    .innerJoin(schema.niveles, eq(schema.niveles.id, schema.grados.nivelId))
    .where(and(eq(schema.matriculas.estudianteId, est.id), eq(schema.matriculas.anio, ANIO_LECTIVO), ne(schema.matriculas.estado, "ANULADA")))
    .orderBy(desc(schema.matriculas.creadoEn))
    .limit(1);

  if (esDocente && (!mat || !(ctx.aulasPermitidas ?? []).includes(mat.aulaId))) {
    return {
      herramienta: "consultar_estudiante", datos: null,
      resumen: "No tiene permiso para consultar ese alumno. Como docente, solo puede acceder a los alumnos de su aula asignada.",
    };
  }

  const vencidas = (await cuotas(db))
    .filter((c) => c.estudianteId === est.id && c.vencimiento <= ctx.fechaCorte)
    .map((c) => ({ ...c, saldo: r2(Math.max(0, n(c.montoBase) - n(c.descuento) - n(c.montoPagado))) }))
    .filter((c) => c.estado !== "PAGADA" && c.saldo > 0);
  const deuda = r2(vencidas.reduce((s, c) => s + c.saldo, 0));

  const ubicacion = mat ? `${mat.grado}, aula ${mat.aula}` : "sin matrícula 2027";
  const resumen = mat
    ? `El alumno ${est.nombre} (${est.codigo}) está en ${ubicacion}, matrícula ${mat.estado}. ` +
      `Al ${fechaLarga(ctx.fechaCorte)} tiene ${money(deuda)} de deuda vencida en ${vencidas.length} cuota(s).`
    : `El alumno ${est.nombre} (${est.codigo}) está registrado, pero no tiene matrícula ${ANIO_LECTIVO}.`;

  return {
    herramienta: "consultar_estudiante", resumen,
    datos: {
      codigo: est.codigo, nombre: est.nombre, condicion: est.condicion, activo: est.activo,
      grado: mat?.grado ?? null, nivel: mat?.nivel ?? null, aula: mat?.aula ?? null,
      estadoMatricula: mat?.estado ?? null, vacanteReservada: mat?.vacanteReservada ?? false,
      deudaVencida: deuda, cuotasVencidas: vencidas.length,
    },
  };
}

/** Herramienta autorizada: deudores y deuda vencida. */
export async function consultarDeudores(db: Db, ctx: ContextoIA): Promise<ResultadoHerramienta> {
  const filas = filtrar(await cuotas(db), ctx)
    .map((c) => ({ ...c, saldo: r2(Math.max(0, n(c.montoBase) - n(c.descuento) - n(c.montoPagado))) }))
    .filter((c) => c.estado !== "PAGADA" && c.saldo > 0 && c.vencimiento <= ctx.fechaCorte);

  const porEstudiante = new Map<number, { estudianteId: number; estudiante: string; dni: string; grado: string; aula: string; monto: number; cuotas: number; dias: number }>();
  for (const c of filas) {
    const d = porEstudiante.get(c.estudianteId) ?? {
      estudianteId: c.estudianteId, estudiante: c.estudiante, dni: c.dni,
      grado: c.grado, aula: c.aula, monto: 0, cuotas: 0, dias: 0,
    };
    d.monto = r2(d.monto + c.saldo);
    d.cuotas += 1;
    d.dias = Math.max(d.dias, diasEntre(c.vencimiento, ctx.fechaCorte));
    porEstudiante.set(c.estudianteId, d);
  }
  const top = [...porEstudiante.values()].sort((a, b) => b.monto - a.monto).slice(0, 5);
  const total = r2(filas.reduce((s, c) => s + c.saldo, 0));
  const resumen = top.length
    ? `Al corte ${fechaLarga(ctx.fechaCorte)} hay ${porEstudiante.size} estudiante(s) con deuda vencida por ${money(total)}. ` +
      `Principales deudores: ${top.map((d) => `${d.estudiante} (${money(d.monto)}, ${d.dias} días)`).join("; ")}.`
    : `Al corte ${fechaLarga(ctx.fechaCorte)} no se registran deudas vencidas con los filtros indicados.`;
  return { herramienta: "consultar_deudores", resumen, datos: { fechaCorte: ctx.fechaCorte, total, estudiantes: porEstudiante.size, top } };
}

/** Herramienta autorizada: recaudación total, mensual y por grado. */
export async function consultarRecaudacion(db: Db, ctx: ContextoIA): Promise<ResultadoHerramienta> {
  const filas = filtrar(await pagos(db), ctx).filter((p) => p.fechaOperacion <= ctx.fechaCorte);
  const total = r2(filas.reduce((s, p) => s + n(p.montoPagado), 0));
  const meses = new Map<string, number>();
  const grados = new Map<string, number>();
  for (const p of filas) {
    const mes = p.fechaOperacion.slice(0, 7);
    meses.set(mes, r2((meses.get(mes) ?? 0) + n(p.montoPagado)));
    grados.set(p.grado, r2((grados.get(p.grado) ?? 0) + n(p.montoPagado)));
  }
  const mensual = [...meses.entries()].map(([mes, monto]) => ({ mes, monto })).sort((a, b) => a.mes.localeCompare(b.mes));
  const porGrado = [...grados.entries()].map(([grado, monto]) => ({ grado, monto })).sort((a, b) => b.monto - a.monto);
  const mejor = mensual.reduce((a, b) => (b.monto > a.monto ? b : a), { mes: "-", monto: 0 });
  const resumen = `Al corte ${fechaLarga(ctx.fechaCorte)} la recaudación acumulada es ${money(total)} con ${filas.length} pago(s). ` +
    `El mes con mayor ingreso es ${mejor.mes} (${money(mejor.monto)}).`;
  return { herramienta: "consultar_recaudacion", resumen, datos: { fechaCorte: ctx.fechaCorte, total, pagos: filas.length, mensual, porGrado } };
}

/** Herramienta autorizada: tasa de morosidad y antigüedad. */
export async function consultarMorosidad(db: Db, ctx: ContextoIA): Promise<ResultadoHerramienta> {
  const filas = filtrar(await cuotas(db), ctx);
  const totalEmitido = r2(filas.reduce((s, c) => s + Math.max(0, n(c.montoBase) - n(c.descuento)), 0));
  const vencidas = filas
    .filter((c) => c.vencimiento <= ctx.fechaCorte)
    .map((c) => ({ ...c, saldo: r2(Math.max(0, n(c.montoBase) - n(c.descuento) - n(c.montoPagado))), dias: diasEntre(c.vencimiento, ctx.fechaCorte) }))
    .filter((c) => c.estado !== "PAGADA" && c.saldo > 0);
  const deudaVencida = r2(vencidas.reduce((s, c) => s + c.saldo, 0));
  const tasa = pct(deudaVencida, totalEmitido);
  const tramos = ["1-30", "31-60", "61+"].map((t) => ({
    tramo: t, cantidad: vencidas.filter((c) => tramo(c.dias) === t).length,
    monto: r2(vencidas.filter((c) => tramo(c.dias) === t).reduce((s, c) => s + c.saldo, 0)),
  }));
  const resumen = `Al corte ${fechaLarga(ctx.fechaCorte)} la tasa de morosidad es ${tasa.toFixed(2)} %: ${money(deudaVencida)} vencidos ` +
    `sobre ${money(totalEmitido)} emitidos, en ${vencidas.length} cuota(s). ` +
    `El tramo de 61+ días concentra ${money(tramos[2]!.monto)}.`;
  return { herramienta: "consultar_morosidad", resumen, datos: { fechaCorte: ctx.fechaCorte, tasa, deudaVencida, totalEmitido, cuotasVencidas: vencidas.length, tramos } };
}

/** Herramienta autorizada: comparación de dos fechas de corte. */
export async function compararPeriodos(db: Db, fechaA: string, fechaB: string, ctx?: ContextoIA): Promise<ResultadoHerramienta> {
  const recA = await consultarRecaudacion(db, { ...(ctx ?? {}), fechaCorte: fechaA });
  const recB = await consultarRecaudacion(db, { ...(ctx ?? {}), fechaCorte: fechaB });
  const morA = await consultarMorosidad(db, { ...(ctx ?? {}), fechaCorte: fechaA });
  const morB = await consultarMorosidad(db, { ...(ctx ?? {}), fechaCorte: fechaB });
  const rA = (recA.datos as any).total as number;
  const rB = (recB.datos as any).total as number;
  const dA = (morA.datos as any).deudaVencida as number;
  const dB = (morB.datos as any).deudaVencida as number;
  const difR = r2(rB - rA);
  const difD = r2(dB - dA);
  const resumen = `Entre ${fechaLarga(fechaA)} y ${fechaLarga(fechaB)}, la recaudación pasó de ${money(rA)} a ${money(rB)} (${difR >= 0 ? "+" : ""}${money(difR)}). ` +
    `La deuda vencida pasó de ${money(dA)} a ${money(dB)} (${difD >= 0 ? "+" : ""}${money(difD)}).`;
  return {
    herramienta: "comparar_periodos", resumen,
    datos: {
      fechaA, fechaB, recaudacionA: rA, recaudacionB: rB, variacionRecaudacion: difR,
      deudaVencidaA: dA, deudaVencidaB: dB, variacionDeuda: difD,
    },
  };
}

/** Herramienta autorizada: reporte consolidado para Dirección. */
export async function generarReporte(db: Db, ctx: ContextoIA): Promise<ResultadoHerramienta> {
  const [deudores, recaudacion, morosidad] = await Promise.all([
    consultarDeudores(db, ctx), consultarRecaudacion(db, ctx), consultarMorosidad(db, ctx),
  ]);
  const resumen = `Reporte al ${fechaLarga(ctx.fechaCorte)}: recaudación ${money((recaudacion.datos as any).total)}, ` +
    `deuda vencida ${money((morosidad.datos as any).deudaVencida)} y morosidad ${(morosidad.datos as any).tasa.toFixed(2)} %. ` +
    `${(deudores.datos as any).estudiantes} estudiante(s) con deuda vencida.`;
  return {
    herramienta: "generar_reporte", resumen,
    datos: { fechaCorte: ctx.fechaCorte, recaudacion: recaudacion.datos, morosidad: morosidad.datos, deudores: deudores.datos },
  };
}

export const HERRAMIENTAS_IA: { nombre: HerramientaIA; descripcion: string }[] = [
  { nombre: "consultar_estudiantes", descripcion: "Alumnos registrados/matriculados, distribución por grado, nivel, condición y aula." },
  { nombre: "consultar_estudiante", descripcion: "Consulta individual por DNI o código exacto; se responde en local. Dirección, Administración y Promotoría ven todo; Docente solo su aula." },
  { nombre: "consultar_deudores", descripcion: "Deudores, saldo vencido y antigüedad." },
  { nombre: "consultar_recaudacion", descripcion: "Recaudación total, mensual y por grado." },
  { nombre: "consultar_morosidad", descripcion: "Tasa de morosidad y tramos de atraso." },
  { nombre: "comparar_periodos", descripcion: "Comparación entre dos fechas de corte." },
  { nombre: "generar_reporte", descripcion: "Reporte consolidado de recaudación y morosidad." },
];
