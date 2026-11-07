import { conectarNode, migrar } from "./node-client";
import { CARPETA_MIGRACIONES, DIR_PGLITE } from "./ruta";

const c = await conectarNode({ databaseUrl: process.env.DATABASE_URL, dataDir: DIR_PGLITE });
await migrar(c, CARPETA_MIGRACIONES);
console.log(`✔ Migraciones aplicadas (${c.modo}${c.modo === "pglite" ? `: ${DIR_PGLITE}` : ""}).`);
await c.cerrar();
