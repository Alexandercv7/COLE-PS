import { createMiddleware } from "hono/factory";
import { verify } from "hono/jwt";
import type { Env, UsuarioSesion } from "../lib/env";
import type { Rol } from "../db/schema";
import type { Db } from "../db/client";
import { ANIO_LECTIVO } from "../lib/rules";

export type AppEnv = { Bindings: Env; Variables: { db: Db; usuario: UsuarioSesion } };

export const ipDe = (c: { req: { header: (n: string) => string | undefined } }) =>
  c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

/** Exige un token Bearer válido y carga el usuario de la sesión. */
export const requiereSesion = createMiddleware<AppEnv>(async (c, next) => {
  const h = c.req.header("authorization");
  const token = h?.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return c.json({ error: "Sesión requerida." }, 401);
  try {
    const p = (await verify(token, c.env.JWT_SECRET, "HS256")) as Record<string, unknown>;
    c.set("usuario", {
      id: Number(p.sub), dni: String(p.dni), nombres: String(p.nombres), rol: p.rol as Rol,
      docenteId: (p.docenteId as number | null) ?? null, anio: ANIO_LECTIVO,
    });
    if (p.cc === true && !c.req.path.startsWith("/api/auth/")) {
      return c.json({ error: "Debe cambiar su clave temporal antes de continuar.", codigo: "CAMBIO_CLAVE" }, 403);
    }
  } catch {
    return c.json({ error: "Sesión inválida o vencida." }, 401);
  }
  await next();
});

/** Control de acceso por rol (REQ-01). */
export const requiereRol = (...roles: Rol[]) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!roles.includes(c.get("usuario").rol)) return c.json({ error: "No tiene permiso para esta operación." }, 403);
    await next();
  });

export const LECTURA: Rol[] = ["PROMOTORIA", "DIRECCION", "ADMINISTRACION", "DOCENTE", "SOPORTE"];
/** Quien registra y modifica (matrícula, estudiantes, pagos). Promotoría es solo lectura (SRS §5). */
export const GESTION: Rol[] = ["DIRECCION", "ADMINISTRACION"];
/** Nómina de estudiantes: el Docente ve solo la de sus aulas; Soporte no accede a datos de alumnos. */
export const LECTURA_ESTUDIANTES: Rol[] = ["PROMOTORIA", "DIRECCION", "ADMINISTRACION", "DOCENTE"];
/** Matrículas, pagos y deudas: sin Docente ni Soporte. */
export const LECTURA_FINANZAS: Rol[] = ["PROMOTORIA", "DIRECCION", "ADMINISTRACION"];
/** Dashboard BI y Asistente de IA. */
export const LECTURA_BI_IA: Rol[] = ["PROMOTORIA", "DIRECCION"];
/** Usuarios, estructura académica y anulaciones: solo la Dirección. */
export const SOLO_DIRECCION: Rol[] = ["DIRECCION"];
