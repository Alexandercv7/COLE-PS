/**
 * Reglas de negocio del Sprint (Semana 4). Funciones puras, sin acceso a base de datos,
 * para poder probarlas de forma aislada.
 *   REQ-05  matrícula, checklist documental, deuda 2026
 *   REQ-06  aforo de 20 por aula y reserva de 2 vacantes (Ley N.° 32289)
 *   REQ-07  estado de cuenta anual
 *   RN-03   plazos de matrícula regular y extemporánea
 *   RN-05   vencimientos de cuotas
 *   RN-08   Pack de Módulos
 */
import type { Condicion, Documento } from "../db/schema";

export const AFORO = 20;
export const RESERVA_LEY_32289 = 2;
/** Montos 2027 (S/). Ver docs/NOTAS_DE_DISENO.md sobre el total "S/ 2,800". */
export const MONTO_MATRICULA = 280;
export const MONTO_PENSION = 280;
export const MONTO_PACK_MODULOS = 450;
export const NUM_CUOTAS = 10;
export const ANIO_LECTIVO = 2027;
export const LIMITE_REGULARIZAR_DEUDA_2026 = "2026-12-30";

export const VENTANA_REGULAR = { desde: "2026-12-01", hasta: "2027-01-20" } as const;
export const VENTANA_EXTEMPORANEA = { desde: "2027-01-21", hasta: "2027-01-30" } as const;

export const DOCUMENTOS: Documento[] = [
  "DNI", "PARTIDA_NACIMIENTO", "FICHA_SIAGIE", "CERTIFICADO_ESTUDIOS",
  "RESOLUCION_TRASLADO", "CONSTANCIA_NO_ADEUDO", "INFORME_MEDICO_PSICOPEDAGOGICO",
];

export const NOMBRE_DOCUMENTO: Record<Documento, string> = {
  DNI: "DNI del estudiante",
  PARTIDA_NACIMIENTO: "Partida de nacimiento",
  FICHA_SIAGIE: "Ficha SIAGIE",
  CERTIFICADO_ESTUDIOS: "Certificado de estudios",
  RESOLUCION_TRASLADO: "Resolución de traslado",
  CONSTANCIA_NO_ADEUDO: "Constancia de no adeudo",
  INFORME_MEDICO_PSICOPEDAGOGICO: "Informe médico / psicopedagógico",
};

export interface ContextoChecklist {
  condicion: Condicion;
  procedeOtraIe: boolean;
  solicitaVacanteReservada: boolean;
}

/**
 * Documentos obligatorios según el caso (regla configurable, a validar con la Dirección):
 *  - siempre: DNI, partida de nacimiento y ficha SIAGIE;
 *  - Nuevos y Reingresantes: certificado de estudios y constancia de no adeudo;
 *  - resolución de traslado si procede de otra I.E.;
 *  - informe médico/psicopedagógico si solicita la vacante reservada (Ley N.° 32289).
 */
export function documentosObligatorios(ctx: ContextoChecklist): Documento[] {
  const req: Documento[] = ["DNI", "PARTIDA_NACIMIENTO", "FICHA_SIAGIE"];
  if (ctx.condicion !== "ANTIGUO") req.push("CERTIFICADO_ESTUDIOS", "CONSTANCIA_NO_ADEUDO");
  if (ctx.procedeOtraIe) req.push("RESOLUCION_TRASLADO");
  if (ctx.solicitaVacanteReservada) req.push("INFORME_MEDICO_PSICOPEDAGOGICO");
  return req;
}

export function documentosFaltantes(ctx: ContextoChecklist, presentes: Partial<Record<Documento, boolean>>): Documento[] {
  return documentosObligatorios(ctx).filter((d) => !presentes[d]);
}

/** RN-03: tipo de matrícula según la fecha; null si está fuera de plazo. */
export function tipoMatriculaPorFecha(fecha: string): "REGULAR" | "EXTEMPORANEA" | null {
  if (fecha >= VENTANA_REGULAR.desde && fecha <= VENTANA_REGULAR.hasta) return "REGULAR";
  if (fecha >= VENTANA_EXTEMPORANEA.desde && fecha <= VENTANA_EXTEMPORANEA.hasta) return "EXTEMPORANEA";
  return null;
}

export interface OcupacionAula {
  aforo: number;
  reserva: number;
  /** Matrículas confirmadas en vacantes regulares. */
  regulares: number;
  /** Matrículas confirmadas en vacantes reservadas (Ley N.° 32289). */
  reservadas: number;
}

export function resumenOcupacion(o: OcupacionAula) {
  const total = o.regulares + o.reservadas;
  const capacidadRegular = o.aforo - o.reserva;
  return {
    ...o,
    total,
    vacantesDisponibles: Math.max(0, o.aforo - total),
    vacantesRegulares: Math.max(0, capacidadRegular - o.regulares),
    vacantesReservadas: Math.max(0, o.reserva - o.reservadas),
    porcentaje: Math.round((total / o.aforo) * 100),
  };
}

export type DecisionVacante =
  | { ok: true; vacanteReservada: boolean }
  | { ok: false; motivo: string };

/**
 * REQ-06: impide el estudiante número 21 y mantiene libres las vacantes reservadas
 * para quienes las solicitan (Ley N.° 32289).
 */
export function decidirVacante(o: OcupacionAula, solicitaReservada: boolean): DecisionVacante {
  const r = resumenOcupacion(o);
  if (r.total >= o.aforo) return { ok: false, motivo: `El aula está llena (${r.total}/${o.aforo}).` };
  if (solicitaReservada && r.vacantesReservadas > 0) return { ok: true, vacanteReservada: true };
  if (r.vacantesRegulares > 0) return { ok: true, vacanteReservada: false };
  return {
    ok: false,
    motivo: `No hay vacantes regulares: las ${o.reserva} vacantes restantes están reservadas por la Ley N.° 32289.`,
  };
}

export interface Bloqueo { codigo: string; mensaje: string }

export interface EntradaConfirmacion extends ContextoChecklist {
  fecha: string;
  documentosPresentes: Partial<Record<Documento, boolean>>;
  deuda2026: number;
  ocupacion: OcupacionAula;
}

/** REQ-05 / REQ-06: reúne todos los motivos que impiden confirmar una matrícula. */
export function evaluarConfirmacion(e: EntradaConfirmacion): {
  bloqueos: Bloqueo[]; tipo: "REGULAR" | "EXTEMPORANEA" | null; vacanteReservada: boolean;
} {
  const bloqueos: Bloqueo[] = [];
  const tipo = tipoMatriculaPorFecha(e.fecha);
  if (!tipo) {
    bloqueos.push({
      codigo: "FUERA_DE_PLAZO",
      mensaje: "La fecha está fuera del plazo de matrícula (regular 01/12/2026–20/01/2027; extemporánea 21–30/01/2027).",
    });
  }
  const faltan = documentosFaltantes(e, e.documentosPresentes);
  if (faltan.length) {
    bloqueos.push({
      codigo: "DOCUMENTOS_FALTANTES",
      mensaje: `Faltan ${faltan.length} documento(s) obligatorio(s): ${faltan.map((d) => NOMBRE_DOCUMENTO[d]).join(", ")}.`,
    });
  }
  if (e.condicion === "ANTIGUO" && e.deuda2026 > 0) {
    bloqueos.push({
      codigo: "DEUDA_2026",
      mensaje: `El estudiante antiguo mantiene una deuda 2026 de S/ ${e.deuda2026.toFixed(2)}; debe regularizarla hasta el 30/12/2026 para ratificar la matrícula.`,
    });
  }
  const vac = decidirVacante(e.ocupacion, e.solicitaVacanteReservada);
  if (!vac.ok) bloqueos.push({ codigo: "SIN_VACANTES", mensaje: vac.motivo });
  return { bloqueos, tipo, vacanteReservada: vac.ok ? vac.vacanteReservada : false };
}

const pad = (n: number) => String(n).padStart(2, "0");
export function ultimoDiaDelMes(anio: number, mes: number): string {
  const d = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return `${anio}-${pad(mes)}-${pad(d)}`;
}

export interface ItemEstadoCuenta {
  concepto: "MATRICULA" | "CUOTA" | "PACK_MODULOS";
  numero: number;
  vencimiento: string;
  montoBase: number;
}

/**
 * REQ-07 / RN-05 / RN-08: matrícula, cuotas 01–10 (marzo a diciembre) y Pack de Módulos.
 * Cuotas 01–09 vencen el último día de marzo a noviembre; la cuota 10 el 17/12/2027;
 * el Pack de Módulos el 01/03/2027.
 */
export function generarEstadoCuenta(tipo: "REGULAR" | "EXTEMPORANEA", anio = ANIO_LECTIVO): ItemEstadoCuenta[] {
  const items: ItemEstadoCuenta[] = [{
    concepto: "MATRICULA", numero: 0, montoBase: MONTO_MATRICULA,
    vencimiento: tipo === "REGULAR" ? VENTANA_REGULAR.hasta : VENTANA_EXTEMPORANEA.hasta,
  }];
  for (let n = 1; n <= NUM_CUOTAS; n++) {
    items.push({
      concepto: "CUOTA", numero: n, montoBase: MONTO_PENSION,
      vencimiento: n < NUM_CUOTAS ? ultimoDiaDelMes(anio, n + 2) : `${anio}-12-17`,
    });
  }
  items.push({ concepto: "PACK_MODULOS", numero: 0, montoBase: MONTO_PACK_MODULOS, vencimiento: `${anio}-03-01` });
  return items;
}

export const totalPensiones = (items: ItemEstadoCuenta[]) =>
  items.filter((i) => i.concepto === "CUOTA").reduce((s, i) => s + i.montoBase, 0);
export const totalEstadoCuenta = (items: ItemEstadoCuenta[]) => items.reduce((s, i) => s + i.montoBase, 0);

export interface DescuentoCalculado {
  tipo: "PRONTO_PAGO_MATRICULA" | "PRONTO_PAGO_PENSION" | "HERMANOS" | null;
  monto: number;
  porcentaje: number | null;
  descripcion: string;
}

const sinDescuento = (descripcion = "Sin descuento aplicable."): DescuentoCalculado => ({
  tipo: null, monto: 0, porcentaje: null, descripcion,
});
const redondear = (n: number) => Math.round(n * 100) / 100;

/** REQ-09(a-b): pronto pago de matrícula. */
export function descuentoMatricula(fechaPago: string): DescuentoCalculado {
  if (fechaPago <= "2026-12-10") {
    return {
      tipo: "PRONTO_PAGO_MATRICULA", monto: MONTO_MATRICULA * 0.5, porcentaje: 50,
      descripcion: "Matrícula pagada hasta el 10/12/2026: 50 % (S/ 140).",
    };
  }
  if (fechaPago <= "2027-01-10") {
    return {
      tipo: "PRONTO_PAGO_MATRICULA", monto: 50, porcentaje: null,
      descripcion: "Matrícula pagada del 11/12/2026 al 10/01/2027: S/ 50.",
    };
  }
  return sinDescuento("Matrícula pagada después del 10/01/2027: sin descuento.");
}

/** REQ-09(c): pronto pago de pensión, solo del día 1 al 10 del mes. */
export function descuentoPension(
  fechaPago: string, condicion: Condicion, fechaMatricula: string | null,
): DescuentoCalculado {
  const dia = Number(fechaPago.slice(8, 10));
  if (!Number.isFinite(dia) || dia < 1 || dia > 10) {
    return sinDescuento("Pensión pagada después del día 10: sin descuento por pronto pago.");
  }
  const antiguoAntesDel10 = condicion === "ANTIGUO" && !!fechaMatricula && fechaMatricula <= "2026-12-10";
  const monto = antiguoAntesDel10 ? 20 : 10;
  return {
    tipo: "PRONTO_PAGO_PENSION", monto, porcentaje: null,
    descripcion: `Pensión pagada del 1 al 10: S/ ${monto} (${antiguoAntesDel10 ? "antiguo matriculado hasta el 10/12/2026" : "nuevo o matriculado después"}).`,
  };
}

/** REQ-09(d): descuento por hermanos, solo para pensiones. */
export function descuentoHermanos(numHermanos: number, montoBase: number): DescuentoCalculado {
  if (numHermanos >= 3) {
    return {
      tipo: "HERMANOS", monto: redondear(montoBase * 0.5), porcentaje: 50,
      descripcion: "Descuento por 3 o más hermanos: 50 %.",
    };
  }
  if (numHermanos === 2) {
    return {
      tipo: "HERMANOS", monto: redondear(montoBase * 0.2), porcentaje: 20,
      descripcion: "Descuento por 2 hermanos: 20 %.",
    };
  }
  return sinDescuento("No corresponde descuento por hermanos.");
}

/**
 * REQ-09 / RN-02: los beneficios no se suman. Se calculan los candidatos y se aplica
 * el de mayor monto; en empate se conserva el primero.
 */
export function calcularDescuento(opts: {
  concepto: "MATRICULA" | "CUOTA" | "PACK_MODULOS";
  montoBase: number;
  fechaPago: string;
  fechaMatricula: string | null;
  condicion: Condicion;
  hermanos?: number;
}): DescuentoCalculado {
  const candidatos: DescuentoCalculado[] = [];
  if (opts.concepto === "MATRICULA") {
    candidatos.push(descuentoMatricula(opts.fechaPago));
  } else if (opts.concepto === "CUOTA") {
    candidatos.push(descuentoPension(opts.fechaPago, opts.condicion, opts.fechaMatricula));
    if ((opts.hermanos ?? 1) >= 2) candidatos.push(descuentoHermanos(opts.hermanos!, opts.montoBase));
  }
  const aplicables = candidatos.filter((c) => c.monto > 0);
  if (!aplicables.length) return sinDescuento();
  return aplicables.reduce((mayor, actual) => (actual.monto > mayor.monto ? actual : mayor));
}

export const DNI_RE = /^\d{8}$/;
