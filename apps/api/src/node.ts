/** Servidor Node: desarrollo local o despliegue en un VPS. */
import { serve } from "@hono/node-server";
import { crearApp } from "./app";
import { conectarNode, migrar } from "./db/node-client";
import { CARPETA_MIGRACIONES, DIR_PGLITE } from "./db/ruta";
import type { Env } from "./lib/env";

const env: Env = {
  JWT_SECRET: process.env.JWT_SECRET ?? "",
  DATABASE_URL: process.env.DATABASE_URL,
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? "*",
  ENVIRONMENT: (process.env.ENVIRONMENT as Env["ENVIRONMENT"]) ?? "development",
  FECHA_SISTEMA: process.env.FECHA_SISTEMA || undefined,
  IA_ENCRYPTION_KEY: process.env.IA_ENCRYPTION_KEY || undefined,
};
if (env.JWT_SECRET.length < 16) {
  console.error("✖ Defina JWT_SECRET (mínimo 16 caracteres) en apps/api/.env");
  process.exit(1);
}

const conexion = await conectarNode({ databaseUrl: env.DATABASE_URL, dataDir: DIR_PGLITE });
await migrar(conexion, CARPETA_MIGRACIONES); // idempotente: aplica solo las migraciones pendientes
const app = crearApp(async () => conexion, { compartida: true });

const puerto = Number(process.env.PORT ?? 8787);
serve({ fetch: (req) => app.fetch(req, env), port: puerto }, () => {
  console.log(`✔ API SGP-MPS 2027 en http://localhost:${puerto}  (BD: ${conexion.modo}${env.FECHA_SISTEMA ? `, fecha simulada ${env.FECHA_SISTEMA}` : ""})`);
});
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, async () => { await conexion.cerrar(); process.exit(0); });
