import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { schema } from "../src/db/client";
import { completarDatosPrueba, sembrarDatosPrueba } from "../src/db/datos-prueba";
import { conectarNode, migrar } from "../src/db/node-client";
import { CARPETA_MIGRACIONES } from "../src/db/ruta";
import { sembrarProduccion } from "../src/db/seed";

describe("datos ficticios de prueba 2025 y 2026", () => {
  it("crea 10 docentes, 150 alumnos y matrículas, cuotas y pagos coherentes de ambos años", async () => {
    const c = await conectarNode();
    await migrar(c, CARPETA_MIGRACIONES);
    await sembrarProduccion(c.db);
    const r = await sembrarDatosPrueba(c.db);
    const q = async (s: string) => ((await (c.db as any).execute(sql.raw(s))) as { rows: Record<string, number>[] }).rows;

    expect(r.docentes).toBe(10);
    expect(r.alumnos).toBe(150);
    expect(await c.db.select().from(schema.estudiantes)).toHaveLength(150);
    expect((await q("select count(distinct anio)::int n from matriculas where anio in (2025, 2026)"))[0]!.n).toBe(2);
    expect((await q("select count(*)::int n from matriculas where anio = 2027"))[0]!.n).toBe(0); // 2027 queda para operarlo en la aplicación
    expect((await q("select count(*)::int n from cuotas where estado = 'PAGADA' and monto_pagado + descuento <> monto_base"))[0]!.n).toBe(0);
    expect((await q("select count(*)::int n from estudiantes where dni not like '99%'"))[0]!.n).toBe(0); // DNI ficticios
    // la deuda 2026 equivale a las cuotas 2026 vencidas sin pagar
    const deuda = (await q("select coalesce(sum(deuda_2026), 0)::float n from estudiantes"))[0]!.n;
    const vencidas = (await q("select coalesce(sum(c.monto_base), 0)::float n from cuotas c join matriculas m on m.id = c.matricula_id where m.anio = 2026 and c.estado = 'VENCIDA'"))[0]!.n;
    expect(deuda).toBeCloseTo(vencidas, 2);
    // Segunda etapa: matrícula 2027 de los alumnos sin deuda y usuarios Docente
    const k = await completarDatosPrueba(c.db);
    expect(k.matriculas2027 + k.sinMatricularPorDeuda + k.egresados).toBe(130);
    expect((await q("select count(*)::int n from matriculas where anio = 2027 and estado = 'CONFIRMADA'"))[0]!.n).toBe(k.matriculas2027);
    expect((await q("select count(*)::int n from matriculas m join estudiantes e on e.id = m.estudiante_id where m.anio = 2027 and e.deuda_2026 > 0"))[0]!.n).toBe(0); // la deuda bloquea
    expect(k.usuariosDocente).toHaveLength(10);
    expect(new Set(k.usuariosDocente.map((u) => u.clave)).size).toBe(10);
    expect((await q("select count(*)::int n from usuarios where rol = 'DOCENTE' and debe_cambiar_clave"))[0]!.n).toBe(11); // 10 nuevos + Willy
    await c.cerrar();
  }, 90_000);
});
