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

const fechasEnTexto = (texto: string): string[] => {
  const out: string[] = [];
  const iso = texto.match(/\d{4}-\d{2}-\d{2}/g) ?? [];
  out.push(...iso);
  const dmy = texto.match(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/g) ?? [];
  for (const f of dmy) {
    const [d, m, a] = f.split("/");
    out.push(`${a}-${m!.padStart(2, "0")}-${d!.padStart(2, "0")}`);
  }
  return [...new Set(out)];
};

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
    /poblacion estudiantil/.test(t)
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
        "Ejemplos: “¿Cuántos alumnos hay matriculados?”, “¿Quiénes son los principales deudores al 15/06/2027?”, " +
        "“¿Cuánto se recaudó al 15/06/2027?”, “¿Cuál es la tasa de morosidad?”, " +
        "“Compara la recaudación entre 2027-03-31 y 2027-06-15”.",
      herramienta: null,
      herramientas: [],
      datos: null,
    };
  }

  return {
    respuesta: resultado.resumen,
    herramienta: resultado.herramienta,
    herramientas: [resultado.herramienta],
    datos: resultado.datos,
  };
}

export const EJEMPLOS_IA = [
  "¿Cuántos alumnos hay matriculados?",
  "¿Quiénes son los principales deudores al 15/06/2027?",
  "¿Cuánto se recaudó al 15/06/2027?",
  "¿Cuál es la tasa de morosidad al 15/06/2027?",
  "Compara la recaudación entre 2027-03-31 y 2027-06-15.",
  "Genera un reporte de recaudación y morosidad al 15/06/2027.",
];
