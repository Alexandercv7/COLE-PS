import { fileURLToPath } from "node:url";
export const CARPETA_MIGRACIONES = fileURLToPath(new URL("./migrations", import.meta.url));
export const DIR_PGLITE = process.env.PGLITE_DIR ?? "./.data/pglite";
