import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import type { Conexion } from "./db/client";
import type { Env } from "./lib/env";
import type { AppEnv } from "./middleware/auth";
import { auth } from "./routes/auth";
import { catalogo } from "./routes/catalogo";
import { estudiantes } from "./routes/estudiantes";
import { matriculas } from "./routes/matriculas";
import { auditoriaRoutes } from "./routes/auditoria";
import { migracion } from "./routes/migracion";
import { pagos } from "./routes/pagos";
import { deudas } from "./routes/deudas";
import { bi } from "./routes/bi";
import { usuariosRoutes } from "./routes/usuarios";
import { estructuraRoutes } from "./routes/estructura";
import { ia } from "./routes/ia";

/**
 * Fábrica de la aplicación. El mismo código corre en Node (local / VPS) y en Cloudflare Workers;
 * solo cambia cómo se obtiene la conexión a la base de datos.
 */
export function crearApp(obtenerConexion: (env: Env) => Promise<Conexion>, opts: { compartida?: boolean } = {}) {
  const app = new Hono<AppEnv>();

  app.use("*", secureHeaders());
  app.use("/api/*", async (c, next) => {
    const permitido = (c.env.CORS_ORIGIN ?? "*").split(",").map((s) => s.trim());
    return cors({ origin: permitido.includes("*") ? "*" : permitido, allowHeaders: ["Content-Type", "Authorization"], allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] })(c, next);
  });

  app.get("/api/salud", (c) => c.json({ ok: true, servicio: "sgp-mps-2027", entorno: c.env.ENVIRONMENT ?? "development" }));

  app.use("/api/*", async (c, next) => {
    if (c.req.path === "/api/salud") return next();
    const conexion = await obtenerConexion(c.env);
    c.set("db", conexion.db);
    try { await next(); } finally { if (!opts.compartida) c.executionCtx?.waitUntil?.(conexion.cerrar()); }
  });

  app.route("/api/auth", auth);
  app.route("/api/catalogo", catalogo);
  app.route("/api/estudiantes", estudiantes);
  app.route("/api/matriculas", matriculas);
  app.route("/api/auditoria", auditoriaRoutes);
  app.route("/api/migracion", migracion);
  app.route("/api/pagos", pagos);
  app.route("/api/deudas", deudas);
  app.route("/api/bi", bi);
  app.route("/api/ia", ia);
  app.route("/api/usuarios", usuariosRoutes);
app.route("/api/estructura", estructuraRoutes);

  app.notFound((c) => c.json({ error: "Ruta no encontrada." }, 404));
  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: "Error interno del servidor." }, 500);
  });
  return app;
}
