CREATE TYPE "public"."concepto" AS ENUM('MATRICULA', 'CUOTA', 'PACK_MODULOS');--> statement-breakpoint
CREATE TYPE "public"."condicion" AS ENUM('NUEVO', 'ANTIGUO', 'REINGRESANTE');--> statement-breakpoint
CREATE TYPE "public"."documento" AS ENUM('DNI', 'PARTIDA_NACIMIENTO', 'FICHA_SIAGIE', 'CERTIFICADO_ESTUDIOS', 'RESOLUCION_TRASLADO', 'CONSTANCIA_NO_ADEUDO', 'INFORME_MEDICO_PSICOPEDAGOGICO');--> statement-breakpoint
CREATE TYPE "public"."estado_cuota" AS ENUM('PENDIENTE', 'PAGADA', 'VENCIDA');--> statement-breakpoint
CREATE TYPE "public"."estado_matricula" AS ENUM('BORRADOR', 'CONFIRMADA', 'ANULADA');--> statement-breakpoint
CREATE TYPE "public"."origen" AS ENUM('OPERACION_2027', 'HISTORICO');--> statement-breakpoint
CREATE TYPE "public"."rol" AS ENUM('PROMOTORIA', 'DIRECCION', 'ADMINISTRACION', 'DOCENTE', 'SOPORTE');--> statement-breakpoint
CREATE TYPE "public"."tipo_matricula" AS ENUM('REGULAR', 'EXTEMPORANEA');--> statement-breakpoint
CREATE TABLE "anios_lectivos" (
	"anio" integer PRIMARY KEY NOT NULL,
	"activo" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "apoderados" (
	"id" serial PRIMARY KEY NOT NULL,
	"dni" text NOT NULL,
	"nombres" text NOT NULL,
	"celular" text,
	"email" text
);
--> statement-breakpoint
CREATE TABLE "auditoria" (
	"id" serial PRIMARY KEY NOT NULL,
	"fecha" timestamp with time zone DEFAULT now() NOT NULL,
	"usuario_id" integer,
	"usuario_dni" text,
	"accion" text NOT NULL,
	"entidad" text,
	"entidad_id" text,
	"detalle" jsonb,
	"ip" text,
	"resultado" text DEFAULT 'OK' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aulas" (
	"id" serial PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"grado_id" integer NOT NULL,
	"seccion" text NOT NULL,
	"aforo" integer DEFAULT 20 NOT NULL,
	"reserva_ley_32289" integer DEFAULT 2 NOT NULL,
	"docente_tutor_id" integer
);
--> statement-breakpoint
CREATE TABLE "cuotas" (
	"id" serial PRIMARY KEY NOT NULL,
	"matricula_id" integer NOT NULL,
	"concepto" "concepto" NOT NULL,
	"numero" integer DEFAULT 0 NOT NULL,
	"vencimiento" date NOT NULL,
	"monto_base" numeric(10, 2) NOT NULL,
	"descuento" numeric(10, 2) DEFAULT '0' NOT NULL,
	"monto_pagado" numeric(10, 2) DEFAULT '0' NOT NULL,
	"estado" "estado_cuota" DEFAULT 'PENDIENTE' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "docentes" (
	"id" serial PRIMARY KEY NOT NULL,
	"dni" text NOT NULL,
	"nombres" text NOT NULL,
	"email" text
);
--> statement-breakpoint
CREATE TABLE "estudiante_apoderados" (
	"estudiante_id" integer NOT NULL,
	"apoderado_id" integer NOT NULL,
	"parentesco" text NOT NULL,
	"principal" boolean DEFAULT false NOT NULL,
	CONSTRAINT "estudiante_apoderados_estudiante_id_apoderado_id_pk" PRIMARY KEY("estudiante_id","apoderado_id")
);
--> statement-breakpoint
CREATE TABLE "estudiantes" (
	"id" serial PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"dni" text NOT NULL,
	"apellidos_nombres" text NOT NULL,
	"fecha_nacimiento" date NOT NULL,
	"condicion" "condicion" NOT NULL,
	"solicita_vacante_reservada" boolean DEFAULT false NOT NULL,
	"deuda_2026" numeric(10, 2) DEFAULT '0' NOT NULL,
	"origen" "origen" DEFAULT 'OPERACION_2027' NOT NULL,
	"lote_id" integer,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "grados" (
	"id" serial PRIMARY KEY NOT NULL,
	"nivel_id" integer NOT NULL,
	"nombre" text NOT NULL,
	"orden" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "historial_academico" (
	"id" serial PRIMARY KEY NOT NULL,
	"estudiante_id" integer NOT NULL,
	"anio" integer NOT NULL,
	"grado" text NOT NULL,
	"seccion" text,
	"estado" text NOT NULL,
	"origen" "origen" DEFAULT 'HISTORICO' NOT NULL,
	"lote_id" integer
);
--> statement-breakpoint
CREATE TABLE "lotes_migracion" (
	"id" serial PRIMARY KEY NOT NULL,
	"fuente" text NOT NULL,
	"descripcion" text,
	"filas_leidas" integer DEFAULT 0 NOT NULL,
	"filas_cargadas" integer DEFAULT 0 NOT NULL,
	"filas_rechazadas" integer DEFAULT 0 NOT NULL,
	"brechas" jsonb,
	"usuario_id" integer,
	"fecha" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "matricula_documentos" (
	"matricula_id" integer NOT NULL,
	"documento" "documento" NOT NULL,
	"presente" boolean DEFAULT false NOT NULL,
	CONSTRAINT "matricula_documentos_matricula_id_documento_pk" PRIMARY KEY("matricula_id","documento")
);
--> statement-breakpoint
CREATE TABLE "matriculas" (
	"id" serial PRIMARY KEY NOT NULL,
	"estudiante_id" integer NOT NULL,
	"anio" integer NOT NULL,
	"aula_id" integer NOT NULL,
	"tipo" "tipo_matricula",
	"estado" "estado_matricula" DEFAULT 'BORRADOR' NOT NULL,
	"vacante_reservada" boolean DEFAULT false NOT NULL,
	"procede_otra_ie" boolean DEFAULT false NOT NULL,
	"fecha_confirmacion" date,
	"motivo_bloqueo" text,
	"creado_por" integer,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "niveles" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tokens_recuperacion" (
	"id" serial PRIMARY KEY NOT NULL,
	"usuario_id" integer NOT NULL,
	"token_hash" text NOT NULL,
	"expira_en" timestamp with time zone NOT NULL,
	"usado" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" serial PRIMARY KEY NOT NULL,
	"dni" text NOT NULL,
	"nombres" text NOT NULL,
	"email" text,
	"rol" "rol" NOT NULL,
	"docente_id" integer,
	"password_hash" text NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"intentos_fallidos" integer DEFAULT 0 NOT NULL,
	"bloqueado_hasta" timestamp with time zone,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "aulas" ADD CONSTRAINT "aulas_grado_id_grados_id_fk" FOREIGN KEY ("grado_id") REFERENCES "public"."grados"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aulas" ADD CONSTRAINT "aulas_docente_tutor_id_docentes_id_fk" FOREIGN KEY ("docente_tutor_id") REFERENCES "public"."docentes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cuotas" ADD CONSTRAINT "cuotas_matricula_id_matriculas_id_fk" FOREIGN KEY ("matricula_id") REFERENCES "public"."matriculas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estudiante_apoderados" ADD CONSTRAINT "estudiante_apoderados_estudiante_id_estudiantes_id_fk" FOREIGN KEY ("estudiante_id") REFERENCES "public"."estudiantes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estudiante_apoderados" ADD CONSTRAINT "estudiante_apoderados_apoderado_id_apoderados_id_fk" FOREIGN KEY ("apoderado_id") REFERENCES "public"."apoderados"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estudiantes" ADD CONSTRAINT "estudiantes_lote_id_lotes_migracion_id_fk" FOREIGN KEY ("lote_id") REFERENCES "public"."lotes_migracion"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grados" ADD CONSTRAINT "grados_nivel_id_niveles_id_fk" FOREIGN KEY ("nivel_id") REFERENCES "public"."niveles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "historial_academico" ADD CONSTRAINT "historial_academico_estudiante_id_estudiantes_id_fk" FOREIGN KEY ("estudiante_id") REFERENCES "public"."estudiantes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "historial_academico" ADD CONSTRAINT "historial_academico_lote_id_lotes_migracion_id_fk" FOREIGN KEY ("lote_id") REFERENCES "public"."lotes_migracion"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matricula_documentos" ADD CONSTRAINT "matricula_documentos_matricula_id_matriculas_id_fk" FOREIGN KEY ("matricula_id") REFERENCES "public"."matriculas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matriculas" ADD CONSTRAINT "matriculas_estudiante_id_estudiantes_id_fk" FOREIGN KEY ("estudiante_id") REFERENCES "public"."estudiantes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matriculas" ADD CONSTRAINT "matriculas_aula_id_aulas_id_fk" FOREIGN KEY ("aula_id") REFERENCES "public"."aulas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tokens_recuperacion" ADD CONSTRAINT "tokens_recuperacion_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "apoderados_dni_uq" ON "apoderados" USING btree ("dni");--> statement-breakpoint
CREATE INDEX "auditoria_fecha_idx" ON "auditoria" USING btree ("fecha");--> statement-breakpoint
CREATE INDEX "auditoria_accion_idx" ON "auditoria" USING btree ("accion");--> statement-breakpoint
CREATE UNIQUE INDEX "aulas_codigo_uq" ON "aulas" USING btree ("codigo");--> statement-breakpoint
CREATE UNIQUE INDEX "aulas_grado_seccion_uq" ON "aulas" USING btree ("grado_id","seccion");--> statement-breakpoint
CREATE UNIQUE INDEX "cuotas_matricula_concepto_uq" ON "cuotas" USING btree ("matricula_id","concepto","numero");--> statement-breakpoint
CREATE UNIQUE INDEX "docentes_dni_uq" ON "docentes" USING btree ("dni");--> statement-breakpoint
CREATE UNIQUE INDEX "estudiantes_dni_uq" ON "estudiantes" USING btree ("dni");--> statement-breakpoint
CREATE UNIQUE INDEX "estudiantes_codigo_uq" ON "estudiantes" USING btree ("codigo");--> statement-breakpoint
CREATE INDEX "estudiantes_nombre_idx" ON "estudiantes" USING btree ("apellidos_nombres");--> statement-breakpoint
CREATE UNIQUE INDEX "grados_nivel_nombre_uq" ON "grados" USING btree ("nivel_id","nombre");--> statement-breakpoint
CREATE UNIQUE INDEX "historial_est_anio_uq" ON "historial_academico" USING btree ("estudiante_id","anio");--> statement-breakpoint
CREATE UNIQUE INDEX "matriculas_vigente_uq" ON "matriculas" USING btree ("estudiante_id","anio") WHERE "matriculas"."estado" <> 'ANULADA';--> statement-breakpoint
CREATE INDEX "matriculas_aula_idx" ON "matriculas" USING btree ("aula_id","anio");--> statement-breakpoint
CREATE UNIQUE INDEX "niveles_nombre_uq" ON "niveles" USING btree ("nombre");--> statement-breakpoint
CREATE UNIQUE INDEX "usuarios_dni_uq" ON "usuarios" USING btree ("dni");