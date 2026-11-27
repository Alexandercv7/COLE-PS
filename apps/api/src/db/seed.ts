/**
 * Datos iniciales: año lectivo, estructura académica (catálogo semilla a validar con la Institución),
 * usuarios de prueba y, opcionalmente, estudiantes de demostración.
 * Es idempotente: puede ejecutarse varias veces.
 */
import { and, eq } from "drizzle-orm";
import { schema, type Db } from "./client";
import { claveTemporal, hashPassword } from "../lib/security";
import { ANIO_LECTIVO, calcularDescuento, generarEstadoCuenta } from "../lib/rules";

export const PASSWORD_DEMO = "Demo2027!";

export const USUARIOS_DEMO = [
  { dni: "10000001", nombres: "PROMOTORÍA (DEMO)", rol: "PROMOTORIA" as const },
  { dni: "10000002", nombres: "DIRECCIÓN (DEMO)", rol: "DIRECCION" as const },
  { dni: "10000003", nombres: "ADMINISTRACIÓN (DEMO)", rol: "ADMINISTRACION" as const },
  { dni: "10000004", nombres: "DOCENTE TUTOR (DEMO)", rol: "DOCENTE" as const },
  { dni: "10000005", nombres: "SOPORTE (DEMO)", rol: "SOPORTE" as const },
];

// Perfiles adicionales del equipo Grupo 4 (uno por integrante, uno por rol).
// DNI provisional 2000000X: reemplazar por el DNI real al crear el usuario definitivo.
export const USUARIOS_EQUIPO = [
  { dni: "20000001", nombres: "CONTRERAS VERGARA, RONALDO", rol: "PROMOTORIA" as const },
  { dni: "20000002", nombres: "PERALTA GARCÍA, HUGO ALEXANDER", rol: "SOPORTE" as const },
  { dni: "20000003", nombres: "SOTO GÓMEZ, WILLY", rol: "DOCENTE" as const },
  { dni: "20000004", nombres: "VELÁSQUEZ CHÁVEZ, ROLY GABRIEL", rol: "ADMINISTRACION" as const },
];

// Usuarios propios de la Institución para producción. DNI provisional 3000000X: reemplazar por el real.
export const USUARIOS_INSTITUCION = [
  { dni: "30000001", nombres: "VALDIVIEZO VELA DE VALDERRAMA, GRACIELA AURISTELA", rol: "PROMOTORIA" as const },
];
export const USUARIOS_PRODUCCION = [...USUARIOS_EQUIPO, ...USUARIOS_INSTITUCION];

// Estructura base (REQ-04): Inicial 3, 4 y 5 años y Primaria 1.° a 6.°, una sección A por grado.
// Las secciones y aulas reales se administran desde el módulo "Estructura académica".
const ESTRUCTURA = [
  { nivel: "Inicial", grado: "Inicial 3 años", orden: 1, aulas: [["101", "A"]] },
  { nivel: "Inicial", grado: "Inicial 4 años", orden: 2, aulas: [["102", "A"]] },
  { nivel: "Inicial", grado: "Inicial 5 años", orden: 3, aulas: [["103", "A"]] },
  { nivel: "Primaria", grado: "1.° Primaria", orden: 1, aulas: [["104", "A"]] },
  { nivel: "Primaria", grado: "2.° Primaria", orden: 2, aulas: [["105", "A"]] },
  { nivel: "Primaria", grado: "3.° Primaria", orden: 3, aulas: [["106", "A"]] },
  { nivel: "Primaria", grado: "4.° Primaria", orden: 4, aulas: [["107", "A"]] },
  { nivel: "Primaria", grado: "5.° Primaria", orden: 5, aulas: [["108", "A"]] },
  { nivel: "Primaria", grado: "6.° Primaria", orden: 6, aulas: [["109", "A"]] },
];

type PagoDemo = { concepto: "MATRICULA" | "CUOTA" | "PACK_MODULOS"; numero: number; fecha: string };
const OPERACIONES_DEMO: { dni: string; aula: string; hermanos: number; pagos: PagoDemo[] }[] = [
  { dni: "70000001", aula: "104", hermanos: 2, pagos: [
    { concepto: "MATRICULA", numero: 0, fecha: "2026-12-05" },
    { concepto: "CUOTA", numero: 1, fecha: "2027-03-05" },
    { concepto: "CUOTA", numero: 2, fecha: "2027-04-05" },
  ] },
  { dni: "70000002", aula: "105", hermanos: 1, pagos: [
    { concepto: "MATRICULA", numero: 0, fecha: "2026-12-05" },
    { concepto: "CUOTA", numero: 1, fecha: "2027-03-05" },
  ] },
  { dni: "70000003", aula: "106", hermanos: 1, pagos: [] },
  { dni: "70000004", aula: "109", hermanos: 3, pagos: [
    { concepto: "MATRICULA", numero: 0, fecha: "2026-12-05" },
    { concepto: "CUOTA", numero: 1, fecha: "2027-03-05" },
    { concepto: "CUOTA", numero: 2, fecha: "2027-04-05" },
    { concepto: "CUOTA", numero: 3, fecha: "2027-05-05" },
  ] },
  { dni: "70000005", aula: "109", hermanos: 1, pagos: [] },
  { dni: "70000006", aula: "108", hermanos: 1, pagos: [
    { concepto: "MATRICULA", numero: 0, fecha: "2026-12-05" },
  ] },
];

const ESTUDIANTES_DEMO = [
  { dni: "70000001", n: "QUISPE MAMANI ANA LUCIA", f: "2020-03-14", c: "NUEVO" as const, deuda: 0, ap: ["40000001", "QUISPE CONDORI ROSA", "987654321", "MADRE"] },
  { dni: "70000002", n: "FLORES HUAMAN LUIS MIGUEL", f: "2019-08-02", c: "ANTIGUO" as const, deuda: 0, ap: ["40000002", "FLORES RAMOS JUAN", "976543210", "PADRE"] },
  { dni: "70000003", n: "CHOQUE APAZA SOFIA", f: "2019-11-23", c: "ANTIGUO" as const, deuda: 560, ap: ["40000003", "APAZA TICONA MARIA", "965432109", "MADRE"] },
  { dni: "70000004", n: "MAMANI CALLA DIEGO ARMANDO", f: "2013-05-30", c: "REINGRESANTE" as const, deuda: 0, ap: ["40000004", "CALLA PARI ELENA", "954321098", "MADRE"] },
  { dni: "70000005", n: "TICONA YUCRA VALERIA", f: "2012-01-19", c: "NUEVO" as const, deuda: 0, reservada: true, ap: ["40000005", "YUCRA LIMACHI CARMEN", "943210987", "MADRE"] },
  { dni: "70000006", n: "HUANCA SUCA JOSE ALEXANDER", f: "2011-09-08", c: "ANTIGUO" as const, deuda: 0, ap: ["40000006", "HUANCA MAMANI PEDRO", "932109876", "PADRE"] },
];

/** Año lectivo, niveles, grados y aulas base. Idempotente. */
async function sembrarEstructura(db: Db) {
  await db.insert(schema.aniosLectivos).values({ anio: 2027, activo: true }).onConflictDoNothing();

  const mapaNivel = new Map<string, number>();
  for (const n of ["Inicial", "Primaria"]) {
    await db.insert(schema.niveles).values({ nombre: n }).onConflictDoNothing();
    const [r] = await db.select().from(schema.niveles).where(eq(schema.niveles.nombre, n));
    mapaNivel.set(n, r!.id);
  }
  for (const e of ESTRUCTURA) {
    await db.insert(schema.grados).values({ nivelId: mapaNivel.get(e.nivel)!, nombre: e.grado, orden: e.orden }).onConflictDoNothing();
    const [g] = await db.select().from(schema.grados).where(eq(schema.grados.nombre, e.grado));
    for (const [codigo, seccion] of e.aulas) {
      await db.insert(schema.aulas).values({ codigo: codigo!, gradoId: g!.id, seccion: seccion! }).onConflictDoNothing();
    }
  }
}

export async function sembrar(db: Db, opts: { demo?: boolean } = {}) {
  await sembrarEstructura(db);

  await db.insert(schema.docentes).values({ dni: "10000004", nombres: "DOCENTE TUTOR (DEMO)" }).onConflictDoNothing();
  const [doc] = await db.select().from(schema.docentes).where(eq(schema.docentes.dni, "10000004"));
  await db.update(schema.aulas).set({ docenteTutorId: doc!.id }).where(eq(schema.aulas.codigo, "104"));

  const hash = await hashPassword(PASSWORD_DEMO);
  for (const u of USUARIOS_DEMO) {
    await db.insert(schema.usuarios).values({
      ...u, passwordHash: hash, docenteId: u.rol === "DOCENTE" ? doc!.id : null,
    }).onConflictDoNothing();
  }

  for (const u of USUARIOS_EQUIPO) {
    let docenteId: number | null = null;
    if (u.rol === "DOCENTE") {
      await db.insert(schema.docentes).values({ dni: u.dni, nombres: u.nombres }).onConflictDoNothing();
      const [d] = await db.select().from(schema.docentes).where(eq(schema.docentes.dni, u.dni));
      docenteId = d!.id;
    }
    await db.insert(schema.usuarios).values({ ...u, passwordHash: hash, docenteId, debeCambiarClave: true }).onConflictDoNothing();
  }

  if (opts.demo) {
    for (const e of ESTUDIANTES_DEMO) {
      const [ex] = await db.select().from(schema.estudiantes).where(eq(schema.estudiantes.dni, e.dni));
      if (ex) continue;
      const [ins] = await db.insert(schema.estudiantes).values({
        codigo: `TMP-${e.dni}`, dni: e.dni, apellidosNombres: e.n, fechaNacimiento: e.f, condicion: e.c,
        solicitaVacanteReservada: !!e.reservada, deuda2026: e.deuda.toFixed(2),
      }).returning({ id: schema.estudiantes.id });
      await db.update(schema.estudiantes).set({ codigo: `E2027-${String(ins!.id).padStart(4, "0")}` }).where(eq(schema.estudiantes.id, ins!.id));
      await db.insert(schema.apoderados).values({ dni: e.ap[0]!, nombres: e.ap[1]!, celular: e.ap[2]! }).onConflictDoNothing();
      const [a] = await db.select().from(schema.apoderados).where(eq(schema.apoderados.dni, e.ap[0]!));
      await db.insert(schema.estudianteApoderados).values({ estudianteId: ins!.id, apoderadoId: a!.id, parentesco: e.ap[3]!, principal: true });
    }

    const [admin] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.dni, "10000003"));
    const aulas = await db.select().from(schema.aulas);
    for (const op of OPERACIONES_DEMO) {
      const [e] = await db.select().from(schema.estudiantes).where(eq(schema.estudiantes.dni, op.dni));
      const aula = aulas.find((a) => a.codigo === op.aula);
      if (!e || !aula) continue;

      let [m] = await db.select().from(schema.matriculas)
        .where(and(eq(schema.matriculas.estudianteId, e.id), eq(schema.matriculas.anio, ANIO_LECTIVO))).limit(1);
      if (!m) {
        [m] = await db.insert(schema.matriculas).values({
          estudianteId: e.id, anio: ANIO_LECTIVO, aulaId: aula.id, tipo: "REGULAR",
          estado: "CONFIRMADA", vacanteReservada: e.solicitaVacanteReservada,
          fechaConfirmacion: "2026-12-05", creadoPor: admin?.id ?? null,
        }).returning();
        await db.insert(schema.cuotas).values(generarEstadoCuenta("REGULAR").map((i) => ({
          matriculaId: m!.id, concepto: i.concepto, numero: i.numero,
          vencimiento: i.vencimiento, montoBase: i.montoBase.toFixed(2),
        }))).onConflictDoNothing();
      }

      for (const p of op.pagos) {
        const [c] = await db.select().from(schema.cuotas).where(and(
          eq(schema.cuotas.matriculaId, m!.id), eq(schema.cuotas.concepto, p.concepto),
          eq(schema.cuotas.numero, p.numero),
        )).limit(1);
        if (!c || c.estado === "PAGADA") continue;

        const montoBase = Number(c.montoBase);
        const desc = calcularDescuento({
          concepto: p.concepto, montoBase, fechaPago: p.fecha,
          fechaMatricula: m!.fechaConfirmacion ?? "2026-12-05", condicion: e.condicion,
          hermanos: op.hermanos,
        });
        const montoNeto = Math.round((montoBase - desc.monto) * 100) / 100;
        const nroOperacion = `DEMO-${m!.id}-${p.concepto}-${p.numero}`;
        const [dup] = await db.select({ id: schema.pagos.id }).from(schema.pagos)
          .where(eq(schema.pagos.nroOperacion, nroOperacion)).limit(1);
        if (dup) continue;

        const [pg] = await db.insert(schema.pagos).values({
          matriculaId: m!.id, cuotaId: c.id, fechaOperacion: p.fecha, banco: p.numero % 2 ? "BCP" : "BBVA",
          nroOperacion, montoBase: montoBase.toFixed(2), descuento: desc.monto.toFixed(2),
          montoNeto: montoNeto.toFixed(2), montoPagado: montoNeto.toFixed(2),
          estado: "VALIDADO", registradoPor: admin?.id ?? null,
        }).returning({ id: schema.pagos.id });
        await db.update(schema.cuotas).set({
          descuento: desc.monto.toFixed(2), montoPagado: montoNeto.toFixed(2), estado: "PAGADA",
        }).where(eq(schema.cuotas.id, c.id));
        if (desc.tipo && desc.monto > 0) {
          await db.insert(schema.descuentos).values({
            pagoId: pg!.id, matriculaId: m!.id, cuotaId: c.id, tipo: desc.tipo,
            porcentaje: desc.porcentaje == null ? null : desc.porcentaje.toFixed(2),
            monto: desc.monto.toFixed(2), causal: desc.descripcion,
            fechaSolicitud: p.fecha, creadoPor: admin?.id ?? null,
          });
        }
      }
    }
  }
}

/**
 * Datos iniciales para PRODUCCIÓN: la aplicación queda en cero.
 * Crea solo la estructura académica base, los usuarios del equipo y la promotora, cada uno con una clave temporal
 * aleatoria (se muestra una sola vez) que deben cambiar en su primer ingreso.
 * No crea usuarios, docentes ni estudiantes de demostración. Idempotente: no toca usuarios existentes.
 */
export async function sembrarProduccion(db: Db): Promise<{ dni: string; nombres: string; rol: string; clave: string | null }[]> {
  await sembrarEstructura(db);
  const salida: { dni: string; nombres: string; rol: string; clave: string | null }[] = [];
  for (const u of USUARIOS_PRODUCCION) {
    const [existe] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.dni, u.dni));
    if (existe) { salida.push({ ...u, clave: null }); continue; }
    let docenteId: number | null = null;
    if (u.rol === "DOCENTE") {
      await db.insert(schema.docentes).values({ dni: u.dni, nombres: u.nombres }).onConflictDoNothing();
      const [d] = await db.select().from(schema.docentes).where(eq(schema.docentes.dni, u.dni));
      docenteId = d!.id;
    }
    const clave = claveTemporal();
    await db.insert(schema.usuarios).values({ ...u, passwordHash: await hashPassword(clave), docenteId, debeCambiarClave: true });
    salida.push({ ...u, clave });
  }
  return salida;
}
