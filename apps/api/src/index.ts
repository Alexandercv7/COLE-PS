/** Punto de entrada de Cloudflare Workers (producción). La base es Neon PostgreSQL. */
import { crearApp } from "./app";
import { conectarNeon } from "./db/client";

export default crearApp(async (env) => {
  if (!env.DATABASE_URL) throw new Error("Falta el secreto DATABASE_URL");
  return conectarNeon(env.DATABASE_URL);
});
