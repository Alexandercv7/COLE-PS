/**
 * Genera los scripts SQL con DATOS FICTICIOS de prueba (10 docentes, 150 alumnos, 2025 y 2026)
 * para pegar en el Editor SQL de Neon, en una rama de prueba (no en producción).
 * Requiere que la base ya tenga 1_estructura.sql y 2_datos_iniciales.sql.
 * Uso: npx tsx src/db/generar-sql-neon-prueba.ts [carpeta-salida]
 * Salida: 3_prueba_01_de_NN.sql ... (se ejecutan en orden; cada uno pesa unos 300 KB).
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { conectarNode, migrar } from "./node-client";
import { CARPETA_MIGRACIONES } from "./ruta";
import { sembrarDatosPrueba } from "./datos-prueba";
import { sembrarProduccion } from "./seed";

const salida = process.argv[2] ?? "./neon-sql";
const TAM_MAX = 300_000; // caracteres por archivo, para poder pegarlo en el editor
const FILAS_POR_INSERT = 300;
mkdirSync(salida, { recursive: true });
for (const f of readdirSync(salida)) if (f.startsWith("3_prueba_")) rmSync(join(salida, f));

const c = await conectarNode(); // PGlite en memoria
await migrar(c, CARPETA_MIGRACIONES);
await sembrarProduccion(c.db);
const ejecutar = async (q: string) => ((await (c.db as any).execute(sql.raw(q))) as { rows: Record<string, unknown>[] }).rows;

const TABLAS = ["anios_lectivos", "docentes", "lotes_migracion", "apoderados", "estudiantes", "estudiante_apoderados", "historial_academico",
  "matriculas", "matricula_documentos", "cuotas", "pagos", "descuentos"];
const firma = (f: Record<string, unknown>) => JSON.stringify(f, (_k, v) => (typeof v === "bigint" ? String(v) : v));
const antes = new Map<string, Set<string>>();
for (const t of TABLAS) antes.set(t, new Set((await ejecutar(`select * from "${t}"`)).map(firma)));
const aulasAntes = await ejecutar("select id, docente_tutor_id from aulas");

const resumen = await sembrarDatosPrueba(c.db);

const lit = (v: unknown): string => v === null || v === undefined ? "NULL" : typeof v === "number" || typeof v === "bigint" ? String(v) : typeof v === "boolean" ? (v ? "TRUE" : "FALSE")
  : v instanceof Date ? `'${v.toISOString()}'` : typeof v === "object" ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : `'${String(v).replace(/'/g, "''")}'`;

const sentencias: string[] = [];
const tutorias: string[] = [];
for (const a of await ejecutar("select id, codigo, docente_tutor_id from aulas order by id")) {
  const previo = aulasAntes.find((x) => x.id === a.id);
  if (a.docente_tutor_id !== null && previo?.docente_tutor_id !== a.docente_tutor_id) {
    tutorias.push(`UPDATE aulas SET docente_tutor_id = ${a.docente_tutor_id} WHERE codigo = '${a.codigo}';\n`);
  }
}
for (const t of TABLAS) {
  const nuevas = (await ejecutar(`select * from "${t}" order by ${t === "anios_lectivos" ? "anio" : t === "estudiante_apoderados" ? "estudiante_id" : t === "matricula_documentos" ? "matricula_id, documento" : "id"}`))
    .filter((f) => !antes.get(t)!.has(firma(f)));
  if (!nuevas.length) continue;
  const cols = Object.keys(nuevas[0]!);
  for (let i = 0; i < nuevas.length; i += FILAS_POR_INSERT) {
    const lote = nuevas.slice(i, i + FILAS_POR_INSERT);
    sentencias.push(`INSERT INTO "${t}" (${cols.map((x) => `"${x}"`).join(", ")}) VALUES\n  ${lote.map((f) => `(${cols.map((x) => lit(f[x])).join(", ")})`).join(",\n  ")};\n`);
  }
  if (cols.includes("id")) sentencias.push(`SELECT setval(pg_get_serial_sequence('public.${t}', 'id'), (SELECT max(id) FROM "${t}")) AS ${t}_ultimo_id;\n`);
  if (t === "docentes") sentencias.push(...tutorias); // los tutores existen recién después de insertar los docentes
}
await c.cerrar();

const partes: string[][] = [[]];
let tam = 0;
for (const s of sentencias) {
  if (tam + s.length > TAM_MAX && partes.at(-1)!.length) { partes.push([]); tam = 0; }
  partes.at(-1)!.push(s); tam += s.length;
}
const verificacion = `
-- Verificación final: debe mostrar 10 docentes nuevos, 150 alumnos y matrículas de 2025 y 2026
SELECT (SELECT count(*) FROM docentes) AS docentes, (SELECT count(*) FROM estudiantes) AS alumnos,
       (SELECT count(*) FROM matriculas WHERE anio = 2025) AS matriculas_2025, (SELECT count(*) FROM matriculas WHERE anio = 2026) AS matriculas_2026,
       (SELECT count(*) FROM cuotas) AS cuotas, (SELECT count(*) FROM pagos) AS pagos;
`;
partes.forEach((p, i) => {
  const n = String(i + 1).padStart(2, "0");
  const cab = `-- SGP-MPS 2027 · DATOS FICTICIOS DE PRUEBA · parte ${i + 1} de ${partes.length}\n-- Ejecutar en una rama de PRUEBA de Neon, después de 1_estructura.sql y 2_datos_iniciales.sql, y en orden. No usar en producción.\n\n`;
  writeFileSync(join(salida, `3_prueba_${n}_de_${String(partes.length).padStart(2, "0")}.sql`), cab + p.join("\n") + (i === partes.length - 1 ? verificacion : ""));
});
console.log(`✔ ${partes.length} archivos en ${salida} (3_prueba_NN_de_${String(partes.length).padStart(2, "0")}.sql)`);
console.log(`  ${resumen.docentes} docentes · ${resumen.alumnos} alumnos · ${resumen.matriculas} matrículas · ${resumen.cuotas} cuotas · ${resumen.pagos} pagos · ${resumen.descuentos} descuentos`);
