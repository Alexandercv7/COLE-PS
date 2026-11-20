import type { Rol } from "../db/schema";

/** Variables de entorno / bindings (Cloudflare Workers o Node local). */
export interface Env {
  JWT_SECRET: string;
  /** Cadena de conexión PostgreSQL (Neon en producción). Sin ella, el servidor local usa PGlite. */
  DATABASE_URL?: string;
  /** Orígenes permitidos por CORS, separados por coma. "*" solo en desarrollo. */
  CORS_ORIGIN?: string;
  ENVIRONMENT?: "development" | "production" | "test";
  /** Fecha fija AAAA-MM-DD para demostraciones y pruebas (simula estar dentro del plazo de matrícula). */
  FECHA_SISTEMA?: string;
  /** Secreto para cifrar la API Key de los proveedores de IA. Si falta, se deriva de JWT_SECRET. */
  IA_ENCRYPTION_KEY?: string;
}

export interface UsuarioSesion {
  id: number;
  dni: string;
  nombres: string;
  rol: Rol;
  docenteId: number | null;
  anio: number;
}

/** Fecha operativa AAAA-MM-DD (zona America/Lima, UTC-5) o la fijada en FECHA_SISTEMA. */
export function fechaSistema(env: Pick<Env, "FECHA_SISTEMA">, ahora: Date = new Date()): string {
  if (env.FECHA_SISTEMA) return env.FECHA_SISTEMA;
  return new Date(ahora.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);
}
