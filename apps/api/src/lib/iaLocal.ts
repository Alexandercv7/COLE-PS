import { eq } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import {
  compararPeriodos, consultarDeudores, consultarEstudiante, consultarEstudiantes, consultarMorosidad, consultarRecaudacion,
  generarReporte, type ContextoIA, type HerramientaIA, type ResultadoHerramienta,
} from "./iaTools";

/** Detecta consultas individuales por DNI, código o nombre. */
export function esConsultaEstudiante(pregunta: string): boolean {
  const t = normalizar(pregunta);
  return /\b\d{8}\b/.test(pregunta) || /\bE2027-\d{4}\b/i.test(pregunta) ||
    /(alumno|estudiante).{0,30}(llamad|nombre|apellido)/.test(t);
}

const normalizar = (s: string) => s
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "");

/** Temas del sistema sobre los que el asistente puede responder. */
const TEMAS_SISTEMA = [
  "alumn", "estudiant", "matricul", "pago", "pagar", "deud", "moros", "recaud", "cuota", "vencid", "descuent", "pension",
  "aula", "grado", "nivel", "inicial", "primaria", "aforo", "vacante", "reporte", "informe", "indicador", "dashboard",
  "tablero", "comprobante", "voucher", "usuario", "clave", "contrasena", "sistema", "sgp", "asistente", "colegio",
  "institucion", "hermano", "beneficio", "docente", "apoderado", "documento", "checklist", "banco", "operacion", "tramo",
  "cumplimiento", "promotoria", "direccion", "administracion", "auditoria", "periodo", "compar", "cobr", "ingreso",
  "adeuda", "debe", "impag", "pendiente", "atras", "condicion", "reingres", "ano lectivo",
];
const SALUDOS = /^(hola|buen[oa]s?|gracias|ayuda|que puedes|que sabes|como funciona|para que sirves|quien eres)/;

/** Indica si la pregunta trata del SGP-MPS. Las demás se rechazan sin consultar al proveedor externo. */
export function esConsultaDelSistema(pregunta: string): boolean {
  const t = normalizar(pregunta).trim();
  if (!t) return false;
  if (SALUDOS.test(t)) return true;
  if (/\b\d{8}\b/.test(pregunta) || /\bE2027-\d{4}\b/i.test(pregunta)) return true;
  return TEMAS_SISTEMA.some((k) => t.includes(k)) || /\b(rol|roles|mes|meses|antiguos?|nuevos?)\b/.test(t);
}

export const MENSAJE_FUERA_DE_ALCANCE =
  "Solo respondo consultas sobre el SGP-MPS 2027 de la institución. " +
  "Puedo consultar alumnos matriculados, deudores, recaudación, morosidad, comparar periodos o generar un reporte. " +
  "Ejemplos: “¿Cuántos alumnos hay matriculados?”, “¿Quiénes son los principales deudores?”, " +
  "“¿Cuánto se recaudó al 15/06/2027?”.";

/** Detecta si la pregunta menciona el nombre de un alumno activo. */
export async function mencionaAlumno(db: Db, pregunta: string): Promise<boolean> {
  const t = normalizar(pregunta);
  const filas = await db.select({ nombre: schema.estudiantes.apellidosNombres })
    .from(schema.estudiantes).where(eq(schema.estudiantes.activo, true));
  return filas.some(({ nombre }) => normalizar(nombre).split(/\s+/)
    .some((parte) => parte.length >= 4 && new RegExp(`\\b${parte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t)));
}

const restarDias = (fecha: string, dias: number) => {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
};

const esFechaReal = (a: string, m: string, d: string) => {
  const dt = new Date(Date.UTC(Number(a), Number(m) - 1, Number(d)));
  return dt.getUTCFullYear() === Number(a) && dt.getUTCMonth() === Number(m) - 1 && dt.getUTCDate() === Number(d);
};

/** Fechas escritas en la pregunta (AAAA-MM-DD o DD/MM/AAAA), en orden de aparición. */
export function fechasEnPregunta(texto: string): { validas: string[]; invalidas: string[] } {
  const validas: string[] = []; const invalidas: string[] = [];
  const hallazgos: { pos: number; a: string; m: string; d: string; crudo: string }[] = [];
  for (const x of texto.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) hallazgos.push({ pos: x.index!, a: x[1]!, m: x[2]!, d: x[3]!, crudo: x[0] });
  for (const x of texto.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) hallazgos.push({ pos: x.index!, a: x[3]!, m: x[2]!, d: x[1]!, crudo: x[0] });
  for (const h of hallazgos.sort((x, y) => x.pos - y.pos)) {
    if (esFechaReal(h.a, h.m, h.d)) { const iso = `${h.a}-${h.m.padStart(2, "0")}-${h.d.padStart(2, "0")}`; if (!validas.includes(iso)) validas.push(iso); }
    else invalidas.push(h.crudo);
  }
  return { validas, invalidas };
}
const fechasEnTexto = (texto: string): string[] => fechasEnPregunta(texto).validas;

/** Detecta nivel, grado o aula mencionados en la pregunta (p. ej. «deudores de 1.° Primaria», «aula 104», «Inicial»). */
export async function detectarFiltro(db: Db, pregunta: string): Promise<{ gradoIds: number[]; aulaId: number | null; etiqueta: string } | null> {
  const t = normalizar(pregunta);
  const grados = await db.select({ id: schema.grados.id, nombre: schema.grados.nombre, nivel: schema.niveles.nombre })
    .from(schema.grados).innerJoin(schema.niveles, eq(schema.niveles.id, schema.grados.nivelId)).where(eq(schema.grados.activo, true));
  const aulaTxt = t.match(/\baula\s+([a-z0-9-]{2,8})\b/)?.[1];
  if (aulaTxt) {
    const aulas = await db.select({ id: schema.aulas.id, codigo: schema.aulas.codigo, gradoId: schema.aulas.gradoId, seccion: schema.aulas.seccion }).from(schema.aulas);
    const a = aulas.find((x) => x.codigo.toLowerCase() === aulaTxt);
    if (a) return { gradoIds: [], aulaId: a.id, etiqueta: `aula ${a.codigo} (${grados.find((g) => g.id === a.gradoId)?.nombre ?? ""} ${a.seccion})` };
  }
  const prim = t.match(/\b([1-6])\s*(?:\.?\s*°|º|ro|do|er|to|\.)?\s*(?:grado\s*)?(?:de\s+)?primaria\b/)?.[1];
  const ini = t.match(/\b([345])\s*anos\b/)?.[1];
  if (prim) { const g = grados.find((x) => x.nivel === "Primaria" && x.nombre.startsWith(`${prim}.`)); if (g) return { gradoIds: [g.id], aulaId: null, etiqueta: g.nombre }; }
  if (ini) { const g = grados.find((x) => x.nivel === "Inicial" && x.nombre.includes(`${ini} años`)); if (g) return { gradoIds: [g.id], aulaId: null, etiqueta: g.nombre }; }
  for (const nivel of ["Inicial", "Primaria"]) {
    if (new RegExp(`\\b${nivel.toLowerCase()}\\b`).test(t)) return { gradoIds: grados.filter((g) => g.nivel === nivel).map((g) => g.id), aulaId: null, etiqueta: `nivel ${nivel}` };
  }
  return null;
}

export interface RespuestaLocal {
  respuesta: string;
  herramienta: HerramientaIA | null;
  herramientas: HerramientaIA[];
  datos: unknown;
}

/**
 * Modo local (REQ-22): responde sin proveedor externo usando intención + herramientas
 * autorizadas. No ejecuta SQL libre ni inventa datos: toda cifra sale de la base.
 */
export async function responderLocal(db: Db, pregunta: string, ctx: ContextoIA): Promise<RespuestaLocal> {
  const t = normalizar(pregunta);
  const fechas = fechasEnTexto(pregunta);

  const preguntaAlumnos = (
    /(cuantos|numero|cantidad|total).{0,40}(alumnos?|estudiantes?|matricul)/.test(t) ||
    /(alumnos?|estudiantes?)\s+(hay|tiene|tengo|matriculad|registrad)/.test(t) ||
    /(matricula|alumnos?|estudiantes?).{0,20}(por|de)\s+aula/.test(t) ||
    /poblacion estudiantil/.test(t) ||
    (!!ctx.filtroEtiqueta && /(alumnos?|estudiantes?|matricul)/.test(t))
  ) && !/(deuda|deudor|moros|vencid|recaud|pago)/.test(t);
  const identificador = pregunta.match(/\bE2027-\d{4}\b/i)?.[0] ?? pregunta.match(/\b\d{8}\b/)?.[0];
  const buscaPorNombre = /(alumno|estudiante).{0,30}(llamad|nombre|apellido)/.test(t);

  let resultado: ResultadoHerramienta;
  if (identificador) {
    resultado = await consultarEstudiante(db, ctx, identificador);
  } else if (buscaPorNombre) {
    return {
      respuesta: "Para proteger los datos de los alumnos, no busco por nombre parcial. Indique el DNI exacto o el código del alumno (por ejemplo, E2027-0001).",
      herramienta: null, herramientas: [], datos: null,
    };
  } else if (preguntaAlumnos) {
    resultado = await consultarEstudiantes(db, ctx);
  } else if (/(compara|comparacion|evolucion|variacion|periodo)/.test(t)) {
    const a = fechas[0] ?? restarDias(ctx.fechaCorte, 90);
    const b = fechas[1] ?? ctx.fechaCorte;
    resultado = await compararPeriodos(db, a, b, ctx);
  } else if (/(reporte|resumen ejecutivo|consolidado)/.test(t)) {
    resultado = await generarReporte(db, ctx);
  } else if (/(deudor|deuda|debe|adeuda|moroso)/.test(t)) {
    resultado = await consultarDeudores(db, ctx);
  } else if (/(recaud|ingreso|cobr|pago)/.test(t)) {
    resultado = await consultarRecaudacion(db, ctx);
  } else if (/(moros|atras|vencid|impag|pendiente)/.test(t)) {
    resultado = await consultarMorosidad(db, ctx);
  } else {
    return {
      respuesta:
        "Puedo consultar alumnos matriculados, deudores, recaudación, morosidad, comparar periodos o generar un reporte. " +
        "También puedo consultar un alumno por DNI o código exacto (solo Dirección, Administración o Promotoría). " +
        "Ejemplos: “¿Cuántos alumnos hay matriculados?”, “¿Quiénes son los principales deudores?”, " +
        "“¿Cuánto se recaudó al 15/06/2027?”, “¿Cuál es la tasa de morosidad en Inicial?”, " +
        "“Compara la recaudación entre 31/03/2027 y 15/06/2027”. Si no indica una fecha, uso la fecha del sistema.",
      herramienta: null,
      herramientas: [],
      datos: null,
    };
  }

  const prefijo = ctx.filtroEtiqueta ? `Filtro: ${ctx.filtroEtiqueta}. ` : "";
  return {
    respuesta: prefijo + resultado.resumen,
    herramienta: resultado.herramienta,
    herramientas: [resultado.herramienta],
    datos: resultado.datos,
  };
}

const ddmmaaaa = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** Ejemplos de preguntas según la fecha vigente del sistema (sin fechas fijas que no correspondan). */
export function ejemplosIA(fechaSistema: string): string[] {
  const f = ddmmaaaa(fechaSistema); const antes = ddmmaaaa(restarDias(fechaSistema, 90));
  return [
    "¿Cuántos alumnos hay matriculados?",
    "¿Quiénes son los principales deudores?",
    `¿Cuánto se recaudó al ${f}?`,
    "¿Cuál es la tasa de morosidad en Primaria?",
    `Compara la recaudación entre ${antes} y ${f}.`,
    "Genera un reporte de recaudación y morosidad.",
  ];
}
