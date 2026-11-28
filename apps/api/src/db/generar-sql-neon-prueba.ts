/**
 * Genera los scripts SQL con DATOS FICTICIOS de prueba (10 docentes, 150 alumnos, 2025 y 2026)
 * para pegar en el Editor SQL de Neon, en una rama de prueba (no en producción).
 * Requiere que la base ya tenga 1_estructura.sql y 2_datos_iniciales.sql.
 * Uso: npx tsx src/db/generar-sql-neon-prueba.ts [carpeta-salida]
 * Salida, en orden:
 *   3_prueba_NN_de_MM.sql        docentes, alumnos, matrículas, cuotas y pagos de 2025 y 2026 (unos 300 KB cada uno)
 *   4_complemento_NN_de_MM.sql   matrícula 2027 de los alumnos sin deuda y usuarios Docente
 * Quien ya cargó los 3_prueba_* solo necesita ejecutar los 4_complemento_*.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { conectarNode, migrar } from "./node-client";
import { CARPETA_MIGRACIONES } from "./ruta";
import { completarDatosPrueba, sembrarDatosPrueba } from "./datos-prueba";
import { sembrarProduccion } from "./seed";

const salida = process.argv[2] ?? "./neon-sql";
const TAM_MAX = 300_000; // caracteres por archivo, para poder pegarlo en el editor
const FILAS_POR_INSERT = 300;
mkdirSync(salida, { recursive: true });
for (const f of readdirSync(salida)) if (f.startsWith("3_prueba_") || f.startsWith("4_complemento_")) rmSync(join(salida, f));

const c = await conectarNode(); // PGlite en memoria
await migrar(c, CARPETA_MIGRACIONES);
await sembrarProduccion(c.db);
const ejecutar = async (q: string) => ((await (c.db as any).execute(sql.raw(q))) as { rows: Record<string, unknown>[] }).rows;

const TABLAS = ["anios_lectivos", "docentes", "usuarios", "lotes_migracion", "apoderados", "estudiantes", "estudiante_apoderados", "historial_academico",
  "matriculas", "matricula_documentos", "cuotas", "pagos", "descuentos"];
const firma = (f: Record<string, unknown>) => JSON.stringify(f, (_k, v) => (typeof v === "bigint" ? String(v) : v));
const lit = (v: unknown): string => v === null || v === undefined ? "NULL" : typeof v === "number" || typeof v === "bigint" ? String(v) : typeof v === "boolean" ? (v ? "TRUE" : "FALSE")
  : v instanceof Date ? `'${v.toISOString()}'` : typeof v === "object" ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : `'${String(v).replace(/'/g, "''")}'`;
const orden = (t: string) => t === "anios_lectivos" ? "anio" : t === "estudiante_apoderados" ? "estudiante_id" : t === "matricula_documentos" ? "matricula_id, documento" : "id";

/** Ejecuta una etapa y escribe en archivos SOLO las filas que esa etapa agregó. */
async function volcar<T>(prefijo: string, titulo: string, verificacion: string, etapa: () => Promise<T>): Promise<{ resultado: T; archivos: number }> {
  const antes = new Map<string, Set<string>>();
  for (const t of TABLAS) antes.set(t, new Set((await ejecutar(`select * from "${t}"`)).map(firma)));
  const aulasAntes = await ejecutar("select id, docente_tutor_id from aulas");
  const resultado = await etapa();

  const sentencias: string[] = [];
  const tutorias: string[] = [];
  for (const a of await ejecutar("select id, codigo, docente_tutor_id from aulas order by id")) {
    const previo = aulasAntes.find((x) => x.id === a.id);
    if (a.docente_tutor_id !== null && previo?.docente_tutor_id !== a.docente_tutor_id) {
      tutorias.push(`UPDATE aulas SET docente_tutor_id = ${a.docente_tutor_id} WHERE codigo = '${a.codigo}';\n`);
    }
  }
  for (const t of TABLAS) {
    const nuevas = (await ejecutar(`select * from "${t}" order by ${orden(t)}`)).filter((f) => !antes.get(t)!.has(firma(f)));
    if (!nuevas.length) continue;
    const cols = Object.keys(nuevas[0]!);
    for (let i = 0; i < nuevas.length; i += FILAS_POR_INSERT) {
      const lote = nuevas.slice(i, i + FILAS_POR_INSERT);
      sentencias.push(`INSERT INTO "${t}" (${cols.map((x) => `"${x}"`).join(", ")}) VALUES\n  ${lote.map((f) => `(${cols.map((x) => lit(f[x])).join(", ")})`).join(",\n  ")};\n`);
    }
    if (cols.includes("id")) sentencias.push(`SELECT setval(pg_get_serial_sequence('public.${t}', 'id'), (SELECT max(id) FROM "${t}")) AS ${t}_ultimo_id;\n`);
    if (t === "docentes") sentencias.push(...tutorias); // los tutores existen recién después de insertar los docentes
  }

  const partes: string[][] = [[]];
  let tam = 0;
  for (const s of sentencias) {
    if (tam + s.length > TAM_MAX && partes.at(-1)!.length) { partes.push([]); tam = 0; }
    partes.at(-1)!.push(s); tam += s.length;
  }
  const n = (x: number) => String(x).padStart(2, "0");
  partes.forEach((p, i) => {
    const cab = `-- SGP-MPS 2027 · ${titulo} · parte ${i + 1} de ${partes.length}\n-- Ejecutar en una rama de PRUEBA de Neon, en orden. No usar en producción.\n\n`;
    writeFileSync(join(salida, `${prefijo}_${n(i + 1)}_de_${n(partes.length)}.sql`), cab + p.join("\n") + (i === partes.length - 1 ? `\n${verificacion}\n` : ""));
  });
  return { resultado, archivos: partes.length };
}

const e1 = await volcar("3_prueba", "DATOS FICTICIOS DE PRUEBA 2025-2026", `-- Verificación: 11 docentes (con Willy), 150 alumnos, 117 matrículas 2025 y 130 en 2026
SELECT (SELECT count(*) FROM docentes) AS docentes, (SELECT count(*) FROM estudiantes) AS alumnos,
       (SELECT count(*) FROM matriculas WHERE anio = 2025) AS matriculas_2025, (SELECT count(*) FROM matriculas WHERE anio = 2026) AS matriculas_2026;`, () => sembrarDatosPrueba(c.db));
const e2 = await volcar("4_complemento", "COMPLEMENTO: MATRÍCULA 2027 Y USUARIOS DOCENTE", `-- Verificación: matrículas 2027 por aula y usuarios Docente
SELECT a.codigo, count(*) AS matriculados_2027 FROM matriculas m JOIN aulas a ON a.id = m.aula_id WHERE m.anio = 2027 GROUP BY 1 ORDER BY 1;
SELECT count(*) AS usuarios_docente FROM usuarios WHERE rol = 'DOCENTE';`, () => completarDatosPrueba(c.db));
await c.cerrar();

const r = e1.resultado, k = e2.resultado;
console.log(`✔ ${e1.archivos} archivos 3_prueba_* y ${e2.archivos} archivos 4_complemento_* en ${salida}`);
console.log(`  ${r.docentes} docentes · ${r.alumnos} alumnos · ${r.matriculas} matrículas 2025-2026 · ${r.cuotas} cuotas · ${r.pagos} pagos · ${r.descuentos} descuentos`);
console.log(`  2027: ${k.matriculas2027} matriculados · ${k.sinMatricularPorDeuda} sin matricular por deuda 2026 · ${k.egresados} egresados de 6.°\n`);
console.log("  CLAVES TEMPORALES DE LOS DOCENTES (una sola vez; cada uno debe cambiarla al ingresar):\n");
for (const u of k.usuariosDocente) console.log(`  ${u.dni}  ${u.clave}   ${u.nombres}`);
