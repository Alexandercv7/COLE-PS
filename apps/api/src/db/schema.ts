/**
 * Esquema PostgreSQL del SGP-MPS 2027 (Drizzle ORM).
 * Sprint de la Semana 4: usuarios, auditoría, estructura académica, estudiantes,
 * apoderados, matrículas, checklist documental y estado de cuenta.
 * Los módulos de pagos, BI e IA agregan sus tablas en sprints posteriores
 * mediante migraciones versionadas (RNF-08).
 */
import {
  pgTable, pgEnum, serial, integer, smallint, text, boolean, timestamp, date, numeric,
  jsonb, uniqueIndex, index, primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const rolEnum = pgEnum("rol", ["PROMOTORIA", "DIRECCION", "ADMINISTRACION", "DOCENTE", "SOPORTE"]);
export const condicionEnum = pgEnum("condicion", ["NUEVO", "ANTIGUO", "REINGRESANTE"]);
export const origenEnum = pgEnum("origen", ["OPERACION_2027", "HISTORICO"]);
export const tipoMatriculaEnum = pgEnum("tipo_matricula", ["REGULAR", "EXTEMPORANEA"]);
export const estadoMatriculaEnum = pgEnum("estado_matricula", ["BORRADOR", "CONFIRMADA", "ANULADA"]);
export const documentoEnum = pgEnum("documento", [
  "DNI", "PARTIDA_NACIMIENTO", "FICHA_SIAGIE", "CERTIFICADO_ESTUDIOS",
  "RESOLUCION_TRASLADO", "CONSTANCIA_NO_ADEUDO", "INFORME_MEDICO_PSICOPEDAGOGICO",
]);
export const conceptoEnum = pgEnum("concepto", ["MATRICULA", "CUOTA", "PACK_MODULOS"]);
export const estadoCuotaEnum = pgEnum("estado_cuota", ["PENDIENTE", "PAGADA", "VENCIDA"]);
export const tipoDescuentoEnum = pgEnum("tipo_descuento", [
  "PRONTO_PAGO_MATRICULA", "PRONTO_PAGO_PENSION", "HERMANOS",
]);
export const estadoPagoEnum = pgEnum("estado_pago", ["VALIDADO", "PENDIENTE_EVIDENCIA"]);
export const estadoDescuentoEnum = pgEnum("estado_descuento", ["ACTIVO", "REVOCADO"]);

/** REQ-01: usuarios con rol; bloqueo temporal tras 5 intentos fallidos. */
export const usuarios = pgTable("usuarios", {
  id: serial("id").primaryKey(),
  dni: text("dni").notNull(),
  nombres: text("nombres").notNull(),
  email: text("email"),
  rol: rolEnum("rol").notNull(),
  docenteId: integer("docente_id"),
  passwordHash: text("password_hash").notNull(),
  activo: boolean("activo").notNull().default(true),
  intentosFallidos: integer("intentos_fallidos").notNull().default(0),
  bloqueadoHasta: timestamp("bloqueado_hasta", { withTimezone: true }),
  debeCambiarClave: boolean("debe_cambiar_clave").notNull().default(false),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("usuarios_dni_uq").on(t.dni)]);

export const tokensRecuperacion = pgTable("tokens_recuperacion", {
  id: serial("id").primaryKey(),
  usuarioId: integer("usuario_id").notNull().references(() => usuarios.id),
  tokenHash: text("token_hash").notNull(),
  expiraEn: timestamp("expira_en", { withTimezone: true }).notNull(),
  usado: boolean("usado").notNull().default(false),
});

/** REQ-02 / RNF-11: bitácora de auditoría (usuario, fecha, hora, IP, resultado). */
export const auditoria = pgTable("auditoria", {
  id: serial("id").primaryKey(),
  fecha: timestamp("fecha", { withTimezone: true }).notNull().defaultNow(),
  usuarioId: integer("usuario_id"),
  usuarioDni: text("usuario_dni"),
  accion: text("accion").notNull(),
  entidad: text("entidad"),
  entidadId: text("entidad_id"),
  detalle: jsonb("detalle"),
  ip: text("ip"),
  resultado: text("resultado").notNull().default("OK"),
}, (t) => [index("auditoria_fecha_idx").on(t.fecha), index("auditoria_accion_idx").on(t.accion)]);

/** REQ-04: estructura académica con catálogo único de aulas. */
export const aniosLectivos = pgTable("anios_lectivos", {
  anio: integer("anio").primaryKey(),
  activo: boolean("activo").notNull().default(false),
});

export const docentes = pgTable("docentes", {
  id: serial("id").primaryKey(),
  dni: text("dni").notNull(),
  nombres: text("nombres").notNull(),
  email: text("email"),
}, (t) => [uniqueIndex("docentes_dni_uq").on(t.dni)]);

export const niveles = pgTable("niveles", {
  id: serial("id").primaryKey(),
  nombre: text("nombre").notNull(),
}, (t) => [uniqueIndex("niveles_nombre_uq").on(t.nombre)]);

export const grados = pgTable("grados", {
  id: serial("id").primaryKey(),
  nivelId: integer("nivel_id").notNull().references(() => niveles.id),
  nombre: text("nombre").notNull(),
  orden: integer("orden").notNull(),
  activo: boolean("activo").notNull().default(true),
}, (t) => [uniqueIndex("grados_nivel_nombre_uq").on(t.nivelId, t.nombre)]);

export const aulas = pgTable("aulas", {
  id: serial("id").primaryKey(),
  codigo: text("codigo").notNull(),
  gradoId: integer("grado_id").notNull().references(() => grados.id),
  seccion: text("seccion").notNull(),
  aforo: integer("aforo").notNull().default(20),
  reservaLey32289: integer("reserva_ley_32289").notNull().default(2),
  docenteTutorId: integer("docente_tutor_id").references(() => docentes.id),
  activo: boolean("activo").notNull().default(true),
}, (t) => [uniqueIndex("aulas_codigo_uq").on(t.codigo), uniqueIndex("aulas_grado_seccion_uq").on(t.gradoId, t.seccion)]);

/** Lotes de migración histórica: conservan la procedencia (RN-10). */
export const lotesMigracion = pgTable("lotes_migracion", {
  id: serial("id").primaryKey(),
  fuente: text("fuente").notNull(),
  descripcion: text("descripcion"),
  filasLeidas: integer("filas_leidas").notNull().default(0),
  filasCargadas: integer("filas_cargadas").notNull().default(0),
  filasRechazadas: integer("filas_rechazadas").notNull().default(0),
  brechas: jsonb("brechas"),
  usuarioId: integer("usuario_id"),
  fecha: timestamp("fecha", { withTimezone: true }).notNull().defaultNow(),
});

/** REQ-03: estudiantes con DNI único y condición Nuevo/Antiguo/Reingresante. */
export const estudiantes = pgTable("estudiantes", {
  id: serial("id").primaryKey(),
  codigo: text("codigo").notNull(),
  dni: text("dni").notNull(),
  apellidosNombres: text("apellidos_nombres").notNull(),
  fechaNacimiento: date("fecha_nacimiento").notNull(),
  condicion: condicionEnum("condicion").notNull(),
  /** Datos aportados por la familia; el sistema no determina discapacidad (Ley N.° 32289). */
  solicitaVacanteReservada: boolean("solicita_vacante_reservada").notNull().default(false),
  /** Deuda 2026 (S/) informada por Administración; bloquea la ratificación (REQ-05). */
  deuda2026: numeric("deuda_2026", { precision: 10, scale: 2 }).notNull().default("0"),
  origen: origenEnum("origen").notNull().default("OPERACION_2027"),
  loteId: integer("lote_id").references(() => lotesMigracion.id),
  activo: boolean("activo").notNull().default(true),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
  actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("estudiantes_dni_uq").on(t.dni),
  uniqueIndex("estudiantes_codigo_uq").on(t.codigo),
  index("estudiantes_nombre_idx").on(t.apellidosNombres),
]);

export const apoderados = pgTable("apoderados", {
  id: serial("id").primaryKey(),
  dni: text("dni").notNull(),
  nombres: text("nombres").notNull(),
  celular: text("celular"),
  email: text("email"),
}, (t) => [uniqueIndex("apoderados_dni_uq").on(t.dni)]);

export const estudianteApoderados = pgTable("estudiante_apoderados", {
  estudianteId: integer("estudiante_id").notNull().references(() => estudiantes.id, { onDelete: "cascade" }),
  apoderadoId: integer("apoderado_id").notNull().references(() => apoderados.id),
  parentesco: text("parentesco").notNull(),
  principal: boolean("principal").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.estudianteId, t.apoderadoId] })]);

/** Historial académico básico (año, grado, sección, estado). */
export const historialAcademico = pgTable("historial_academico", {
  id: serial("id").primaryKey(),
  estudianteId: integer("estudiante_id").notNull().references(() => estudiantes.id, { onDelete: "cascade" }),
  anio: integer("anio").notNull(),
  grado: text("grado").notNull(),
  seccion: text("seccion"),
  estado: text("estado").notNull(),
  origen: origenEnum("origen").notNull().default("HISTORICO"),
  loteId: integer("lote_id").references(() => lotesMigracion.id),
}, (t) => [uniqueIndex("historial_est_anio_uq").on(t.estudianteId, t.anio)]);

/** REQ-05 / REQ-06: una matrícula vigente por estudiante y año; aforo protegido por trigger (RNF-05). */
export const matriculas = pgTable("matriculas", {
  id: serial("id").primaryKey(),
  estudianteId: integer("estudiante_id").notNull().references(() => estudiantes.id),
  anio: integer("anio").notNull(),
  aulaId: integer("aula_id").notNull().references(() => aulas.id),
  tipo: tipoMatriculaEnum("tipo"),
  estado: estadoMatriculaEnum("estado").notNull().default("BORRADOR"),
  /** Ocupa una de las vacantes reservadas por la Ley N.° 32289. */
  vacanteReservada: boolean("vacante_reservada").notNull().default(false),
  procedeOtraIe: boolean("procede_otra_ie").notNull().default(false),
  fechaConfirmacion: date("fecha_confirmacion"),
  motivoBloqueo: text("motivo_bloqueo"),
  creadoPor: integer("creado_por"),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("matriculas_vigente_uq").on(t.estudianteId, t.anio).where(sql`${t.estado} <> 'ANULADA'`),
  index("matriculas_aula_idx").on(t.aulaId, t.anio),
]);

export const matriculaDocumentos = pgTable("matricula_documentos", {
  matriculaId: integer("matricula_id").notNull().references(() => matriculas.id, { onDelete: "cascade" }),
  documento: documentoEnum("documento").notNull(),
  presente: boolean("presente").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.matriculaId, t.documento] })]);

/** REQ-07: estado de cuenta anual (matrícula, cuotas 01–10 y Pack de Módulos). */
export const cuotas = pgTable("cuotas", {
  id: serial("id").primaryKey(),
  matriculaId: integer("matricula_id").notNull().references(() => matriculas.id, { onDelete: "cascade" }),
  concepto: conceptoEnum("concepto").notNull(),
  numero: integer("numero").notNull().default(0),
  vencimiento: date("vencimiento").notNull(),
  montoBase: numeric("monto_base", { precision: 10, scale: 2 }).notNull(),
  descuento: numeric("descuento", { precision: 10, scale: 2 }).notNull().default("0"),
  montoPagado: numeric("monto_pagado", { precision: 10, scale: 2 }).notNull().default("0"),
  estado: estadoCuotaEnum("estado").notNull().default("PENDIENTE"),
}, (t) => [uniqueIndex("cuotas_matricula_concepto_uq").on(t.matriculaId, t.concepto, t.numero)]);

/** REQ-08 / REQ-11: pagos conciliados contra el estado de cuenta. */
export const pagos = pgTable("pagos", {
  id: serial("id").primaryKey(),
  matriculaId: integer("matricula_id").notNull().references(() => matriculas.id),
  cuotaId: integer("cuota_id").notNull().references(() => cuotas.id),
  fechaOperacion: date("fecha_operacion").notNull(),
  banco: text("banco").notNull(),
  nroOperacion: text("nro_operacion").notNull(),
  montoBase: numeric("monto_base", { precision: 10, scale: 2 }).notNull(),
  descuento: numeric("descuento", { precision: 10, scale: 2 }).notNull().default("0"),
  montoNeto: numeric("monto_neto", { precision: 10, scale: 2 }).notNull(),
  montoPagado: numeric("monto_pagado", { precision: 10, scale: 2 }).notNull(),
  voucherUrl: text("voucher_url"),
  estado: estadoPagoEnum("estado").notNull().default("VALIDADO"),
  registradoPor: integer("registrado_por"),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("pagos_nro_operacion_uq").on(t.nroOperacion),
  index("pagos_matricula_idx").on(t.matriculaId),
  index("pagos_fecha_idx").on(t.fechaOperacion),
]);

/** REQ-09 / REQ-10: descuentos aplicados o revocados, con evidencia de la causal. */
export const descuentos = pgTable("descuentos", {
  id: serial("id").primaryKey(),
  pagoId: integer("pago_id").references(() => pagos.id),
  matriculaId: integer("matricula_id").notNull().references(() => matriculas.id),
  cuotaId: integer("cuota_id").references(() => cuotas.id),
  tipo: tipoDescuentoEnum("tipo").notNull(),
  porcentaje: numeric("porcentaje", { precision: 5, scale: 2 }),
  monto: numeric("monto", { precision: 10, scale: 2 }).notNull(),
  causal: text("causal"),
  estado: estadoDescuentoEnum("estado").notNull().default("ACTIVO"),
  fechaSolicitud: date("fecha_solicitud"),
  fechaRevocacion: date("fecha_revocacion"),
  creadoPor: integer("creado_por"),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("descuentos_matricula_idx").on(t.matriculaId)]);

/** REQ-17: configuración del proveedor de IA (la API Key se guarda cifrada en producción). */
export const configuracionIa = pgTable("configuracion_ia", {
  id: serial("id").primaryKey(),
  proveedor: text("proveedor").notNull().default("LOCAL"),
  modelo: text("modelo"),
  endpoint: text("endpoint"),
  apiKeyCifrada: text("api_key_cifrada"),
  activo: boolean("activo").notNull().default(true),
  actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
});

/** REQ-21: historial auditable de consultas al asistente. */
export const consultasIa = pgTable("consultas_ia", {
  id: serial("id").primaryKey(),
  usuarioId: integer("usuario_id"),
  usuarioDni: text("usuario_dni"),
  pregunta: text("pregunta").notNull(),
  respuesta: text("respuesta").notNull(),
  proveedor: text("proveedor").notNull().default("LOCAL"),
  modo: text("modo").notNull().default("SIN_IA_EXTERNA"),
  herramientas: jsonb("herramientas"),
  duracionMs: integer("duracion_ms").notNull().default(0),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("consultas_ia_usuario_idx").on(t.usuarioId), index("consultas_ia_fecha_idx").on(t.creadoEn)]);

/** Feedback del usuario sobre una respuesta del asistente: 1 útil, -1 no útil. */
export const feedbackIa = pgTable("feedback_ia", {
  id: serial("id").primaryKey(),
  consultaId: integer("consulta_id").notNull().references(() => consultasIa.id, { onDelete: "cascade" }),
  usuarioId: integer("usuario_id").notNull(),
  valor: smallint("valor").notNull(),
  comentario: text("comentario"),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("feedback_ia_consulta_usuario_uq").on(t.consultaId, t.usuarioId)]);

export type Rol = (typeof rolEnum.enumValues)[number];
export type TipoDescuento = (typeof tipoDescuentoEnum.enumValues)[number];
export type EstadoPago = (typeof estadoPagoEnum.enumValues)[number];
export type Condicion = (typeof condicionEnum.enumValues)[number];
export type Documento = (typeof documentoEnum.enumValues)[number];
