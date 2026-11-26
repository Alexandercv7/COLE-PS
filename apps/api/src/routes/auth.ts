import { Hono } from "hono";
import { sign } from "hono/jwt";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, eq, gt } from "drizzle-orm";
import { schema } from "../db/client";
import { auditar } from "../lib/audit";
import { hashPassword, passwordValida, sha256Hex, tokenAleatorio, verifyPassword } from "../lib/security";
import { DNI_RE } from "../lib/rules";
import { ipDe, requiereSesion, type AppEnv } from "../middleware/auth";

const MAX_INTENTOS = 5;
const BLOQUEO_MIN = 15;
const SESION_HORAS = 8;
const GENERICO = "Credenciales inválidas.";

export const auth = new Hono<AppEnv>();

auth.post("/login", zValidator("json", z.object({
  dni: z.string().regex(DNI_RE), password: z.string().min(1), rol: z.enum(schema.rolEnum.enumValues),
})), async (c) => {
  const db = c.get("db");
  const { dni, password, rol } = c.req.valid("json");
  const ip = ipDe(c);
  const [u] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.dni, dni)).limit(1);
  const ahora = new Date();

  if (u?.bloqueadoHasta && u.bloqueadoHasta > ahora) {
    await auditar(db, { usuarioId: u.id, usuarioDni: dni, accion: "LOGIN", resultado: "DENEGADO", detalle: { motivo: "bloqueado" }, ip });
    return c.json({ error: "Cuenta bloqueada temporalmente. Intente nuevamente más tarde." }, 423);
  }

  const passOk = u ? await verifyPassword(password, u.passwordHash) : (await hashPassword(password, 1000), false);
  if (!u || !u.activo || !passOk || u.rol !== rol) {
    if (u) {
      const intentos = u.intentosFallidos + 1;
      const bloquear = intentos >= MAX_INTENTOS;
      await db.update(schema.usuarios).set({
        intentosFallidos: bloquear ? 0 : intentos,
        bloqueadoHasta: bloquear ? new Date(ahora.getTime() + BLOQUEO_MIN * 60_000) : u.bloqueadoHasta,
      }).where(eq(schema.usuarios.id, u.id));
    }
    await auditar(db, { usuarioId: u?.id, usuarioDni: dni, accion: "LOGIN", resultado: "ERROR", ip });
    return c.json({ error: GENERICO }, 401);
  }

  await db.update(schema.usuarios).set({ intentosFallidos: 0, bloqueadoHasta: null }).where(eq(schema.usuarios.id, u.id));
  const token = await sign({
    sub: u.id, dni: u.dni, nombres: u.nombres, rol: u.rol, docenteId: u.docenteId,
    exp: Math.floor(ahora.getTime() / 1000) + SESION_HORAS * 3600,
    ...(u.debeCambiarClave ? { cc: true } : {}),
  }, c.env.JWT_SECRET, "HS256");
  await auditar(db, { usuarioId: u.id, usuarioDni: dni, accion: "LOGIN", ip });
  return c.json({ token, usuario: { id: u.id, dni: u.dni, nombres: u.nombres, rol: u.rol }, debeCambiarClave: u.debeCambiarClave });
});

/** Cambio de clave del propio usuario (obligatorio tras una clave temporal). Devuelve un token nuevo. */
auth.post("/cambiar-clave", requiereSesion, zValidator("json", z.object({ actual: z.string().min(1), nueva: z.string() })), async (c) => {
  const db = c.get("db"); const yo = c.get("usuario"); const { actual, nueva } = c.req.valid("json");
  const [u] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.id, yo.id)).limit(1);
  if (!u || !u.activo || !(await verifyPassword(actual, u.passwordHash))) {
    await auditar(db, { usuarioId: yo.id, usuarioDni: yo.dni, accion: "CAMBIAR_CLAVE", resultado: "ERROR", ip: ipDe(c) });
    return c.json({ error: "La clave actual no es correcta." }, 400);
  }
  if (!passwordValida(nueva)) return c.json({ error: "La nueva clave debe tener al menos 8 caracteres con letras y números." }, 400);
  if (nueva === actual) return c.json({ error: "La nueva clave debe ser distinta de la actual." }, 400);
  await db.update(schema.usuarios).set({ passwordHash: await hashPassword(nueva), debeCambiarClave: false }).where(eq(schema.usuarios.id, u.id));
  await auditar(db, { usuarioId: u.id, usuarioDni: u.dni, accion: "CAMBIAR_CLAVE", ip: ipDe(c) });
  const token = await sign({ sub: u.id, dni: u.dni, nombres: u.nombres, rol: u.rol, docenteId: u.docenteId,
    exp: Math.floor(Date.now() / 1000) + SESION_HORAS * 3600 }, c.env.JWT_SECRET, "HS256");
  return c.json({ token, usuario: { id: u.id, dni: u.dni, nombres: u.nombres, rol: u.rol } });
});

auth.get("/me", requiereSesion, (c) => c.json({ usuario: c.get("usuario") }));

/** Solicita recuperación. Siempre responde igual. En desarrollo devuelve el token (no hay correo aún). */
auth.post("/recuperar", zValidator("json", z.object({ dni: z.string().regex(DNI_RE) })), async (c) => {
  const db = c.get("db");
  const { dni } = c.req.valid("json");
  const [u] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.dni, dni)).limit(1);
  let tokenDev: string | undefined;
  if (u && u.activo) {
    const token = tokenAleatorio();
    await db.insert(schema.tokensRecuperacion).values({
      usuarioId: u.id, tokenHash: await sha256Hex(token), expiraEn: new Date(Date.now() + 30 * 60_000),
    });
    if (c.env.ENVIRONMENT !== "production") tokenDev = token;
  }
  await auditar(db, { usuarioId: u?.id, usuarioDni: dni, accion: "RECUPERAR_SOLICITUD", ip: ipDe(c) });
  return c.json({ mensaje: "Si el usuario existe, recibirá las instrucciones de recuperación.", ...(tokenDev ? { tokenDev } : {}) });
});

auth.post("/restablecer", zValidator("json", z.object({ token: z.string().min(10), password: z.string() })), async (c) => {
  const db = c.get("db");
  const { token, password } = c.req.valid("json");
  if (!passwordValida(password)) return c.json({ error: "La contraseña debe tener al menos 8 caracteres con letras y números." }, 400);
  const hash = await sha256Hex(token);
  const [t] = await db.select().from(schema.tokensRecuperacion).where(and(
    eq(schema.tokensRecuperacion.tokenHash, hash), eq(schema.tokensRecuperacion.usado, false),
    gt(schema.tokensRecuperacion.expiraEn, new Date()),
  )).limit(1);
  if (!t) return c.json({ error: "El enlace de recuperación no es válido o venció." }, 400);
  await db.update(schema.usuarios).set({
    passwordHash: await hashPassword(password), intentosFallidos: 0, bloqueadoHasta: null,
  }).where(eq(schema.usuarios.id, t.usuarioId));
  await db.update(schema.tokensRecuperacion).set({ usado: true }).where(eq(schema.tokensRecuperacion.id, t.id));
  await auditar(db, { usuarioId: t.usuarioId, accion: "RECUPERAR_CONFIRMADA", ip: ipDe(c) });
  return c.json({ mensaje: "Contraseña actualizada." });
});
