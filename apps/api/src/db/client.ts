import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export { schema };

export interface Conexion {
  db: Db;
  cerrar: () => Promise<void>;
  modo: "pglite" | "postgres" | "neon";
}

/** Cloudflare Workers: Neon con WebSocket (admite transacciones). Una conexión por solicitud. */
export async function conectarNeon(databaseUrl: string): Promise<Conexion> {
  const { Pool } = await import("@neondatabase/serverless");
  const { drizzle } = await import("drizzle-orm/neon-serverless");
  const pool = new Pool({ connectionString: databaseUrl });
  return { db: drizzle(pool, { schema }) as unknown as Db, cerrar: () => pool.end(), modo: "neon" };
}

