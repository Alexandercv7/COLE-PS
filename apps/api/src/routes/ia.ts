import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import { auditar } from "../lib/audit";
import { fechaSistema } from "../lib/env";
import { detectarFiltro, ejemplosIA, esConsultaDelSistema, esConsultaEstudiante, fechasEnPregunta, MENSAJE_FUERA_DE_ALCANCE, mencionaAlumno, responderLocal } from "../lib/iaLocal";
import { HERRAMIENTAS_IA } from "../lib/iaTools";
import { probarProveedor, responderExterno } from "../lib/iaExterno";
import { cifrarSecreto, descifrarSecreto } from "../lib/secretos";
import { LECTURA_BI_IA, ipDe, requiereRol, requiereSesion, type AppEnv } from "../middleware/auth";

export const ia = new Hono<AppEnv>();
ia.use("*", requiereSesion);

const PROVEEDORES = {
  LOCAL: { nombre: "Modo local (sin IA externa)", endpoint: "", modelo: "" },
  OPENAI: { nombre: "OpenAI", endpoint: "https://api.openai.com/v1", modelo: "gpt-4o-mini" },
  OPENROUTER: { nombre: "OpenRouter", endpoint: "https://openrouter.ai/api/v1", modelo: "openai/gpt-4o-mini" },
  GROQ: { nombre: "Groq", endpoint: "https://api.groq.com/openai/v1", modelo: "llama-3.3-70b-versatile" },
  DEEPSEEK: { nombre: "DeepSeek", endpoint: "https://api.deepseek.com", modelo: "deepseek-flash" },
  GEMINI: { nombre: "Google Gemini", endpoint: "https://generativelanguage.googleapis.com/v1beta/openai", modelo: "gemini-3.8-flash" },
} as const;

type Proveedor = keyof typeof PROVEEDORES;
const GESTION_IA = ["DIRECCION", "PROMOTORIA"] as const;

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use el formato AAAA-MM-DD.")
  .refine((v) => { const d = new Date(`${v}T00:00:00Z`); return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; }, "La fecha no existe.");
const consultaSchema = z.object({
  pregunta: z.string().trim().min(3, "Escriba una pregunta.").max(500),
  fechaCorte: fecha.optional(),
  gradoId: z.number().int().positive().optional(),
  aulaId: z.number().int().positive().optional(),
});
const configSchema = z.object({
  proveedor: z.enum(["LOCAL", "OPENAI", "OPENROUTER", "GROQ", "DEEPSEEK", "GEMINI"]),
  modelo: z.string().trim().max(120).optional().or(z.literal("")),
  endpoint: z.string().trim().url("Ingrese una URL válida.").optional().or(z.literal("")),
  apiKey: z.string().trim().min(10, "La API Key es demasiado corta.").max(300).optional().or(z.literal("")),
  activo: z.boolean().default(true),
});
const feedbackSchema = z.object({
  consultaId: z.number().int().positive(),
  valor: z.union([z.literal(1), z.literal(-1)]),
  comentario: z.string().trim().max(500).optional(),
});

const secreto = (env: AppEnv["Bindings"]) => env.IA_ENCRYPTION_KEY || env.JWT_SECRET;

/** Traduce el error técnico del proveedor a un mensaje apto para el usuario. */
function mensajeErrorProveedor(err: unknown, proveedor: string): string {
  const raw = String((err as Error)?.message ?? err);
  const nombre = PROVEEDORES[proveedor as Proveedor]?.nombre ?? proveedor;
  if (/503|high demand|UNAVAILABLE/i.test(raw)) return `${nombre} está temporalmente saturado (503).`;
  if (/429|rate limit|quota/i.test(raw)) return `Se agotó la cuota de ${nombre} (429).`;
  if (/401|403|api key|permission/i.test(raw)) return `La API Key de ${nombre} no es válida o no tiene permisos.`;
  if (/404|no longer available|not found/i.test(raw)) return `El modelo configurado en ${nombre} no existe o ya no está disponible.`;
  if (/no se pudo conectar/i.test(raw)) return `No se pudo conectar con ${nombre}.`;
  if (/no respondió en/i.test(raw)) return `${nombre} no respondió a tiempo.`;
  return `No se pudo usar ${nombre}.`;
}

async function leerConfig(db: Db) {
  const [c] = await db.select().from(schema.configuracionIa).orderBy(desc(schema.configuracionIa.id)).limit(1);
  return c ?? null;
}

function configPublica(c: Awaited<ReturnType<typeof leerConfig>>) {
  if (!c) return null;
  return {
    proveedor: c.proveedor as Proveedor,
    modelo: c.modelo,
    endpoint: c.endpoint,
    activo: c.activo,
    tieneApiKey: !!c.apiKeyCifrada,
    actualizadoEn: c.actualizadoEn,
  };
}

function listaProveedores(c: Awaited<ReturnType<typeof leerConfig>>) {
  return Object.entries(PROVEEDORES).map(([id, p]) => ({
    id,
    nombre: p.nombre,
    disponible: id !== "WORKERS_AI",
    configurado: !!c && c.proveedor === id && (id === "LOCAL" || !!c.apiKeyCifrada),
  }));
}

/** Estado del asistente: local o proveedor externo activo. */
ia.get("/estado", requiereRol(...LECTURA_BI_IA), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const config = await leerConfig(db);
  const externa = !!config && config.activo && config.proveedor !== "LOCAL" && !!config.apiKeyCifrada;
  const limiteAula = u.rol === "DOCENTE" ? " Su acceso está limitado a su aula asignada." : "";
  return c.json({
    modo: externa ? "EXTERNO" : "LOCAL",
    proveedor: externa ? config!.proveedor : "LOCAL",
    modelo: externa ? config!.modelo : null,
    iaExterna: externa,
    alcance: u.rol === "DOCENTE" ? "AULA" : "INSTITUCION",
    fechaSistema: fechaSistema(c.env),
    mensaje: (externa
      ? `Proveedor externo configurado: ${config!.proveedor} / ${config!.modelo}. Las consultas generales y los datos agregados usan la IA externa; las consultas individuales de alumnos se resuelven en local por privacidad. Si el proveedor falla, el asistente responde en modo local.`
      : "Modo local activo: responde con herramientas autorizadas y no requiere API key. Puede configurar un proveedor externo con su API Key.") + limiteAula,
    proveedores: listaProveedores(config),
    herramientas: HERRAMIENTAS_IA,
    ejemplos: ejemplosIA(fechaSistema(c.env)),
  });
});

ia.get("/herramientas", requiereRol(...LECTURA_BI_IA), async (c) => c.json({ herramientas: HERRAMIENTAS_IA }));

/** Configuración del proveedor (solo Dirección y Promotoría). La API Key nunca se devuelve. */
ia.get("/config", requiereRol(...GESTION_IA), async (c) => {
  const config = await leerConfig(c.get("db"));
  return c.json({ config: configPublica(config), proveedores: listaProveedores(config) });
});

ia.put("/config", requiereRol(...GESTION_IA), zValidator("json", configSchema), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const d = c.req.valid("json");
  const actual = await leerConfig(db);
  const esLocal = d.proveedor === "LOCAL";
  const mismaClave = actual?.proveedor === d.proveedor;
  const apiKeyCifrada = esLocal
    ? null
    : d.apiKey
      ? await cifrarSecreto(d.apiKey, secreto(c.env))
      : mismaClave ? actual?.apiKeyCifrada ?? null : null;

  if (!esLocal && !apiKeyCifrada) {
    return c.json({ error: "Para un proveedor externo debe registrar una API Key." }, 400);
  }

  const valores = {
    proveedor: d.proveedor,
    modelo: esLocal ? null : (d.modelo || PROVEEDORES[d.proveedor].modelo),
    endpoint: esLocal ? null : (d.endpoint || PROVEEDORES[d.proveedor].endpoint),
    apiKeyCifrada,
    activo: esLocal ? true : d.activo,
    actualizadoEn: new Date(),
  };

  if (actual) {
    await db.update(schema.configuracionIa).set(valores).where(eq(schema.configuracionIa.id, actual.id));
  } else {
    await db.insert(schema.configuracionIa).values(valores);
  }

  await auditar(db, {
    usuarioId: u.id, usuarioDni: u.dni, accion: "IA_CONFIG", entidad: "configuracion_ia",
    detalle: { proveedor: d.proveedor, modelo: valores.modelo, endpoint: valores.endpoint, activo: valores.activo },
    ip: ipDe(c),
  });

  return c.json({ ok: true, config: configPublica(await leerConfig(db)) });
});

/** Prueba de conexión con el proveedor configurado. */
ia.post("/probar", requiereRol(...GESTION_IA), async (c) => {
  const db = c.get("db");
  const config = await leerConfig(db);
  if (!config || config.proveedor === "LOCAL") {
    return c.json({ ok: true, modo: "LOCAL", mensaje: "El modo local está activo y no requiere conexión externa." });
  }
  if (!config.apiKeyCifrada) return c.json({ error: "No hay API Key configurada." }, 400);
  try {
    const apiKey = await descifrarSecreto(config.apiKeyCifrada, secreto(c.env));
    await probarProveedor({
      proveedor: config.proveedor, modelo: config.modelo ?? "",
      endpoint: config.endpoint ?? "", apiKey,
    });
    return c.json({ ok: true, modo: "EXTERNO", proveedor: config.proveedor, modelo: config.modelo });
  } catch (err) {
    return c.json({ ok: false, error: mensajeErrorProveedor(err, config.proveedor) }, 502);
  }
});

/** REQ-21: historial de consultas del usuario o de toda la institución. */
ia.get("/historial", requiereRol(...LECTURA_BI_IA), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const verTodo = ["DIRECCION", "PROMOTORIA"].includes(u.rol);
  const filas = await db.select().from(schema.consultasIa)
    .where(verTodo ? undefined : eq(schema.consultasIa.usuarioId, u.id))
    .orderBy(desc(schema.consultasIa.id)).limit(30);
  return c.json({ total: filas.length, filas });
});

/** Feedback del usuario sobre una respuesta concreta. */
ia.post("/feedback", requiereRol(...LECTURA_BI_IA), zValidator("json", feedbackSchema), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const d = c.req.valid("json");
  const [consulta] = await db.select({ usuarioId: schema.consultasIa.usuarioId })
    .from(schema.consultasIa).where(eq(schema.consultasIa.id, d.consultaId)).limit(1);
  if (!consulta) return c.json({ error: "Consulta no encontrada." }, 404);
  if (consulta.usuarioId !== u.id) return c.json({ error: "No puede calificar una consulta de otro usuario." }, 403);

  await db.insert(schema.feedbackIa).values({
    consultaId: d.consultaId, usuarioId: u.id, valor: d.valor, comentario: d.comentario ?? null,
  }).onConflictDoUpdate({
    target: [schema.feedbackIa.consultaId, schema.feedbackIa.usuarioId],
    set: { valor: d.valor, comentario: d.comentario ?? null, creadoEn: new Date() },
  });

  await auditar(db, {
    usuarioId: u.id, usuarioDni: u.dni, accion: "IA_FEEDBACK", entidad: "feedback_ia",
    entidadId: d.consultaId, detalle: { valor: d.valor, comentario: d.comentario ?? null }, ip: ipDe(c),
  });
  return c.json({ ok: true, valor: d.valor });
});

/** REQ-19 / REQ-20: consulta en lenguaje natural con herramientas autorizadas. */
ia.post("/consultar", requiereRol(...LECTURA_BI_IA), zValidator("json", consultaSchema), async (c) => {
  const db = c.get("db");
  const u = c.get("usuario");
  const d = c.req.valid("json");
  const enTexto = fechasEnPregunta(d.pregunta);
  if (enTexto.invalidas.length) return c.json({ error: `La fecha ${enTexto.invalidas[0]} no es válida. Escríbala como DD/MM/AAAA.` }, 400);
  // Fecha de corte: la última fecha escrita en la pregunta; si no hay, la fecha vigente del sistema.
  const fechaCorte = d.fechaCorte ?? enTexto.validas.at(-1) ?? fechaSistema(c.env);
  const filtro = d.gradoId || d.aulaId ? null : await detectarFiltro(db, d.pregunta);
  let aulasPermitidas: number[] | undefined;
  if (u.rol === "DOCENTE") {
    const asignadas = await db.select({ id: schema.aulas.id }).from(schema.aulas)
      .where(eq(schema.aulas.docenteTutorId, u.docenteId ?? -1));
    aulasPermitidas = asignadas.map((a) => a.id);
  }
  const ctx = {
    fechaCorte, gradoId: d.gradoId ?? null, aulaId: d.aulaId ?? filtro?.aulaId ?? null,
    gradoIds: filtro?.gradoIds ?? null, filtroEtiqueta: filtro?.etiqueta,
    rol: u.rol, aulasPermitidas,
  };
  const config = await leerConfig(db);
  const externa = !!config && config.activo && config.proveedor !== "LOCAL" && !!config.apiKeyCifrada;
  // Las consultas individuales de alumnos se resuelven en local y nunca se envían al proveedor externo.
  const consultaIndividual = esConsultaEstudiante(d.pregunta) || await mencionaAlumno(db, d.pregunta);
  const usarExterna = externa && !consultaIndividual;
  if (!consultaIndividual && !esConsultaDelSistema(d.pregunta)) {
    const inicioFuera = Date.now();
    const [fuera] = await db.insert(schema.consultasIa).values({
      usuarioId: u.id, usuarioDni: u.dni, pregunta: d.pregunta, respuesta: MENSAJE_FUERA_DE_ALCANCE,
      proveedor: "LOCAL", modo: "FUERA_DE_ALCANCE", herramientas: [] as never, duracionMs: Date.now() - inicioFuera,
    }).returning({ id: schema.consultasIa.id });
    await auditar(db, {
      usuarioId: u.id, usuarioDni: u.dni, accion: "IA_CONSULTA", entidad: "consulta_ia", entidadId: fuera!.id,
      detalle: { pregunta: d.pregunta, herramientas: [], modo: "FUERA_DE_ALCANCE", proveedor: "LOCAL", consultaIndividual },
      ip: ipDe(c),
    });
    return c.json({
      id: fuera!.id, fechaCorte, respuesta: MENSAJE_FUERA_DE_ALCANCE, herramienta: null, herramientas: [], datos: null,
      fuente: { herramienta: null, herramientas: [], fechaCorte, filtros: { gradoId: d.gradoId ?? null, aulaId: d.aulaId ?? null, aulasPermitidas: aulasPermitidas ?? null }, modo: "FUERA_DE_ALCANCE", proveedor: "LOCAL" },
      modo: "FUERA_DE_ALCANCE", proveedor: "LOCAL", iaExterna: false, aviso: null, duracionMs: Date.now() - inicioFuera,
    });
  }
  const inicio = Date.now();

  let respuesta: string;
  let herramientas: string[] = [];
  let datos: unknown = null;
  let modo = "LOCAL";
  let proveedor = "LOCAL";
  let aviso: string | null = null;
  let errorProveedor: string | null = null;

  if (usarExterna) {
    try {
      const apiKey = await descifrarSecreto(config!.apiKeyCifrada!, secreto(c.env));
      const cfg = {
        proveedor: config!.proveedor, modelo: config!.modelo ?? "",
        endpoint: config!.endpoint ?? "", apiKey,
      };
      const r = await responderExterno(db, cfg, d.pregunta, ctx).catch(async (err) => {
        if (!/503|high demand|UNAVAILABLE/i.test(String((err as Error)?.message ?? err))) throw err;
        await new Promise<void>((ok) => setTimeout(ok, 1200));
        return responderExterno(db, cfg, d.pregunta, ctx);
      });
      respuesta = r.respuesta;
      herramientas = r.herramientas;
      datos = r.datos[0] ?? null;   // mismo formato que el modo local: un objeto, no una lista
      modo = "EXTERNO";
      proveedor = config!.proveedor;
    } catch (err) {
      errorProveedor = String((err as Error)?.message ?? err).slice(0, 500);
      const r = await responderLocal(db, d.pregunta, ctx);
      respuesta = r.respuesta;
      herramientas = r.herramientas;
      datos = r.datos;
      modo = "LOCAL_FALLBACK";
      aviso = `${mensajeErrorProveedor(err, config!.proveedor)} Se respondió en modo local.`;
    }
  } else {
    const r = await responderLocal(db, d.pregunta, ctx);
    respuesta = r.respuesta;
    herramientas = r.herramientas;
    datos = r.datos;
  }

  const duracionMs = Date.now() - inicio;
  const [consulta] = await db.insert(schema.consultasIa).values({
    usuarioId: u.id, usuarioDni: u.dni, pregunta: d.pregunta, respuesta,
    proveedor, modo, herramientas: herramientas as never, duracionMs,
  }).returning({ id: schema.consultasIa.id });

  await auditar(db, {
    usuarioId: u.id, usuarioDni: u.dni, accion: "IA_CONSULTA", entidad: "consulta_ia",
    entidadId: consulta!.id,
    detalle: { pregunta: d.pregunta, herramientas, modo, proveedor, aviso, errorProveedor, consultaIndividual },
    ip: ipDe(c),
  });

  return c.json({
    id: consulta!.id, fechaCorte, respuesta, herramienta: herramientas[0] ?? null, herramientas, datos,
    fuente: {
      herramienta: herramientas[0] ?? null,
      herramientas,
      fechaCorte,
      filtros: {
        gradoId: d.gradoId ?? null,
        aulaId: d.aulaId ?? null,
        aulasPermitidas: aulasPermitidas ?? null,
      },
      modo,
      proveedor,
    },
    modo, proveedor, iaExterna: modo === "EXTERNO", aviso, duracionMs,
  });
});
