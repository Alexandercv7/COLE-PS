/**
 * Datos FICTICIOS de prueba: 10 docentes y 150 alumnos con matrícula, cuotas y pagos de 2025 y 2026.
 * Nombres, DNI (prefijos 97, 98 y 99), celulares y correos son inventados; no corresponden a personas reales.
 * Determinista: la misma semilla produce siempre los mismos datos. Requiere la estructura base
 * (sembrarProduccion). No toca la matrícula 2027, que queda vacía para operarla en la aplicación.
 */
import { eq } from "drizzle-orm";
import { schema, type Db } from "./client";
import { claveTemporal, hashPassword } from "../lib/security";
import { documentosObligatorios, generarEstadoCuenta, MONTO_MATRICULA, ultimoDiaDelMes } from "../lib/rules";

export const HOY_PRUEBA = "2026-11-28";
export const LOTE_PRUEBA = "DATOS_PRUEBA_2025_2026";

const NOMBRES_M = ["LUCÍA", "VALENTINA", "SOFÍA", "CAMILA", "ANDREA", "MARIANA", "ALEXANDRA", "DANIELA", "ISABELLA", "FERNANDA", "GABRIELA", "NICOLE", "ARIANA", "MILAGROS", "ROSA", "KIARA", "ANGIE", "JIMENA", "RENATA", "LUANA"];
const NOMBRES_H = ["DIEGO", "MATEO", "SANTIAGO", "LUIS", "JOSÉ", "ALEJANDRO", "ADRIÁN", "GABRIEL", "ANDRÉS", "JEREMY", "BRYAN", "THIAGO", "SEBASTIÁN", "FABRIZIO", "MIGUEL", "KEVIN", "RODRIGO", "NICOLÁS", "DAYRON", "ÁNGEL"];
const APELLIDOS = ["QUISPE", "FLORES", "RAMOS", "MAMANI", "CHÁVEZ", "TORRES", "GARCÍA", "RODRÍGUEZ", "VÁSQUEZ", "SÁNCHEZ", "DÍAZ", "ROJAS", "CASTILLO", "GUTIÉRREZ", "MENDOZA", "CRUZ", "PAREDES", "LÓPEZ", "VARGAS", "SILVA", "ALVARADO", "REYES", "CABRERA", "ZAVALETA", "HUAMÁN", "ROMERO", "CÁRDENAS", "LEÓN", "SALAZAR", "ESPINOZA", "MORALES", "VEGA", "CONTRERAS", "ARANDA", "LLANOS", "CASTRO", "PINEDO", "ALCÁNTARA", "BECERRA", "NEYRA", "URTECHO", "VERA", "AGUILAR", "ORTIZ", "VALVERDE", "LUJÁN", "CHUQUIMANGO", "CABANILLAS", "PUELLES", "ROBLES"];
const DOCENTES = [
  "ALVA REYES, MARÍA ELENA", "BENITES LLANOS, CARLOS ENRIQUE", "CASTILLO NEYRA, ROSA ISABEL", "DÍAZ ZAVALETA, JORGE LUIS",
  "ESPINOZA VEGA, PATRICIA", "FERNÁNDEZ SALAZAR, ANA LUCÍA", "GUERRERO PINEDO, MARTÍN", "HUAMÁN ROBLES, CLAUDIA",
  "IPARRAGUIRRE CRUZ, WALTER", "JARA MENDOZA, SILVIA",
];

/** Alumnos matriculados en 2026 por aula (101 a 109) y salidas de 2025. Total de personas: 150. */
const POR_AULA_2026 = [12, 14, 15, 14, 15, 16, 15, 14, 15]; // 130
const EGRESADOS_2025 = 12; // salieron de 6.° en 2025
const RETIRADOS_2025 = 8;
const CODIGOS_AULA = ["101", "102", "103", "104", "105", "106", "107", "108", "109"];
const NOMBRE_GRADO = ["Inicial 3 años", "Inicial 4 años", "Inicial 5 años", "1.° Primaria", "2.° Primaria", "3.° Primaria", "4.° Primaria", "5.° Primaria", "6.° Primaria"];

function prng(semilla: number) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const p2 = (n: number) => String(n).padStart(2, "0");
const money = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
const sumarDias = (iso: string, dias: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + dias * 86400000).toISOString().slice(0, 10);

type Perfil = "PUNTUAL" | "ATRASADO" | "MOROSO" | "ADELANTADO" | "RETIRADO";
type Familia = { id: number; padrePat: string; padreMat: string; madrePat: string; madreMat: string; apoderado: { dni: string; nombres: string; parentesco: string; celular: string }; hijos: number[] };
interface Alumno {
  idx: number; dni: string; apellidosNombres: string; nacimiento: string; condicion: "NUEVO" | "ANTIGUO" | "REINGRESANTE";
  familia: Familia; grado2026: number | null; grado2025: number | null; salida: "EGRESADO" | "RETIRADO" | null;
  reservada: boolean; procedeOtraIe: boolean; perfil: Perfil;
}

export interface ResumenPrueba { docentes: number; alumnos: number; matriculas: number; cuotas: number; pagos: number; descuentos: number }

export async function sembrarDatosPrueba(db: Db, semilla = 2026): Promise<ResumenPrueba> {
  const rnd = prng(semilla);
  const entero = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const elige = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;

  // ---------- Personas (en memoria) ----------
  const familias: Familia[] = [];
  const nuevaFamilia = (): Familia => {
    const f: Familia = {
      id: familias.length + 1, padrePat: elige(APELLIDOS), padreMat: elige(APELLIDOS), madrePat: elige(APELLIDOS), madreMat: elige(APELLIDOS),
      apoderado: { dni: "", nombres: "", parentesco: "", celular: "" }, hijos: [],
    };
    const r = rnd();
    const parentesco = r < 0.65 ? "MADRE" : r < 0.93 ? "PADRE" : r < 0.97 ? "ABUELA" : "TÍA";
    const n = familias.length + 1;
    const [pat, mat, nombre] = parentesco === "PADRE" ? [f.padrePat, f.padreMat, elige(NOMBRES_H)] : parentesco === "MADRE" ? [f.madrePat, f.madreMat, elige(NOMBRES_M)] : [f.madrePat, elige(APELLIDOS), elige(NOMBRES_M)];
    f.apoderado = { dni: String(98000000 + n), nombres: `${pat} ${mat}, ${nombre}`, parentesco, celular: `9000${String(10000 + n * 7).slice(-5)}` };
    familias.push(f);
    return f;
  };

  const alumnos: Alumno[] = [];
  const crear = (grado2026: number | null, grado2025: number | null, salida: Alumno["salida"], condicion: Alumno["condicion"]) => {
    const idx = alumnos.length + 1;
    const gradoRef = grado2026 ?? grado2025 ?? 0;
    // 15 % de los casos comparten familia (hermanos) con un alumno ya creado de otro grado.
    let fam: Familia | undefined;
    if (rnd() < 0.15) {
      const candidatas = familias.filter((f) => f.hijos.length < 3 && f.hijos.every((h) => (alumnos[h - 1]!.grado2026 ?? alumnos[h - 1]!.grado2025) !== gradoRef));
      if (candidatas.length) fam = elige(candidatas);
    }
    fam ??= nuevaFamilia();
    const esMujer = rnd() < 0.5;
    const nombre = `${esMujer ? elige(NOMBRES_M) : elige(NOMBRES_H)}${rnd() < 0.35 ? " " + elige(esMujer ? NOMBRES_M : NOMBRES_H) : ""}`;
    const anioNac = 2026 - 3 - gradoRef + (grado2026 === null ? -1 : 0);
    const nacimiento = `${anioNac}-${p2(entero(1, 12))}-${p2(entero(1, 28))}`;
    const r = rnd();
    const perfil: Perfil = salida === "RETIRADO" ? "RETIRADO" : r < 0.55 ? "PUNTUAL" : r < 0.75 ? "ATRASADO" : r < 0.87 ? "MOROSO" : "ADELANTADO";
    const a: Alumno = {
      idx, dni: String(99000000 + idx), apellidosNombres: `${fam.padrePat} ${fam.madrePat}, ${nombre}`, nacimiento, condicion, familia: fam,
      grado2026, grado2025, salida, reservada: false, procedeOtraIe: condicion !== "ANTIGUO" && rnd() < 0.5, perfil,
    };
    alumnos.push(a);
    fam.hijos.push(idx);
  };

  POR_AULA_2026.forEach((n, g) => {
    for (let i = 0; i < n; i++) {
      const condicion = g === 0 ? "NUEVO" : rnd() < 0.18 ? "NUEVO" : rnd() < 0.05 ? "REINGRESANTE" : "ANTIGUO";
      crear(g, condicion === "ANTIGUO" ? g - 1 : null, null, condicion);
    }
  });
  for (let i = 0; i < EGRESADOS_2025; i++) crear(null, 8, "EGRESADO", "ANTIGUO");
  for (let i = 0; i < RETIRADOS_2025; i++) crear(null, entero(0, 7), "RETIRADO", "ANTIGUO");

  // Vacante reservada (Ley N.° 32289): como máximo una por aula, en 5 aulas.
  [1, 3, 4, 6, 7].forEach((g) => {
    const cand = alumnos.filter((a) => a.grado2026 === g && a.condicion !== "REINGRESANTE");
    elige(cand).reservada = true;
  });

  // ---------- Base: lote, años, docentes, aulas ----------
  const [lote] = await db.insert(schema.lotesMigracion).values({
    fuente: LOTE_PRUEBA, descripcion: "Datos ficticios de prueba (docentes, alumnos, matrículas, cuotas y pagos de 2025 y 2026).",
    filasLeidas: alumnos.length, filasCargadas: alumnos.length, filasRechazadas: 0,
  }).returning({ id: schema.lotesMigracion.id });
  await db.insert(schema.aniosLectivos).values([{ anio: 2025, activo: false }, { anio: 2026, activo: false }]).onConflictDoNothing();

  const docs = await db.insert(schema.docentes).values(DOCENTES.map((n, i) => ({
    dni: String(97000001 + i), nombres: n,
    email: `docente${p2(i + 1)}@colegio-prueba.test`,
  }))).returning({ id: schema.docentes.id });
  const aulas = await db.select().from(schema.aulas);
  const aulaDe = (g: number) => aulas.find((a) => a.codigo === CODIGOS_AULA[g])!;
  const [willy] = await db.select().from(schema.docentes).where(eq(schema.docentes.dni, "20000003"));
  // Willy (usuario Docente) tutorea 1.° Primaria; los demás grados reciben tutores nuevos; quedan 2 docentes de apoyo.
  const tutores = [docs[0]!, docs[1]!, docs[2]!, willy ?? docs[3]!, docs[3]!, docs[4]!, docs[5]!, docs[6]!, docs[7]!];
  for (let g = 0; g < 9; g++) await db.update(schema.aulas).set({ docenteTutorId: tutores[g]!.id }).where(eq(schema.aulas.id, aulaDe(g).id));

  // ---------- Estudiantes, apoderados y vínculos ----------
  const idEst = new Map<number, number>();
  const idAp = new Map<number, number>();
  for (const f of familias) {
    const [ap] = await db.insert(schema.apoderados).values({
      dni: f.apoderado.dni, nombres: f.apoderado.nombres, celular: f.apoderado.celular,
      email: `apoderado${f.id}@correo-prueba.test`,
    }).returning({ id: schema.apoderados.id });
    idAp.set(f.id, ap!.id);
  }
  const [admin] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.dni, "20000004"));
  const creadoPor = admin?.id ?? null;

  // Matrículas por alumno y año
  type Mat = { alumno: Alumno; anio: 2025 | 2026; grado: number };
  const mats: Mat[] = [];
  for (const a of alumnos) {
    if (a.grado2025 !== null) mats.push({ alumno: a, anio: 2025, grado: a.grado2025 });
    if (a.grado2026 !== null) mats.push({ alumno: a, anio: 2026, grado: a.grado2026 });
  }
  // Cuotas vencidas 2026 por alumno (para la deuda 2026), se completa más abajo.
  const deuda2026 = new Map<number, number>();

  for (const a of alumnos) {
    const primerAnio = a.grado2025 !== null ? 2025 : 2026;
    const [e] = await db.insert(schema.estudiantes).values({
      codigo: `E2025-${String(a.idx).padStart(4, "0")}`, dni: a.dni, apellidosNombres: a.apellidosNombres, fechaNacimiento: a.nacimiento,
      condicion: a.condicion, solicitaVacanteReservada: a.reservada, deuda2026: "0", origen: "HISTORICO", loteId: lote!.id,
      activo: a.salida === null, creadoEn: new Date(`${primerAnio - 1}-12-01T15:00:00Z`), actualizadoEn: new Date(`${HOY_PRUEBA}T12:00:00Z`),
    }).returning({ id: schema.estudiantes.id });
    idEst.set(a.idx, e!.id);
    await db.insert(schema.estudianteApoderados).values({
      estudianteId: e!.id, apoderadoId: idAp.get(a.familia.id)!, parentesco: a.familia.apoderado.parentesco, principal: true,
    });
    const hist: (typeof schema.historialAcademico.$inferInsert)[] = [];
    if (a.condicion === "REINGRESANTE") hist.push({ estudianteId: e!.id, anio: 2024, grado: NOMBRE_GRADO[Math.max(0, (a.grado2026 ?? 1) - 1)]!, seccion: "A", estado: "RETIRADO", origen: "HISTORICO", loteId: lote!.id });
    if (a.grado2025 !== null) hist.push({ estudianteId: e!.id, anio: 2025, grado: NOMBRE_GRADO[a.grado2025]!, seccion: "A", estado: a.salida ?? "PROMOVIDO", origen: "HISTORICO", loteId: lote!.id });
    if (a.grado2026 !== null) hist.push({ estudianteId: e!.id, anio: 2026, grado: NOMBRE_GRADO[a.grado2026]!, seccion: "A", estado: "EN CURSO", origen: "HISTORICO", loteId: lote!.id });
    if (hist.length) await db.insert(schema.historialAcademico).values(hist);
  }

  // ---------- Matrículas, cuotas, pagos y descuentos ----------
  let nCuotas = 0, nPagos = 0, nDesc = 0, nMat = 0;
  const hermanosEnAnio = (a: Alumno, anio: 2025 | 2026) =>
    a.familia.hijos.filter((h) => (anio === 2025 ? alumnos[h - 1]!.grado2025 : alumnos[h - 1]!.grado2026) !== null).length;
  const bancos = ["BCP", "BBVA", "Interbank", "Scotiabank"];

  for (const m of mats) {
    const a = m.alumno;
    const regular = rnd() < 0.92;
    const fechaConf = regular ? `${m.anio - 1}-12-${p2(entero(1, 18))}` : `${m.anio}-0${entero(1, 3)}-${p2(entero(2, 20))}`;
    const [mat] = await db.insert(schema.matriculas).values({
      estudianteId: idEst.get(a.idx)!, anio: m.anio, aulaId: aulaDe(m.grado).id, tipo: regular ? "REGULAR" : "EXTEMPORANEA", estado: "CONFIRMADA",
      vacanteReservada: a.reservada, procedeOtraIe: a.procedeOtraIe,
      fechaConfirmacion: fechaConf, creadoPor, creadoEn: new Date(`${fechaConf}T15:00:00Z`),
    }).returning();
    nMat++;
    const condicionAnio = m.anio === 2025 && a.condicion !== "REINGRESANTE" && a.grado2025 !== null ? "ANTIGUO" : a.condicion;
    await db.insert(schema.matriculaDocumentos).values(documentosObligatorios({
      condicion: condicionAnio, procedeOtraIe: mat!.procedeOtraIe, solicitaVacanteReservada: a.reservada,
    }).map((documento) => ({ matriculaId: mat!.id, documento, presente: true })));

    // Estado de cuenta del año
    const items = generarEstadoCuenta(regular ? "REGULAR" : "EXTEMPORANEA", m.anio).map((i) =>
      i.concepto === "MATRICULA" ? { ...i, vencimiento: regular ? `${m.anio - 1}-12-10` : `${m.anio}-03-15` } : i);
    const insertadas = await db.insert(schema.cuotas).values(items.map((i) => ({
      matriculaId: mat!.id, concepto: i.concepto, numero: i.numero, vencimiento: i.vencimiento, montoBase: money(i.montoBase),
    }))).returning();
    nCuotas += insertadas.length;

    const hermanos = hermanosEnAnio(a, m.anio);
    const omitidas = new Set<number>();
    if (a.perfil === "MOROSO") {
      const k = m.anio === 2026 ? entero(2, 4) : rnd() < 0.4 ? entero(1, 2) : 0;
      while (omitidas.size < k) omitidas.add(entero(1, m.anio === 2026 ? 8 : 10));
    }
    const corteRetiro = a.perfil === "RETIRADO" ? entero(5, 8) : 10;
    const matriculaPronta = (fechaPago: string) => fechaPago <= `${m.anio - 1}-12-10`;

    for (const c of insertadas) {
      const base = Number(c.montoBase);
      let fecha: string | null = null;
      if (c.concepto === "MATRICULA") {
        const antes = c.vencimiento;
        fecha = a.perfil === "PUNTUAL" || a.perfil === "ADELANTADO" || a.perfil === "RETIRADO"
          ? (rnd() < 0.75 ? `${m.anio - 1}-12-${p2(entero(1, 10))}` : sumarDias(antes, entero(1, 25)))
          : sumarDias(antes, entero(5, 50));
        if (!regular) fecha = sumarDias(fechaConf, entero(0, 6));
      } else if (c.concepto === "PACK_MODULOS") {
        fecha = `${m.anio}-0${entero(2, 3)}-${p2(entero(1, 27))}`;
        if (a.perfil === "ATRASADO" || a.perfil === "MOROSO") fecha = sumarDias(c.vencimiento, entero(3, 30));
      } else {
        const n = c.numero;
        if (omitidas.has(n) || n > corteRetiro) fecha = null;
        else {
          const [aa, mm] = [Number(c.vencimiento.slice(0, 4)), Number(c.vencimiento.slice(5, 7))];
          const mesAnt = mm === 1 ? `${aa - 1}-12` : `${aa}-${p2(mm - 1)}`;
          if (a.perfil === "ADELANTADO") fecha = `${aa}-${p2(mm)}-${p2(entero(1, 8))}`; // llega al pronto pago del mes de vencimiento
          else if (a.perfil === "PUNTUAL") fecha = `${aa}-${p2(mm)}-${p2(rnd() < 0.55 ? entero(1, 10) : entero(11, Math.min(28, Number(c.vencimiento.slice(8, 10)))))}`;
          else fecha = sumarDias(c.vencimiento, entero(8, 40));
          if (a.perfil === "ADELANTADO" && n === 1) fecha = `${mesAnt}-${p2(entero(20, 28))}`;
        }
      }
      let estadoCuota: "PENDIENTE" | "PAGADA" | "VENCIDA";
      if (fecha && fecha <= HOY_PRUEBA) {
        // Descuento: no se suman; se aplica el de mayor monto (RN-02).
        let desc = 0; let tipo: "PRONTO_PAGO_MATRICULA" | "PRONTO_PAGO_PENSION" | "HERMANOS" | null = null; let pct: number | null = null; let causal = "";
        if (c.concepto === "MATRICULA") {
          if (matriculaPronta(fecha) && regular) { desc = MONTO_MATRICULA * 0.5; tipo = "PRONTO_PAGO_MATRICULA"; pct = 50; causal = `Matrícula ${m.anio} pagada hasta el 10/12/${m.anio - 1}: 50 %.`; }
          else if (fecha <= `${m.anio}-01-10` && regular) { desc = 50; tipo = "PRONTO_PAGO_MATRICULA"; causal = `Matrícula ${m.anio} pagada del 11/12/${m.anio - 1} al 10/01/${m.anio}: S/ 50.`; }
        } else if (c.concepto === "CUOTA") {
          const dia = Number(fecha.slice(8, 10));
          const pronto = dia <= 10 ? (condicionAnio === "ANTIGUO" && regular ? 20 : 10) : 0;
          const hermanosMonto = hermanos >= 3 ? base * 0.5 : hermanos === 2 ? base * 0.2 : 0;
          if (hermanosMonto > pronto) { desc = hermanosMonto; tipo = "HERMANOS"; pct = hermanos >= 3 ? 50 : 20; causal = `Descuento por ${hermanos >= 3 ? "3 o más" : "2"} hermanos: ${pct} %.`; }
          else if (pronto > 0) { desc = pronto; tipo = "PRONTO_PAGO_PENSION"; causal = `Pensión pagada del 1 al 10: S/ ${pronto}.`; }
        }
        const neto = base - desc;
        const reciente = m.anio === 2026 && fecha >= "2026-10-15";
        const [pg] = await db.insert(schema.pagos).values({
          matriculaId: mat!.id, cuotaId: c.id, fechaOperacion: fecha, banco: elige(bancos), nroOperacion: `PR${m.anio}-${String(mat!.id).padStart(4, "0")}-${c.concepto[0]}${p2(c.numero)}`,
          montoBase: money(base), descuento: money(desc), montoNeto: money(neto), montoPagado: money(neto),
          estado: reciente && rnd() < 0.2 ? "PENDIENTE_EVIDENCIA" : "VALIDADO", registradoPor: creadoPor, creadoEn: new Date(`${fecha}T16:00:00Z`),
        }).returning({ id: schema.pagos.id });
        nPagos++;
        if (tipo && desc > 0) {
          await db.insert(schema.descuentos).values({
            pagoId: pg!.id, matriculaId: mat!.id, cuotaId: c.id, tipo, porcentaje: pct == null ? null : money(pct), monto: money(desc),
            causal, fechaSolicitud: fecha, creadoPor, creadoEn: new Date(`${fecha}T16:00:00Z`),
          });
          nDesc++;
        }
        await db.update(schema.cuotas).set({ descuento: money(desc), montoPagado: money(neto), estado: "PAGADA" }).where(eq(schema.cuotas.id, c.id));
        continue;
      }
      estadoCuota = c.vencimiento < HOY_PRUEBA ? "VENCIDA" : "PENDIENTE";
      await db.update(schema.cuotas).set({ estado: estadoCuota }).where(eq(schema.cuotas.id, c.id));
      if (m.anio === 2026 && estadoCuota === "VENCIDA") deuda2026.set(a.idx, (deuda2026.get(a.idx) ?? 0) + base);
    }
  }

  // Deuda 2026 informada por Administración = cuotas 2026 vencidas sin pagar.
  for (const [idx, monto] of deuda2026) {
    await db.update(schema.estudiantes).set({ deuda2026: money(monto) }).where(eq(schema.estudiantes.id, idEst.get(idx)!));
  }
  return { docentes: docs.length, alumnos: alumnos.length, matriculas: nMat, cuotas: nCuotas, pagos: nPagos, descuentos: nDesc };
}

export interface ResumenComplemento {
  matriculas2027: number; sinMatricularPorDeuda: number; egresados: number;
  usuariosDocente: { dni: string; nombres: string; clave: string }[];
}

/**
 * Segunda etapa (sobre sembrarDatosPrueba): matrícula 2027 anticipada y usuarios Docente.
 *  - Los alumnos de 2026 sin deuda pasan al grado siguiente (aula confirmada, estado de cuenta 2027 pendiente).
 *  - Los de 6.° egresan; los que tienen deuda 2026 quedan sin matricular (la deuda bloquea la ratificación).
 *  - Cada docente de prueba recibe un usuario con clave temporal aleatoria (debe cambiarla al ingresar).
 */
export async function completarDatosPrueba(db: Db, semilla = 2027): Promise<ResumenComplemento> {
  const rnd = prng(semilla);
  const aulas = await db.select().from(schema.aulas);
  const aulaPorCodigo = new Map(aulas.map((a) => [a.codigo, a]));
  const [admin] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.dni, "20000004"));

  const origen = await db.select({
    estudianteId: schema.matriculas.estudianteId, codigo: schema.aulas.codigo, deuda: schema.estudiantes.deuda2026,
    reservada: schema.estudiantes.solicitaVacanteReservada,
  }).from(schema.matriculas)
    .innerJoin(schema.aulas, eq(schema.aulas.id, schema.matriculas.aulaId))
    .innerJoin(schema.estudiantes, eq(schema.estudiantes.id, schema.matriculas.estudianteId))
    .where(eq(schema.matriculas.anio, 2026));

  let hechas = 0, conDeuda = 0, egresados = 0;
  for (const o of origen.sort((a, b) => a.estudianteId - b.estudianteId)) {
    const g = CODIGOS_AULA.indexOf(o.codigo);
    if (g === 8) { egresados++; continue; }
    if (Number(o.deuda) > 0) { conDeuda++; continue; }
    const destino = aulaPorCodigo.get(CODIGOS_AULA[g + 1]!)!;
    const fecha = `2026-11-${p2(16 + Math.floor(rnd() * 13))}`;
    const [mat] = await db.insert(schema.matriculas).values({
      estudianteId: o.estudianteId, anio: 2027, aulaId: destino.id, tipo: "REGULAR", estado: "CONFIRMADA",
      vacanteReservada: o.reservada, procedeOtraIe: false, fechaConfirmacion: fecha,
      creadoPor: admin?.id ?? null, creadoEn: new Date(`${fecha}T15:00:00Z`),
    }).returning();
    await db.insert(schema.matriculaDocumentos).values(documentosObligatorios({
      condicion: "ANTIGUO", procedeOtraIe: false, solicitaVacanteReservada: o.reservada,
    }).map((documento) => ({ matriculaId: mat!.id, documento, presente: true })));
    await db.insert(schema.cuotas).values(generarEstadoCuenta("REGULAR", 2027).map((i) => ({
      matriculaId: mat!.id, concepto: i.concepto, numero: i.numero, vencimiento: i.vencimiento, montoBase: money(i.montoBase),
    })));
    hechas++;
  }

  const usuariosDocente: ResumenComplemento["usuariosDocente"] = [];
  const docentes = (await db.select().from(schema.docentes)).filter((d) => d.dni.startsWith("97")).sort((a, b) => a.id - b.id);
  for (const d of docentes) {
    const clave = claveTemporal();
    await db.insert(schema.usuarios).values({
      dni: d.dni, nombres: d.nombres, email: d.email, rol: "DOCENTE", docenteId: d.id,
      passwordHash: await hashPassword(clave), debeCambiarClave: true, creadoEn: new Date(`${HOY_PRUEBA}T12:00:00Z`),
    });
    usuariosDocente.push({ dni: d.dni, nombres: d.nombres, clave });
  }
  return { matriculas2027: hechas, sinMatricularPorDeuda: conDeuda, egresados, usuariosDocente };
}
