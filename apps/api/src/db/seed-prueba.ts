/**
 * Datos de PRUEBA (no reales): ~280 estudiantes de Inicial y Primaria con apoderados, hermanos, matrículas,
 * estados de cuenta, pagos con descuentos, morosidad y casos de bloqueo, para probar todos los módulos.
 *
 * Origen de la información (Ley N.° 29733, anonimización de ambientes de prueba):
 *  - Se tomó de la hoja de cálculo de Inicial 3 años solo el conjunto de nombres y apellidos (por separado) y el patrón de
 *    meses con "DEBE", que orienta la conducta de pago simulada. Los nombres se MEZCLAN con listas adicionales
 *    y los DNI, fechas de nacimiento, apoderados y teléfonos son GENERADOS: ninguna fila coincide con un estudiante real.
 *  - Es determinista (misma semilla = mismos datos) e idempotente (si el lote ya existe, no vuelve a cargar).
 */
import { and, eq, sql } from "drizzle-orm";
import { schema, type Db } from "./client";
import { ANIO_LECTIVO, calcularDescuento, documentosObligatorios, generarEstadoCuenta, DOCUMENTOS } from "../lib/rules";

export const FUENTE_PRUEBA = "DATOS_PRUEBA_G4";
/** Fecha hasta la que se simulan pagos (para ver deudas vencidas use fechaCorte=2027-09-15 o FECHA_SISTEMA). */
export const CORTE_PRUEBA = "2027-09-15";

// ---- Pools: nombres de la hoja original (mezclados) + listas adicionales -------------------------------------------
const HOMBRES = ["ADRIÁN", "BENJAMIN", "CAMILO", "DANIEL", "EITAN", "GABRIEL", "GAEL", "JOSÉ", "LIAM", "MAURICIO", "MILAN", "NOAH", "OSCAR", "RAFAEL", "RICHARD", "ROBERT", "SAMUEL", "SEBASTIÁN", "VICTOR",
  "MATEO", "THIAGO", "SANTIAGO", "LEONARDO", "JOAQUÍN", "LUCAS", "BRUNO", "DIEGO", "ÁLVARO", "PIERO", "ANDRÉ", "FABRIZIO", "IAN", "DYLAN", "ADRIANO", "NICOLÁS", "EMILIANO", "RODRIGO", "JOSUÉ", "RENZO", "AARÓN"];
const MUJERES = ["MACKENNA", "MALÚ", "MAYTE", "SOFÍA", "ZARAHÍ",
  "VALENTINA", "ISABELLA", "CAMILA", "LUCIANA", "MÍA", "EMMA", "ANTONELLA", "ZOE", "RENATA", "XIMENA", "FERNANDA", "DANIELA", "ALESSANDRA", "SARA", "VALERIA", "ABIGAIL", "BRIANNA", "NAYELI", "LUANA", "DANNA", "ARIANA", "MILAGROS", "KIARA"];
const APELLIDOS = ["ABANTO", "AGUILERA", "ALVAREZ", "AREVALO", "CARRASCO", "CASTAÑEDA", "CASTRO", "CONTRERAS", "DIAZ", "GANOZA", "GUERRERO", "IBAÑEZ", "LAVADO", "LEÓN", "MINCHOLA", "OLAYA", "PEÑALOZA", "RAMIREZ", "RAMOS", "ROMERO", "RUIZ", "VALDEZ", "VALLES", "VELA", "VERA", "YUPANQUI",
  "QUISPE", "FLORES", "RODRÍGUEZ", "SÁNCHEZ", "GARCÍA", "TORRES", "VÁSQUEZ", "ROJAS", "MENDOZA", "GONZALES", "CHÁVEZ", "PAREDES", "CABRERA", "VEGA", "SILVA", "SALAZAR", "ALVA", "ZAVALETA", "RIMARACHÍN", "CRUZADO", "CERNA", "LLAMO", "HORNA", "TELLO",
  "BAZÁN", "LINARES", "MORI", "CASTILLO", "CUEVA", "SANDOVAL", "ESQUIVEL", "NEYRA", "PINILLOS", "ASENCIO", "BENITES", "ÑIQUE", "REBAZA", "LESCANO", "CARRANZA", "VIGO", "ARTEAGA", "ZÁRATE", "BURGA", "ALAYO", "COTRINA", "BECERRA"];
/** Patrones de meses mar–dic con 1 = "DEBE", tomados de la hoja original (13 estudiantes). */
const PERFILES_DEBE: number[][] = [
  [0,0,0,0,0,0,0,0,0,0], [0,0,0,0,0,0,0,0,0,0], [0,0,0,1,1,1,1,1,1,1], [0,0,0,0,0,0,0,0,1,1], [0,0,0,0,0,0,0,0,0,1], [0,0,0,0,0,0,0,0,1,1], [0,0,0,0,0,0,0,0,0,1],
  [0,0,0,0,0,0,0,0,0,0], [0,0,0,0,0,0,0,0,0,1], [0,0,0,0,1,1,1,1,1,1], [0,0,0,0,0,0,1,0,1,1], [0,0,0,0,0,0,0,0,1,1], [0,0,0,0,0,0,0,0,1,1],
];

// Cantidad objetivo de matrículas CONFIRMADAS por aula (incluye las de demostración). Las aulas "B" son de prueba.
const OBJETIVO: Record<string, number> = {
  "101": 16, "102": 20, "103": 14, "104": 20, "105": 17, "106": 15, "107": 13, "108": 11, "109": 14,
  "110": 10, "111": 12, "112": 16, "113": 20, "114": 9, "115": 13, "116": 11, "117": 8, "118": 10,
};
const ANIO_NAC: Record<string, number> = { // año de nacimiento típico de cada grado en 2027
  "Inicial 3 años": 2024, "Inicial 4 años": 2023, "Inicial 5 años": 2022, "1.° Primaria": 2021, "2.° Primaria": 2020,
  "3.° Primaria": 2019, "4.° Primaria": 2018, "5.° Primaria": 2017, "6.° Primaria": 2016,
};
const BANCOS = ["BCP", "BBVA", "Interbank", "Scotiabank", "Caja Trujillo", "Yape (BCP)"];

function prng(semilla: number) {
  let a = semilla >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pad = (n: number) => String(n).padStart(2, "0");
const fecha = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const sumarDias = (f: string, dias: number) => new Date(Date.parse(`${f}T00:00:00Z`) + dias * 86400000).toISOString().slice(0, 10);

type Cond = "NUEVO" | "ANTIGUO" | "REINGRESANTE";
interface Plan {
  aulaCodigo: string; grado: string; estado: "CONFIRMADA" | "BORRADOR" | "ANULADA"; motivo?: "DEUDA" | "DOCS";
  reservada: boolean; condicion: Cond; familia: number; perfil: number[];
}

export async function sembrarPrueba(db: Db, opts: { log?: (m: string) => void } = {}) {
  const log = opts.log ?? (() => {});
  const [ya] = await db.select({ id: schema.lotesMigracion.id }).from(schema.lotesMigracion).where(eq(schema.lotesMigracion.fuente, FUENTE_PRUEBA)).limit(1);
  if (ya) { log("Los datos de prueba ya estaban cargados (lote existente). No se hizo nada."); return { creados: 0 }; }

  const rnd = prng(2027);
  const ent = (n: number) => Math.floor(rnd() * n);
  const elige = <T,>(a: T[]) => a[ent(a.length)]!;
  const prob = (p: number) => rnd() < p;
  const baraja = <T,>(a: T[]) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = ent(i + 1); [r[i], r[j]] = [r[j]!, r[i]!]; } return r; };

  // ---- 1. Estructura de prueba: sección B en cada grado + docentes tutores ---------------------------------------
  const grados = await db.select().from(schema.grados).where(eq(schema.grados.activo, true));
  const gradoPorNombre = new Map(grados.map((g) => [g.nombre, g]));
  const ordenGrados = Object.keys(ANIO_NAC);
  let codigoB = 110;
  for (const nombre of ordenGrados) {
    const g = gradoPorNombre.get(nombre); if (!g) throw new Error(`Falta el grado ${nombre}: ejecute antes npm run db:seed.`);
    await db.insert(schema.aulas).values({ codigo: String(codigoB++), gradoId: g.id, seccion: "B" }).onConflictDoNothing();
  }
  let aulas = await db.select().from(schema.aulas);
  const aulaPorCodigo = new Map(aulas.map((a) => [a.codigo, a]));
  const gradoDeAula = new Map(aulas.map((a) => [a.id, grados.find((g) => g.id === a.gradoId)!.nombre]));

  const dniUsados = new Set<string>((await db.select({ dni: schema.estudiantes.dni }).from(schema.estudiantes)).map((x) => x.dni));
  for (const x of await db.select({ dni: schema.apoderados.dni }).from(schema.apoderados)) dniUsados.add(x.dni);
  for (const x of await db.select({ dni: schema.docentes.dni }).from(schema.docentes)) dniUsados.add(x.dni);
  const nuevoDni = (prefijos: string[]) => { for (;;) { const d = elige(prefijos) + String(ent(1_000_000)).padStart(6, "0"); if (!dniUsados.has(d)) { dniUsados.add(d); return d; } } };

  const tutorWilly = (await db.select().from(schema.docentes).where(eq(schema.docentes.dni, "20000003")))[0];
  if (tutorWilly && aulaPorCodigo.get("101") && !aulaPorCodigo.get("101")!.docenteTutorId) {
    await db.update(schema.aulas).set({ docenteTutorId: tutorWilly.id }).where(eq(schema.aulas.codigo, "101"));
  }
  aulas = await db.select().from(schema.aulas);
  const sinTutor = aulas.filter((a) => !a.docenteTutorId);
  if (sinTutor.length) {
    const docs = await db.insert(schema.docentes).values(sinTutor.map(() => ({
      dni: nuevoDni(["41", "42", "43", "44", "45", "46"]), nombres: `${elige(MUJERES.concat(HOMBRES))} ${elige(APELLIDOS)} ${elige(APELLIDOS)} (PRUEBA)`,
    }))).returning({ id: schema.docentes.id });
    for (let i = 0; i < sinTutor.length; i++) await db.update(schema.aulas).set({ docenteTutorId: docs[i]!.id }).where(eq(schema.aulas.id, sinTutor[i]!.id));
  }

  // ---- 2. Plan de estudiantes por aula ---------------------------------------------------------------------------
  const ocupadas = new Map<number, number>();
  for (const r of await db.select({ aulaId: schema.matriculas.aulaId, n: sql<number>`count(*)::int` }).from(schema.matriculas)
    .where(and(eq(schema.matriculas.anio, ANIO_LECTIVO), eq(schema.matriculas.estado, "CONFIRMADA"))).groupBy(schema.matriculas.aulaId)) ocupadas.set(r.aulaId, r.n);

  const planes: Plan[] = [];
  const perfilAleatorio = () => elige(PERFILES_DEBE);
  const condicionPara = (grado: string): Cond => {
    const x = rnd();
    if (grado === "Inicial 3 años") return x < 0.7 ? "NUEVO" : x < 0.95 ? "ANTIGUO" : "REINGRESANTE";
    return x < 0.2 ? "NUEVO" : x < 0.93 ? "ANTIGUO" : "REINGRESANTE";
  };
  for (const [codigo, objetivo] of Object.entries(OBJETIVO)) {
    const aula = aulaPorCodigo.get(codigo)!; const grado = gradoDeAula.get(aula.id)!;
    const faltan = Math.max(0, objetivo - (ocupadas.get(aula.id) ?? 0));
    const reservadasEnAula = objetivo >= 20 ? 2 : prob(0.25) ? 1 : 0; // aulas llenas usan sus 2 vacantes reservadas
    for (let i = 0; i < faltan; i++) {
      planes.push({ aulaCodigo: codigo, grado, estado: "CONFIRMADA", reservada: i < reservadasEnAula, condicion: condicionPara(grado), familia: 0, perfil: perfilAleatorio() });
    }
  }
  const codigosAulas = Object.keys(OBJETIVO);
  const noLlenas = codigosAulas.filter((c) => OBJETIVO[c]! < 20);
  const extra = (n: number, estado: Plan["estado"], motivo?: Plan["motivo"]) => {
    for (let i = 0; i < n; i++) {
      const codigo = elige(noLlenas); const grado = gradoDeAula.get(aulaPorCodigo.get(codigo)!.id)!;
      let condicion = condicionPara(grado);
      if (motivo === "DEUDA" && condicion === "NUEVO") condicion = "ANTIGUO"; // la deuda 2026 solo existe en quienes ya estudiaban
      planes.push({ aulaCodigo: codigo, grado, estado, motivo, reservada: false, condicion, familia: 0, perfil: perfilAleatorio() });
    }
  };
  extra(20, "BORRADOR", "DEUDA"); extra(10, "BORRADOR", "DOCS"); extra(6, "ANULADA");

  // ---- 3. Familias: hermanos comparten apoderado y apellidos (en grados distintos) -------------------------------
  const orden = baraja(planes.map((_, i) => i));
  let familia = 0;
  const grupos: number[][] = [];
  const libres = [...orden];
  while (libres.length) {
    const tam = (() => { const x = rnd(); return x < 0.82 ? 1 : x < 0.96 ? 2 : 3; })();
    const grupo = [libres.shift()!];
    for (let k = 1; k < tam; k++) {
      const j = libres.findIndex((idx) => !grupo.some((g) => planes[g]!.grado === planes[idx]!.grado));
      if (j >= 0) grupo.push(libres.splice(j, 1)[0]!);
    }
    grupos.push(grupo);
  }
  grupos.forEach((g) => { familia++; g.forEach((i) => { planes[i]!.familia = familia; }); });

  // ---- 4. Personas -----------------------------------------------------------------------------------------------
  const infoFamilia = new Map<number, { ap1: string; ap2: string; dni: string; nombres: string; parentesco: string; celular: string; email: string | null }>();
  for (const g of grupos) {
    const f = planes[g[0]!]!.familia; const ap1 = elige(APELLIDOS); let ap2 = elige(APELLIDOS); if (ap2 === ap1) ap2 = elige(APELLIDOS);
    const x = rnd(); const parentesco = x < 0.62 ? "MADRE" : x < 0.92 ? "PADRE" : elige(["ABUELA", "TÍA", "ABUELO"]);
    const esMujer = ["MADRE", "ABUELA", "TÍA"].includes(parentesco);
    const nombres = `${ap2} ${elige(APELLIDOS)} ${elige(esMujer ? MUJERES : HOMBRES)}${prob(0.4) ? " " + elige(esMujer ? MUJERES : HOMBRES) : ""}`;
    const celular = "9" + String(ent(100_000_000)).padStart(8, "0");
    infoFamilia.set(f, { ap1, ap2, dni: nuevoDni(["40", "41", "42", "43", "44", "45", "46", "47", "48", "70", "71", "72", "73", "75", "76"]), nombres, parentesco, celular,
      email: prob(0.4) ? `${nombres.split(" ").pop()!.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}${ent(99)}@example.com` : null });
  }

  const [admin] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.dni, "10000003")).limit(1);
  const [lote] = await db.insert(schema.lotesMigracion).values({
    fuente: FUENTE_PRUEBA, descripcion: "Datos de prueba generados y mezclados a partir de patrones de la hoja de Inicial 3 años; no son datos reales.",
  }).returning({ id: schema.lotesMigracion.id });

  const estudiantesRows = planes.map((p) => {
    const f = infoFamilia.get(p.familia)!; const mujer = prob(0.5);
    const nombres = `${elige(mujer ? MUJERES : HOMBRES)}${prob(0.45) ? " " + elige(mujer ? MUJERES : HOMBRES) : ""}`;
    const y = ANIO_NAC[p.grado]!;
    const nac = fecha(y, 1 + ent(12), 1 + ent(28));
    let deuda = 0;
    if (p.motivo === "DEUDA") deuda = 250 * Math.max(1, Math.min(6, p.perfil.reduce((a, b) => a + b, 0) || 1 + ent(4)));
    const prefijos = y >= 2023 ? ["93", "92", "94"] : y >= 2019 ? ["90", "91", "89"] : ["87", "88", "86"];
    return {
      codigo: `TMP-${nuevoDni(["99"])}`, dni: nuevoDni(prefijos), apellidosNombres: `${f.ap1} ${f.ap2}, ${nombres}`, fechaNacimiento: nac,
      condicion: p.condicion, solicitaVacanteReservada: p.reservada || (p.estado === "BORRADOR" && p.motivo === "DOCS" && prob(0.15)),
      deuda2026: deuda.toFixed(2), origen: "OPERACION_2027" as const, loteId: lote!.id,
    };
  });

  const insertados: { id: number; dni: string }[] = [];
  for (let i = 0; i < estudiantesRows.length; i += 300) {
    insertados.push(...await db.insert(schema.estudiantes).values(estudiantesRows.slice(i, i + 300)).returning({ id: schema.estudiantes.id, dni: schema.estudiantes.dni }));
  }
  await db.execute(sql`update estudiantes set codigo = 'E2027-' || lpad(id::text, 4, '0') where codigo like 'TMP-%' and lote_id = ${lote!.id}`);

  const apoderadosRows = [...infoFamilia.values()].map((f) => ({ dni: f.dni, nombres: f.nombres, celular: f.celular, email: f.email }));
  const apIds = new Map<string, number>();
  for (let i = 0; i < apoderadosRows.length; i += 300) {
    for (const r of await db.insert(schema.apoderados).values(apoderadosRows.slice(i, i + 300)).returning({ id: schema.apoderados.id, dni: schema.apoderados.dni })) apIds.set(r.dni, r.id);
  }
  await db.insert(schema.estudianteApoderados).values(planes.map((p, i) => {
    const f = infoFamilia.get(p.familia)!; return { estudianteId: insertados[i]!.id, apoderadoId: apIds.get(f.dni)!, parentesco: f.parentesco, principal: true };
  }));

  // Historial 2026 de quienes ya estudiaban en la institución
  const hist: (typeof schema.historialAcademico.$inferInsert)[] = [];
  planes.forEach((p, i) => {
    if (p.condicion === "NUEVO") return;
    const idx = ordenGrados.indexOf(p.grado); const previo = idx > 0 ? ordenGrados[idx - 1]! : p.grado;
    hist.push({ estudianteId: insertados[i]!.id, anio: p.condicion === "REINGRESANTE" ? 2024 : 2026, grado: previo, seccion: elige(["A", "B"]), estado: p.condicion === "REINGRESANTE" ? "RETIRADO" : "PROMOVIDO", origen: "HISTORICO", loteId: lote!.id });
  });
  for (let i = 0; i < hist.length; i += 300) await db.insert(schema.historialAcademico).values(hist.slice(i, i + 300));

  // ---- 5. Matrículas, documentos, estados de cuenta y pagos ------------------------------------------------------
  const familiaConfirmada = new Map<number, number>();
  planes.forEach((p) => { if (p.estado === "CONFIRMADA") familiaConfirmada.set(p.familia, (familiaConfirmada.get(p.familia) ?? 0) + 1); });

  const matRows = planes.map((p, i) => {
    const extemp = p.estado === "CONFIRMADA" && prob(0.08);
    const fc = p.estado !== "CONFIRMADA" ? null
      : extemp ? fecha(2027, 1, 21 + ent(10))
      : (() => { const x = rnd(); return x < 0.55 ? fecha(2026, 12, 1 + ent(10)) : x < 0.8 ? sumarDias("2026-12-11", ent(31)) : fecha(2027, 1, 11 + ent(10)); })();
    const procede = p.condicion === "NUEVO" && prob(0.4);
    return {
      estudianteId: insertados[i]!.id, anio: ANIO_LECTIVO, aulaId: aulaPorCodigo.get(p.aulaCodigo)!.id,
      tipo: p.estado === "CONFIRMADA" ? (extemp ? "EXTEMPORANEA" as const : "REGULAR" as const) : null,
      estado: p.estado, vacanteReservada: p.estado === "CONFIRMADA" && p.reservada, procedeOtraIe: procede,
      fechaConfirmacion: fc, creadoPor: admin?.id ?? null,
      motivoBloqueo: p.motivo === "DEUDA" ? `Deuda 2026 pendiente de S/ ${estudiantesRows[i]!.deuda2026}. Regularizar hasta el 30/12/2026.` : p.motivo === "DOCS" ? "Documentos obligatorios incompletos." : null,
    };
  });
  const matIds: { id: number; estudianteId: number }[] = [];
  // Primero las confirmadas, para que el trigger de aforo vea el orden correcto
  const ordenInsercion = matRows.map((_, i) => i).sort((a, b) => (matRows[a]!.estado === "CONFIRMADA" ? 0 : 1) - (matRows[b]!.estado === "CONFIRMADA" ? 0 : 1));
  const idMat = new Map<number, number>();
  for (let k = 0; k < ordenInsercion.length; k += 200) {
    const lote200 = ordenInsercion.slice(k, k + 200);
    const res = await db.insert(schema.matriculas).values(lote200.map((i) => matRows[i]!)).returning({ id: schema.matriculas.id, estudianteId: schema.matriculas.estudianteId });
    res.forEach((r) => matIds.push(r));
  }
  matIds.forEach((m) => { const i = insertados.findIndex((x) => x.id === m.estudianteId); idMat.set(i, m.id); });

  const docs: (typeof schema.matriculaDocumentos.$inferInsert)[] = [];
  planes.forEach((p, i) => {
    if (p.estado === "ANULADA") return;
    const e = estudiantesRows[i]!; const m = matRows[i]!;
    const oblig = documentosObligatorios({ condicion: e.condicion, procedeOtraIe: m.procedeOtraIe, solicitaVacanteReservada: e.solicitaVacanteReservada });
    const falta = p.motivo === "DOCS" ? new Set(baraja(oblig).slice(0, 1 + ent(2))) : new Set<string>();
    for (const d of DOCUMENTOS) {
      const requerido = oblig.includes(d);
      if (requerido) docs.push({ matriculaId: idMat.get(i)!, documento: d, presente: !falta.has(d) });
    }
  });
  for (let i = 0; i < docs.length; i += 500) await db.insert(schema.matriculaDocumentos).values(docs.slice(i, i + 500));

  type CuotaPlan = { idxPlan: number; matriculaId: number; item: ReturnType<typeof generarEstadoCuenta>[number]; pago: null | { fecha: string; desc: ReturnType<typeof calcularDescuento>; neto: number } };
  const cuotasPlan: CuotaPlan[] = [];
  planes.forEach((p, i) => {
    if (p.estado !== "CONFIRMADA") return;
    const m = matRows[i]!; const e = estudiantesRows[i]!; const hermanos = familiaConfirmada.get(p.familia) ?? 1;
    const estilo = (() => { const x = rnd(); return x < 0.6 ? "PUNTUAL" : x < 0.9 ? "REGULAR" : "TARDIO"; })();
    for (const item of generarEstadoCuenta(m.tipo!)) {
      let fp: string | null = null;
      if (item.concepto === "MATRICULA") { if (prob(0.94)) fp = sumarDias(m.fechaConfirmacion!, ent(5)); }
      else if (item.concepto === "PACK_MODULOS") { if (prob(0.82)) fp = sumarDias("2027-02-10", ent(48)); }
      else if (item.numero <= 6) { // cuotas 1–6 (marzo–agosto) ya vencidas al corte; la conducta sale de la hoja de origen
        const debe = p.perfil[item.numero + 1] === 1 || prob(0.04);
        if (!debe) {
          const mes = item.numero + 2;
          const dia = estilo === "PUNTUAL" ? 1 + ent(10) : estilo === "REGULAR" ? 11 + ent(17) : 1 + ent(15);
          fp = estilo === "TARDIO" ? (mes < 12 ? fecha(2027, mes + 1, dia) : null) : fecha(2027, mes, dia);
        }
      }
      if (fp && fp > CORTE_PRUEBA) fp = null;
      let pago: CuotaPlan["pago"] = null;
      if (fp) {
        const desc = calcularDescuento({ concepto: item.concepto, montoBase: item.montoBase, fechaPago: fp, fechaMatricula: m.fechaConfirmacion, condicion: e.condicion, hermanos });
        pago = { fecha: fp, desc, neto: Math.round((item.montoBase - desc.monto) * 100) / 100 };
      }
      cuotasPlan.push({ idxPlan: i, matriculaId: idMat.get(i)!, item, pago });
    }
  });
  const cuotaIds = new Map<string, number>();
  for (let k = 0; k < cuotasPlan.length; k += 500) {
    const trozo = cuotasPlan.slice(k, k + 500);
    const res = await db.insert(schema.cuotas).values(trozo.map((c) => ({
      matriculaId: c.matriculaId, concepto: c.item.concepto, numero: c.item.numero, vencimiento: c.item.vencimiento, montoBase: c.item.montoBase.toFixed(2),
      descuento: c.pago ? c.pago.desc.monto.toFixed(2) : "0", montoPagado: c.pago ? c.pago.neto.toFixed(2) : "0", estado: c.pago ? "PAGADA" as const : "PENDIENTE" as const,
    }))).returning({ id: schema.cuotas.id, matriculaId: schema.cuotas.matriculaId, concepto: schema.cuotas.concepto, numero: schema.cuotas.numero });
    res.forEach((r) => cuotaIds.set(`${r.matriculaId}|${r.concepto}|${r.numero}`, r.id));
  }
  const conPago = cuotasPlan.filter((c) => c.pago);
  const pagoIds = new Map<string, number>();
  let nPagos = 0;
  for (let k = 0; k < conPago.length; k += 500) {
    const trozo = conPago.slice(k, k + 500);
    const res = await db.insert(schema.pagos).values(trozo.map((c) => {
      nPagos++; const op = `PRB-${c.matriculaId}-${c.item.concepto[0]}${c.item.numero}`;
      return {
        matriculaId: c.matriculaId, cuotaId: cuotaIds.get(`${c.matriculaId}|${c.item.concepto}|${c.item.numero}`)!, fechaOperacion: c.pago!.fecha, banco: elige(BANCOS), nroOperacion: op,
        montoBase: c.item.montoBase.toFixed(2), descuento: c.pago!.desc.monto.toFixed(2), montoNeto: c.pago!.neto.toFixed(2), montoPagado: c.pago!.neto.toFixed(2),
        estado: prob(0.04) ? "PENDIENTE_EVIDENCIA" as const : "VALIDADO" as const, registradoPor: admin?.id ?? null,
      };
    })).returning({ id: schema.pagos.id, nroOperacion: schema.pagos.nroOperacion });
    res.forEach((r) => pagoIds.set(r.nroOperacion, r.id));
  }
  const descRows = conPago.filter((c) => c.pago!.desc.tipo && c.pago!.desc.monto > 0).map((c) => ({
    pagoId: pagoIds.get(`PRB-${c.matriculaId}-${c.item.concepto[0]}${c.item.numero}`)!, matriculaId: c.matriculaId,
    cuotaId: cuotaIds.get(`${c.matriculaId}|${c.item.concepto}|${c.item.numero}`)!, tipo: c.pago!.desc.tipo!,
    porcentaje: c.pago!.desc.porcentaje == null ? null : c.pago!.desc.porcentaje.toFixed(2), monto: c.pago!.desc.monto.toFixed(2),
    causal: c.pago!.desc.descripcion, fechaSolicitud: c.pago!.fecha, creadoPor: admin?.id ?? null,
  }));
  for (let k = 0; k < descRows.length; k += 500) await db.insert(schema.descuentos).values(descRows.slice(k, k + 500));

  await db.update(schema.lotesMigracion).set({ filasLeidas: planes.length, filasCargadas: planes.length }).where(eq(schema.lotesMigracion.id, lote!.id));
  const resumen = {
    estudiantes: planes.length, apoderados: apoderadosRows.length, matriculas: planes.length,
    confirmadas: planes.filter((p) => p.estado === "CONFIRMADA").length, borradorDeuda: planes.filter((p) => p.motivo === "DEUDA").length,
    borradorDocs: planes.filter((p) => p.motivo === "DOCS").length, anuladas: planes.filter((p) => p.estado === "ANULADA").length,
    cuotas: cuotasPlan.length, pagos: nPagos, descuentos: descRows.length,
  };
  log(`Datos de prueba cargados: ${JSON.stringify(resumen)}`);
  return resumen;
}
