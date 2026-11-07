import { rmSync } from "node:fs";
import { conectarNode, migrar } from "./node-client";
import { CARPETA_MIGRACIONES, DIR_PGLITE } from "./ruta";
import { sembrar } from "./seed";

if (process.env.DATABASE_URL) {
  console.error("✖ db:reset solo borra la base local (PGlite). Con DATABASE_URL hágalo manualmente.");
  process.exit(1);
}
rmSync(DIR_PGLITE, { recursive: true, force: true });
const c = await conectarNode({ dataDir: DIR_PGLITE });
await migrar(c, CARPETA_MIGRACIONES);
await sembrar(c.db, { demo: true });
console.log("✔ Base local reiniciada con datos de demostración.");
await c.cerrar();
