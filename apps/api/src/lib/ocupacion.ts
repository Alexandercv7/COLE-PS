import { and, eq, sql } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import { resumenOcupacion, type OcupacionAula } from "./rules";

type Ejecutor = Pick<Db, "select">;

export async function ocupacionDeAula(db: Ejecutor, aulaId: number, anio: number): Promise<OcupacionAula | null> {
  const [aula] = await db.select().from(schema.aulas).where(eq(schema.aulas.id, aulaId)).limit(1);
  if (!aula) return null;
  const [r] = await db.select({
    regulares: sql<number>`count(*) filter (where not ${schema.matriculas.vacanteReservada})::int`,
    reservadas: sql<number>`count(*) filter (where ${schema.matriculas.vacanteReservada})::int`,
  }).from(schema.matriculas).where(and(
    eq(schema.matriculas.aulaId, aulaId), eq(schema.matriculas.anio, anio), eq(schema.matriculas.estado, "CONFIRMADA"),
  ));
  return { aforo: aula.aforo, reserva: aula.reservaLey32289, regulares: r?.regulares ?? 0, reservadas: r?.reservadas ?? 0 };
}

/** REQ-06: vacantes de todas las aulas del año. */
/** Orden de niveles: Inicial antes que Primaria, sin depender del orden de creación. */
export const ordenNivel = sql`case ${schema.niveles.nombre} when 'Inicial' then 0 when 'Primaria' then 1 else 2 end`;

export async function vacantesPorAula(db: Ejecutor, anio: number) {
  const aulas = await db.select({
    id: schema.aulas.id, codigo: schema.aulas.codigo, seccion: schema.aulas.seccion,
    aforo: schema.aulas.aforo, reserva: schema.aulas.reservaLey32289,
    gradoId: schema.grados.id, grado: schema.grados.nombre, gradoOrden: schema.grados.orden,
    nivel: schema.niveles.nombre,
    regulares: sql<number>`(select count(*) from matriculas m where m.aula_id = ${schema.aulas.id} and m.anio = ${anio} and m.estado = 'CONFIRMADA' and not m.vacante_reservada)::int`,
    reservadas: sql<number>`(select count(*) from matriculas m where m.aula_id = ${schema.aulas.id} and m.anio = ${anio} and m.estado = 'CONFIRMADA' and m.vacante_reservada)::int`,
  }).from(schema.aulas)
    .innerJoin(schema.grados, eq(schema.grados.id, schema.aulas.gradoId))
    .innerJoin(schema.niveles, eq(schema.niveles.id, schema.grados.nivelId))
    .where(and(eq(schema.aulas.activo, true), eq(schema.grados.activo, true)))
    .orderBy(ordenNivel, schema.grados.orden, schema.aulas.seccion);
  return aulas.map((a) => ({ ...a, ...resumenOcupacion({ aforo: a.aforo, reserva: a.reserva, regulares: a.regulares, reservadas: a.reservadas }) }));
}

/** Matrículas confirmadas de un aula en el año. */
export async function ocupadasConfirmadas(db: Ejecutor, aulaId: number, anio: number): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.matriculas)
    .where(and(eq(schema.matriculas.aulaId, aulaId), eq(schema.matriculas.anio, anio), eq(schema.matriculas.estado, "CONFIRMADA")));
  return r?.n ?? 0;
}
