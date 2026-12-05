import type { Db } from "../db/client";
import {
  compararPeriodos, consultarDeudores, consultarEstudiantes, consultarMorosidad, consultarRecaudacion,
  generarReporte, type ContextoIA, type HerramientaIA, type ResultadoHerramienta,
} from "./iaTools";

export interface ConfigExterna {
  proveedor: string;
  modelo: string;
  endpoint: string;
  apiKey: string;
}

const TOOLS = [
  {
    type: "function",
    function: {
      name: "consultar_estudiantes",
      description: "Devuelve alumnos registrados y matriculados, su distribución por grado, nivel y condición, y la matrícula por aula.",
      parameters: {
        type: "object",
        properties: {
          gradoId: { type: "integer", description: "Filtro opcional por grado." },
          aulaId: { type: "integer", description: "Filtro opcional por aula." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "consultar_deudores",
      description: "Devuelve estudiantes con deuda vencida, saldo y antigüedad.",
      parameters: {
        type: "object",
        properties: {
          fechaCorte: { type: "string", description: "Fecha de corte AAAA-MM-DD." },
          gradoId: { type: "integer", description: "Filtro opcional por grado." },
          aulaId: { type: "integer", description: "Filtro opcional por aula." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "consultar_recaudacion",
      description: "Devuelve recaudación total, mensual y por grado a una fecha de corte.",
      parameters: {
        type: "object",
        properties: { fechaCorte: { type: "string", description: "Fecha de corte AAAA-MM-DD." } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "consultar_morosidad",
      description: "Devuelve la tasa de morosidad, deuda vencida y tramos de antigüedad.",
      parameters: {
        type: "object",
        properties: { fechaCorte: { type: "string", description: "Fecha de corte AAAA-MM-DD." } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "comparar_periodos",
      description: "Compara recaudación y deuda vencida entre dos fechas de corte.",
      parameters: {
        type: "object",
        properties: {
          fechaA: { type: "string", description: "Primera fecha AAAA-MM-DD." },
          fechaB: { type: "string", description: "Segunda fecha AAAA-MM-DD." },
        },
        required: ["fechaA", "fechaB"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generar_reporte",
      description: "Genera un reporte consolidado de recaudación, morosidad y deudores.",
      parameters: {
        type: "object",
        properties: { fechaCorte: { type: "string", description: "Fecha de corte AAAA-MM-DD." } },
      },
    },
  },
];

const SYSTEM = [
  "Eres el asistente del SGP-MPS 2027 de la I.E.P. María del Perpetuo Socorro.",
  "Respondes en español, de forma breve, natural y profesional.",
  "Solo respondes preguntas sobre el SGP-MPS: alumnos, matrículas, pagos, deudas, morosidad, recaudación, reportes y uso del sistema.",
  "Si la pregunta no trata del sistema o del colegio, responde que solo puedes ayudar con consultas del SGP-MPS y no respondas el tema pedido.",
  "Para cualquier cifra del colegio debes llamar a una herramienta autorizada; nunca inventes datos.",
  "No ejecutes SQL libre. Si falta un dato, pide una aclaración.",
  "Si una herramienta devuelve un corte, indica la fecha usada.",
  "No solicites ni reveles nombres ni DNI de alumnos; los datos individuales llegan anonimizados.",
  "Responde en texto plano, sin Markdown, sin asteriscos y sin tablas.",
].join(" ");

const limpiarTexto = (texto: string) => texto
  .replace(/\*\*(.*?)\*\*/g, "$1")
  .replace(/^#{1,6}\s+/gm, "")
  .trim();

const endpointChat = (endpoint: string) => {
  const base = endpoint.replace(/\/+$/, "");
  return base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
};

async function fetchTimeout(url: string, init: RequestInit, ms = 30000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (err) {
    if ((err as Error)?.name === "AbortError") {
      throw new Error(`El proveedor no respondió en ${Math.round(ms / 1000)} s.`);
    }
    throw new Error("No se pudo conectar con el proveedor (revise el endpoint y la red).");
  } finally {
    clearTimeout(timer);
  }
}

async function ejecutarHerramienta(db: Db, nombre: string, args: any, ctx: ContextoIA): Promise<ResultadoHerramienta> {
  const fechaCorte = typeof args?.fechaCorte === "string" ? args.fechaCorte : ctx.fechaCorte;
  if (nombre === "consultar_estudiantes") {
    return consultarEstudiantes(db, {
      ...ctx,
      gradoId: typeof args?.gradoId === "number" ? args.gradoId : ctx.gradoId,
      aulaId: typeof args?.aulaId === "number" ? args.aulaId : ctx.aulaId,
    });
  }
  if (nombre === "consultar_deudores") {
    return consultarDeudores(db, {
      ...ctx, fechaCorte,
      gradoId: typeof args?.gradoId === "number" ? args.gradoId : ctx.gradoId,
      aulaId: typeof args?.aulaId === "number" ? args.aulaId : ctx.aulaId,
    });
  }
  if (nombre === "consultar_recaudacion") return consultarRecaudacion(db, { ...ctx, fechaCorte });
  if (nombre === "consultar_morosidad") return consultarMorosidad(db, { ...ctx, fechaCorte });
  if (nombre === "comparar_periodos") {
    const a = typeof args?.fechaA === "string" ? args.fechaA : ctx.fechaCorte;
    const b = typeof args?.fechaB === "string" ? args.fechaB : ctx.fechaCorte;
    return compararPeriodos(db, a, b, ctx);
  }
  if (nombre === "generar_reporte") return generarReporte(db, { ...ctx, fechaCorte });
  throw new Error(`Herramienta no autorizada: ${nombre}`);
}

/** Quita nombres y DNI antes de enviar resultados de herramientas al proveedor externo. */
function anonimizarParaExterno(valor: unknown): unknown {
  const alias = new Map<string, string>();
  const recorrer = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(recorrer);
    if (!v || typeof v !== "object") return v;
    const salida: Record<string, unknown> = {};
    for (const [clave, dato] of Object.entries(v as Record<string, unknown>)) {
      if (clave === "dni" || clave === "estudianteDni" || clave === "apoderado") continue;
      if (clave === "estudiante" && typeof dato === "string") {
        if (!alias.has(dato)) alias.set(dato, `Estudiante ${alias.size + 1}`);
        salida[clave] = alias.get(dato);
      } else {
        salida[clave] = recorrer(dato);
      }
    }
    return salida;
  };
  return recorrer(valor);
}

export async function responderExterno(
  db: Db, config: ConfigExterna, pregunta: string, ctx: ContextoIA,
): Promise<{ respuesta: string; herramientas: HerramientaIA[]; datos: unknown[] }> {
  const url = endpointChat(config.endpoint);
  const messages: any[] = [
    { role: "system", content: SYSTEM },
    { role: "user", content: pregunta },
  ];
  const usadas = new Set<HerramientaIA>();
  const datos: unknown[] = [];

  for (let paso = 0; paso < 4; paso++) {
    const res = await fetchTimeout(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
        "HTTP-Referer": "https://github.com/Alexandercv7/COLE-PS",
        "X-Title": "SGP-MPS 2027",
      },
      body: JSON.stringify({
        model: config.modelo,
        messages,
        tools: TOOLS,
        tool_choice: "auto",
        temperature: 0.2,
      }),
    });
    if (!res.ok) {
      const detalle = (await res.text()).slice(0, 300);
      throw new Error(`${config.proveedor} respondió ${res.status}: ${detalle}`);
    }
    const json: any = await res.json();
    const msg = json?.choices?.[0]?.message;
    if (!msg) throw new Error("El proveedor devolvió una respuesta vacía.");

    if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) {
      messages.push(msg);
      for (const call of msg.tool_calls) {
        const nombre = call?.function?.name;
        let args: any = {};
        try { args = JSON.parse(call?.function?.arguments ?? "{}"); } catch { args = {}; }
        const resultado = await ejecutarHerramienta(db, nombre, args, ctx);
        usadas.add(resultado.herramienta);
        datos.push(resultado.datos);
        messages.push({
          role: "tool", tool_call_id: call.id,
          content: JSON.stringify(anonimizarParaExterno(resultado.datos)),
        });
      }
      continue;
    }

    return {
      respuesta: limpiarTexto(String(msg.content ?? "El proveedor no devolvió una respuesta final.")),
      herramientas: [...usadas],
      datos,
    };
  }

  throw new Error("El proveedor no completó la consulta después de 4 pasos.");
}

export async function probarProveedor(config: ConfigExterna): Promise<void> {
  const res = await fetchTimeout(endpointChat(config.endpoint), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.modelo,
      messages: [{ role: "user", content: "Responde solo: OK" }],
      max_tokens: 8,
      temperature: 0,
    }),
  }, 20000);
  if (!res.ok) {
    const detalle = (await res.text()).slice(0, 300);
    throw new Error(`${config.proveedor} respondió ${res.status}: ${detalle}`);
  }
  const json: any = await res.json();
  if (!json?.choices?.[0]?.message) throw new Error("El proveedor devolvió una respuesta vacía.");
}
