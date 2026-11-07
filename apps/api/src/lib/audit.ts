import { schema, type Db } from "../db/client";

export interface EventoAuditoria {
  usuarioId?: number | null;
  usuarioDni?: string | null;
  accion: string;
  entidad?: string;
  entidadId?: string | number | null;
  detalle?: unknown;
  ip?: string | null;
  resultado?: "OK" | "ERROR" | "DENEGADO";
}

/** REQ-02: registra fecha, usuario, acción, entidad e IP. Nunca interrumpe la operación principal. */
export async function auditar(db: Db, e: EventoAuditoria): Promise<void> {
  try {
    await db.insert(schema.auditoria).values({
      usuarioId: e.usuarioId ?? null,
      usuarioDni: e.usuarioDni ?? null,
      accion: e.accion,
      entidad: e.entidad ?? null,
      entidadId: e.entidadId == null ? null : String(e.entidadId),
      detalle: (e.detalle ?? null) as never,
      ip: e.ip ?? null,
      resultado: e.resultado ?? "OK",
    });
  } catch (err) {
    console.error("[auditoria] no se pudo registrar", err);
  }
}
