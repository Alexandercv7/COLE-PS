/**
 * Limpieza y carga de datos históricos (REQ-23 y REQ-24).
 * Los registros cargados se marcan origen = HISTORICO y se agrupan en un lote (RN-10),
 * de modo que nunca se confunden con la operación 2027.
 */
import { eq, inArray } from "drizzle-orm";
import { schema, type Db } from "../db/client";
import { DNI_RE, ANIO_LECTIVO } from "./rules";

export interface FilaHistorica {
  dni?: string; apellidosNombres?: string; fechaNacimiento?: string; anio?: number | string;
  grado?: string; seccion?: string; estado?: string;
  apoderadoDni?: string; apoderadoNombres?: string; apoderadoCelular?: string; parentesco?: string;
}

export interface Rechazo { fila: number; dni: string; motivo: string }

const limpiarTexto = (s?: string) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();
/** Excel suele perder el cero inicial: solo se completa un DNI de 7 dígitos. */
const limpiarDni = (s?: string) => { const d = (s ?? "").replace(/\D/g, ""); return d.length === 7 ? `0${d}` : d; };

function normalizarFecha(s?: string): string | null {
  const t = (s ?? "").trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) { const x = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/); if (x) m = [x[0], x[3]!, x[2]!.padStart(2, "0"), x[1]!.padStart(2, "0")] as RegExpMatchArray; }
  if (!m) return null;
  const f = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${f}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== f ? null : f;
}

export interface FilaLimpia {
  fila: number; dni: string; apellidosNombres: string; fechaNacimiento: string; anio: number;
  grado: string; seccion: string | null; estado: string;
  apoderado: { dni: string; nombres: string; celular: string | null; parentesco: string } | null;
}

/** REQ-23: normaliza texto/fechas/DNI, descarta inválidos y duplicados, y reporta brechas. */
export function limpiarFilas(filas: FilaHistorica[]) {
  const validas: FilaLimpia[] = [];
  const rechazos: Rechazo[] = [];
  const vistos = new Set<string>();
  const brechas = { sinApoderado: 0, apoderadoIncompleto: 0, dniCorregido: 0 };

  filas.forEach((f, i) => {
    const n = i + 1;
    const dniCrudo = (f.dni ?? "").toString().trim();
    const dni = limpiarDni(dniCrudo);
    if (dniCrudo && dni !== dniCrudo) brechas.dniCorregido++;
    const rechazar = (motivo: string) => rechazos.push({ fila: n, dni: dniCrudo, motivo });
    if (!DNI_RE.test(dni) || /^0+$/.test(dni)) return rechazar("DNI inválido");
    const nombre = limpiarTexto(f.apellidosNombres);
    if (nombre.length < 5) return rechazar("Apellidos y nombres incompletos");
    const fecha = normalizarFecha(f.fechaNacimiento);
    if (!fecha) return rechazar("Fecha de nacimiento inválida");
    const anio = Number(f.anio);
    if (!Number.isInteger(anio) || anio < 2000 || anio >= ANIO_LECTIVO) return rechazar("Año académico inválido");
    const grado = limpiarTexto(f.grado);
    if (!grado) return rechazar("Grado vacío");
    const clave = `${dni}|${anio}`;
    if (vistos.has(clave)) return rechazar("Duplicado (mismo DNI y año)");
    vistos.add(clave);

    const aDni = limpiarDni(f.apoderadoDni);
    let apoderado: FilaLimpia["apoderado"] = null;
    if (!f.apoderadoDni && !f.apoderadoNombres) brechas.sinApoderado++;
    else if (!DNI_RE.test(aDni) || limpiarTexto(f.apoderadoNombres).length < 3) brechas.apoderadoIncompleto++;
    else apoderado = { dni: aDni, nombres: limpiarTexto(f.apoderadoNombres), celular: /^9\d{8}$/.test((f.apoderadoCelular ?? "").trim()) ? f.apoderadoCelular!.trim() : null, parentesco: limpiarTexto(f.parentesco) || "APODERADO" };

    validas.push({ fila: n, dni, apellidosNombres: nombre, fechaNacimiento: fecha, anio, grado, seccion: limpiarTexto(f.seccion) || null, estado: limpiarTexto(f.estado) || "PROMOVIDO", apoderado });
  });
  return { validas, rechazos, brechas, leidas: filas.length };
}

/** REQ-24: carga el histórico en un lote. Con simular = true solo informa lo que haría. */
export async function cargarHistorico(db: Db, filas: FilaHistorica[], opts: { fuente: string; usuarioId?: number; simular?: boolean }) {
  const lim = limpiarFilas(filas);
  const rechazos = [...lim.rechazos];
  const porDni = new Map<string, FilaLimpia[]>();
  for (const f of lim.validas) porDni.set(f.dni, [...(porDni.get(f.dni) ?? []), f]);

  const existentes = porDni.size
    ? await db.select({ id: schema.estudiantes.id, dni: schema.estudiantes.dni, origen: schema.estudiantes.origen }).from(schema.estudiantes).where(inArray(schema.estudiantes.dni, [...porDni.keys()]))
    : [];
  const mapaExistentes = new Map(existentes.map((e) => [e.dni, e]));
  const cargables = [...porDni.entries()].filter(([dni, fs]) => {
    const ex = mapaExistentes.get(dni);
    if (ex && ex.origen === "OPERACION_2027") { fs.forEach((f) => rechazos.push({ fila: f.fila, dni, motivo: "Ya existe en la operación 2027" })); return false; }
    return true;
  });
  const resumen = {
    leidas: lim.leidas, cargadas: cargables.reduce((s, [, fs]) => s + fs.length, 0), rechazadas: rechazos.length,
    estudiantes: cargables.length, brechas: lim.brechas, rechazos: rechazos.sort((a, b) => a.fila - b.fila),
  };
  if (opts.simular) return { simulacion: true, ...resumen };

  const loteId = await db.transaction(async (tx) => {
    const [lote] = await tx.insert(schema.lotesMigracion).values({
      fuente: opts.fuente, filasLeidas: resumen.leidas, filasCargadas: resumen.cargadas, filasRechazadas: resumen.rechazadas,
      brechas: lim.brechas as never, usuarioId: opts.usuarioId ?? null,
    }).returning({ id: schema.lotesMigracion.id });
    for (const [dni, fs] of cargables) {
      const ultima = [...fs].sort((a, b) => b.anio - a.anio)[0]!;
      let est = mapaExistentes.get(dni);
      if (!est) {
        const [ins] = await tx.insert(schema.estudiantes).values({
          codigo: `TMP-${crypto.randomUUID()}`, dni, apellidosNombres: ultima.apellidosNombres, fechaNacimiento: ultima.fechaNacimiento,
          condicion: "ANTIGUO", origen: "HISTORICO", loteId: lote!.id,
        }).returning({ id: schema.estudiantes.id });
        await tx.update(schema.estudiantes).set({ codigo: `H-${String(ins!.id).padStart(5, "0")}` }).where(eq(schema.estudiantes.id, ins!.id));
        est = { id: ins!.id, dni, origen: "HISTORICO" };
      }
      for (const f of fs) {
        await tx.insert(schema.historialAcademico).values({ estudianteId: est.id, anio: f.anio, grado: f.grado, seccion: f.seccion, estado: f.estado, origen: "HISTORICO", loteId: lote!.id }).onConflictDoNothing();
      }
      const ap = ultima.apoderado;
      if (ap) {
        const [exA] = await tx.select({ id: schema.apoderados.id }).from(schema.apoderados).where(eq(schema.apoderados.dni, ap.dni)).limit(1);
        const aId = exA?.id ?? (await tx.insert(schema.apoderados).values({ dni: ap.dni, nombres: ap.nombres, celular: ap.celular }).returning({ id: schema.apoderados.id }))[0]!.id;
        await tx.insert(schema.estudianteApoderados).values({ estudianteId: est.id, apoderadoId: aId, parentesco: ap.parentesco, principal: true }).onConflictDoNothing();
      }
    }
    return lote!.id;
  });
  return { simulacion: false, loteId, ...resumen };
}
