import { schema, type Conexion, type Db } from "./client";

/**
 * Servidor Node (local o VPS):
 *  - con DATABASE_URL usa PostgreSQL (node-postgres);
 *  - sin DATABASE_URL usa PGlite, un PostgreSQL embebido que guarda en disco (no requiere instalación).
 */
export async function conectarNode(opts: { databaseUrl?: string; dataDir?: string } = {}): Promise<Conexion> {
  if (opts.databaseUrl) {
    const { default: pg } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const pool = new pg.Pool({ connectionString: opts.databaseUrl });
    return { db: drizzle(pool, { schema }) as unknown as Db, cerrar: () => pool.end(), modo: "postgres" };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  if (opts.dataDir) (await import("node:fs")).mkdirSync(opts.dataDir.replace(/\/[^/]*$/, ""), { recursive: true });
  const cliente = new PGlite(opts.dataDir); // undefined => memoria (pruebas)
  await cliente.waitReady;
  return { db: drizzle(cliente, { schema }) as unknown as Db, cerrar: () => cliente.close(), modo: "pglite" };
}

/** Ejecuta las migraciones versionadas de src/db/migrations. */
export async function migrar(conexion: Conexion, carpeta: string): Promise<void> {
  if (conexion.modo === "pglite") {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(conexion.db as never, { migrationsFolder: carpeta });
  } else if (conexion.modo === "postgres") {
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(conexion.db as never, { migrationsFolder: carpeta });
  } else {
    throw new Error("Las migraciones se ejecutan desde Node (npm run db:migrate), no desde el Worker.");
  }
}
