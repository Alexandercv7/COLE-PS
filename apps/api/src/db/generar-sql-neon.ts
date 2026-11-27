/**
 * Genera dos scripts SQL para pegar en el Editor SQL de la consola de Neon (sin instalar nada):
 *   1_estructura.sql      tablas, tipos, triggers y registro de migraciones (deja la base lista para futuras migraciones)
 *   2_datos_iniciales.sql estructura académica base y usuarios, con claves temporales aleatorias
 * Uso: npx tsx src/db/generar-sql-neon.ts [carpeta-salida]
 * Las claves temporales se imprimen una sola vez; los scripts contienen solo sus hashes.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { conectarNode, migrar } from "./node-client";
import { CARPETA_MIGRACIONES } from "./ruta";
import { sembrarProduccion } from "./seed";

const salida = process.argv[2] ?? "./neon-sql";
mkdirSync(salida, { recursive: true });

// ---- 1. Estructura ----
const journal = JSON.parse(readFileSync(join(CARPETA_MIGRACIONES, "meta/_journal.json"), "utf8")) as { entries: { tag: string; when: number }[] };
const partes: string[] = ["-- SGP-MPS 2027 · 1/2 · Estructura de la base (tablas, tipos y triggers)\n-- Pegar completo en Neon > SQL Editor y pulsar Run.\n"];
const registros: string[] = [];
for (const e of journal.entries) {
  const contenido = readFileSync(join(CARPETA_MIGRACIONES, `${e.tag}.sql`), "utf8");
  partes.push(`\n-- ===== ${e.tag} =====\n${contenido.trim()}\n`);
  registros.push(`('${createHash("sha256").update(contenido).digest("hex")}', ${e.when})`);
}
partes.push(`\n-- ===== Registro de migraciones (para que "npm run db:migrate" sepa que ya están aplicadas) =====
CREATE SCHEMA IF NOT EXISTS drizzle;
CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint);
INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES\n  ${registros.join(",\n  ")};\n
SELECT count(*) AS tablas_creadas FROM information_schema.tables WHERE table_schema = 'public';\n`);
writeFileSync(join(salida, "1_estructura.sql"), partes.join(""));

// ---- 2. Datos iniciales (se siembra en una base temporal en memoria y se vuelca como INSERT) ----
const c = await conectarNode(); // PGlite en memoria
await migrar(c, CARPETA_MIGRACIONES);
const usuarios = await sembrarProduccion(c.db);
const ejecutar = async (q: string) => ((await (c.db as any).execute(sql.raw(q))) as { rows: Record<string, unknown>[] }).rows;
const lit = (v: unknown): string => v === null || v === undefined ? "NULL" : typeof v === "number" || typeof v === "bigint" ? String(v) : typeof v === "boolean" ? (v ? "TRUE" : "FALSE")
  : v instanceof Date ? `'${v.toISOString()}'` : typeof v === "object" ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : `'${String(v).replace(/'/g, "''")}'`;

const tablas = (await ejecutar("select tablename from pg_tables where schemaname='public'")).map((r) => String(r.tablename));
const deps = await ejecutar(`select c.conrelid::regclass::text as hijo, c.confrelid::regclass::text as padre from pg_constraint c where c.contype='f' and c.connamespace='public'::regnamespace`);
const orden: string[] = []; const visitar = (t: string, pila = new Set<string>()) => {
  if (orden.includes(t) || pila.has(t)) return; pila.add(t);
  deps.filter((d) => String(d.hijo) === t && String(d.padre) !== t).forEach((d) => visitar(String(d.padre), pila)); orden.push(t);
}; tablas.forEach((t) => visitar(t));

const datos: string[] = ["-- SGP-MPS 2027 · 2/2 · Datos iniciales (aplicación en cero: estructura base y usuarios)\n-- Ejecutar DESPUÉS de 1_estructura.sql.\n"];
const resumen: string[] = [];
for (const t of orden) {
  const filas = await ejecutar(`select * from "${t}" order by 1`);
  if (!filas.length) continue;
  const cols = Object.keys(filas[0]!);
  datos.push(`\nINSERT INTO "${t}" (${cols.map((x) => `"${x}"`).join(", ")}) VALUES\n  ${filas.map((f) => `(${cols.map((x) => lit(f[x])).join(", ")})`).join(",\n  ")};\n`);
  const [serie] = cols.includes("id") ? await ejecutar(`select pg_get_serial_sequence('public.${t}', 'id') as s`) : [];
  if (serie?.s) datos.push(`SELECT setval('${serie.s}', (SELECT max(id) FROM "${t}"));\n`);
  resumen.push(`'${t}', (SELECT count(*) FROM "${t}")`);
}
datos.push(`\n-- Verificación: debe mostrar el conteo por tabla (estudiantes y matrículas no aparecen: están en cero)\nSELECT dni, nombres, rol, debe_cambiar_clave FROM usuarios ORDER BY id;\n`);
writeFileSync(join(salida, "2_datos_iniciales.sql"), datos.join(""));
await c.cerrar();

console.log(`✔ Scripts generados en ${salida}: 1_estructura.sql y 2_datos_iniciales.sql\n`);
console.log("  CLAVES TEMPORALES (se muestran una sola vez; cada persona debe cambiarla al ingresar):\n");
for (const u of usuarios) console.log(`  ${u.dni}  ${u.rol.padEnd(15)} ${u.clave}   ${u.nombres}`);
