/**
 * Datos iniciales: año lectivo, estructura académica (catálogo semilla a validar con la Institución),
 * usuarios de prueba y, opcionalmente, estudiantes de demostración.
 * Es idempotente: puede ejecutarse varias veces.
 */
import { eq } from "drizzle-orm";
import { schema, type Db } from "./client";
import { hashPassword } from "../lib/security";

export const PASSWORD_DEMO = "Demo2027!";

export const USUARIOS_DEMO = [
  { dni: "10000001", nombres: "PROMOTORÍA (DEMO)", rol: "PROMOTORIA" as const },
  { dni: "10000002", nombres: "DIRECCIÓN (DEMO)", rol: "DIRECCION" as const },
  { dni: "10000003", nombres: "ADMINISTRACIÓN (DEMO)", rol: "ADMINISTRACION" as const },
  { dni: "10000004", nombres: "DOCENTE TUTOR (DEMO)", rol: "DOCENTE" as const },
  { dni: "10000005", nombres: "SOPORTE (DEMO)", rol: "SOPORTE" as const },
];

const ESTRUCTURA = [
  { nivel: "Primaria", grado: "1.° Primaria", orden: 1, aulas: [["101", "A"], ["102", "B"], ["103", "C"]] },
  { nivel: "Secundaria", grado: "1.° Secundaria", orden: 1, aulas: [["201", "A"], ["202", "B"]] },
  { nivel: "Secundaria", grado: "2.° Secundaria", orden: 2, aulas: [["203", "A"]] },
  { nivel: "Secundaria", grado: "3.° Secundaria", orden: 3, aulas: [["204", "A"]] },
  { nivel: "Secundaria", grado: "4.° Secundaria", orden: 4, aulas: [["205", "A"]] },
  { nivel: "Secundaria", grado: "5.° Secundaria", orden: 5, aulas: [["206", "A"]] },
];

const ESTUDIANTES_DEMO = [
  { dni: "70000001", n: "QUISPE MAMANI ANA LUCIA", f: "2020-03-14", c: "NUEVO" as const, deuda: 0, ap: ["40000001", "QUISPE CONDORI ROSA", "987654321", "MADRE"] },
  { dni: "70000002", n: "FLORES HUAMAN LUIS MIGUEL", f: "2019-08-02", c: "ANTIGUO" as const, deuda: 0, ap: ["40000002", "FLORES RAMOS JUAN", "976543210", "PADRE"] },
  { dni: "70000003", n: "CHOQUE APAZA SOFIA", f: "2019-11-23", c: "ANTIGUO" as const, deuda: 560, ap: ["40000003", "APAZA TICONA MARIA", "965432109", "MADRE"] },
  { dni: "70000004", n: "MAMANI CALLA DIEGO ARMANDO", f: "2013-05-30", c: "REINGRESANTE" as const, deuda: 0, ap: ["40000004", "CALLA PARI ELENA", "954321098", "MADRE"] },
  { dni: "70000005", n: "TICONA YUCRA VALERIA", f: "2012-01-19", c: "NUEVO" as const, deuda: 0, reservada: true, ap: ["40000005", "YUCRA LIMACHI CARMEN", "943210987", "MADRE"] },
  { dni: "70000006", n: "HUANCA SUCA JOSE ALEXANDER", f: "2011-09-08", c: "ANTIGUO" as const, deuda: 0, ap: ["40000006", "HUANCA MAMANI PEDRO", "932109876", "PADRE"] },
];

export async function sembrar(db: Db, opts: { demo?: boolean } = {}) {
  await db.insert(schema.aniosLectivos).values({ anio: 2027, activo: true }).onConflictDoNothing();

  const mapaNivel = new Map<string, number>();
  for (const n of ["Primaria", "Secundaria"]) {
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

  await db.insert(schema.docentes).values({ dni: "10000004", nombres: "DOCENTE TUTOR (DEMO)" }).onConflictDoNothing();
  const [doc] = await db.select().from(schema.docentes).where(eq(schema.docentes.dni, "10000004"));
  await db.update(schema.aulas).set({ docenteTutorId: doc!.id }).where(eq(schema.aulas.codigo, "101"));

  const hash = await hashPassword(PASSWORD_DEMO);
  for (const u of USUARIOS_DEMO) {
    await db.insert(schema.usuarios).values({
      ...u, passwordHash: hash, docenteId: u.rol === "DOCENTE" ? doc!.id : null,
    }).onConflictDoNothing();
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
  }
}
