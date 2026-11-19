import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { schema } from "../db/client";
import { auditar } from "../lib/audit";
import { fechaSistema } from "../lib/env";
import { EJEMPLOS_IA, responderLocal } from "../lib/iaLocal";
import { HERRAMIENTAS_IA } from "../lib/iaTools";
import { LECTURA, ipDe, requiereRol, requiereSesion, type AppEnv } from "../middleware/auth";

export const ia = new Hono<AppEnv>();
ia.use("*", requiereSesion);

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use el formato AAAA-MM-DD.");
const consultaSchema = z.object({
  pregunta: z.string().trim().min(3, "Escriba una pregunta.").max(500),
  fechaCorte: fecha.optional(),
  gradoId: z.number().int().positive().optional(),
  aulaId: z.number().int().positive().optional(),
});

/** Estado del asistente y proveedores previstos. */
ia.get("/estado", requiereRol(...LECTURA), async (c) => {
  const fecha = fechaSistema(c.env);
  return c.json({
    modo: "LOCAL",
    proveedor: "LOCAL",
    iaExterna: false,
    fechaSistema: fecha,
    mensaje: "Modo local activo: responde con herramientas autorizadas y no requiere API key. Los proveedores externos quedan pendientes de credenciales.",
    proveedores: [
      { id: "LOCAL", nombre: "Modo local (sin IA externa)", disponible: true },
      { id: "GEMINI", nombre: "Google Gemini", disponible: false },
      { id: "GROQ", nombre: "Groq", disponible: false },
      { id: "OPENROUTER", nombre: "OpenRouter", disponible: false },
      { id: "OPENAI", nombre: "OpenAI", disponible: false },
      { id: "WORKERS_AI", nombre: "Cloudflare Workers AI", disponible: false },
    ],
    herramientas: HERRAMIENTAS_IA,
    ejemplos: EJEMPLOS_IA,
  });
});

ia.get("/herramientas", requiereRol(...LECTURA), async (c) => c.json({ herramientas: HERRAMIENTAS_IA }));

/** REQ-21: historial de consultas del usuario o de toda la institución. */
ia.get("/historial", requiereRol(...LECTURA), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const verTodo = ["DIRECCION", "PROMOTORIA"].includes(u.rol);
  const filas = await db.select().from(schema.consultasIa)
    .where(verTodo ? undefined : eq(schema.consultasIa.usuarioId, u.id))
    .orderBy(desc(schema.consultasIa.id)).limit(30);
  return c.json({ total: filas.length, filas });
});

/** REQ-19 / REQ-20: consulta en lenguaje natural con herramientas autorizadas. */
ia.post("/consultar", requiereRol(...LECTURA), zValidator("json", consultaSchema), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const d = c.req.valid("json");
  const fechaCorte = d.fechaCorte ?? fechaSistema(c.env);
  const inicio = Date.now();

  const r = await responderLocal(db, d.pregunta, { fechaCorte, gradoId: d.gradoId ?? null, aulaId: d.aulaId ?? null });
  const duracionMs = Date.now() - inicio;

  const [consulta] = await db.insert(schema.consultasIa).values({
    usuarioId: u.id, usuarioDni: u.dni, pregunta: d.pregunta, respuesta: r.respuesta,
    proveedor: "LOCAL", modo: "SIN_IA_EXTERNA", herramientas: r.herramientas as never,
    duracionMs,
  }).returning({ id: schema.consultasIa.id });

  await auditar(db, {
    usuarioId: u.id, usuarioDni: u.dni, accion: "IA_CONSULTA", entidad: "consulta_ia",
    entidadId: consulta!.id, detalle: { pregunta: d.pregunta, herramientas: r.herramientas, modo: "LOCAL" },
    ip: ipDe(c),
  });

  return c.json({
    id: consulta!.id, fechaCorte, ...r,
    modo: "LOCAL", proveedor: "LOCAL", iaExterna: false, duracionMs,
  });
});
