CREATE TYPE "public"."tipo_descuento" AS ENUM('PRONTO_PAGO_MATRICULA', 'PRONTO_PAGO_PENSION', 'HERMANOS');--> statement-breakpoint
CREATE TYPE "public"."estado_pago" AS ENUM('VALIDADO', 'PENDIENTE_EVIDENCIA');--> statement-breakpoint
CREATE TYPE "public"."estado_descuento" AS ENUM('ACTIVO', 'REVOCADO');--> statement-breakpoint
CREATE TABLE "pagos" (
	"id" serial PRIMARY KEY NOT NULL,
	"matricula_id" integer NOT NULL,
	"cuota_id" integer NOT NULL,
	"fecha_operacion" date NOT NULL,
	"banco" text NOT NULL,
	"nro_operacion" text NOT NULL,
	"monto_base" numeric(10, 2) NOT NULL,
	"descuento" numeric(10, 2) DEFAULT '0' NOT NULL,
	"monto_neto" numeric(10, 2) NOT NULL,
	"monto_pagado" numeric(10, 2) NOT NULL,
	"voucher_url" text,
	"estado" "estado_pago" DEFAULT 'VALIDADO' NOT NULL,
	"registrado_por" integer,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "descuentos" (
	"id" serial PRIMARY KEY NOT NULL,
	"pago_id" integer,
	"matricula_id" integer NOT NULL,
	"cuota_id" integer,
	"tipo" "tipo_descuento" NOT NULL,
	"porcentaje" numeric(5, 2),
	"monto" numeric(10, 2) NOT NULL,
	"causal" text,
	"estado" "estado_descuento" DEFAULT 'ACTIVO' NOT NULL,
	"fecha_solicitud" date,
	"fecha_revocacion" date,
	"creado_por" integer,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_matricula_id_matriculas_id_fk" FOREIGN KEY ("matricula_id") REFERENCES "public"."matriculas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_cuota_id_cuotas_id_fk" FOREIGN KEY ("cuota_id") REFERENCES "public"."cuotas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "descuentos" ADD CONSTRAINT "descuentos_pago_id_pagos_id_fk" FOREIGN KEY ("pago_id") REFERENCES "public"."pagos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "descuentos" ADD CONSTRAINT "descuentos_matricula_id_matriculas_id_fk" FOREIGN KEY ("matricula_id") REFERENCES "public"."matriculas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "descuentos" ADD CONSTRAINT "descuentos_cuota_id_cuotas_id_fk" FOREIGN KEY ("cuota_id") REFERENCES "public"."cuotas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pagos_nro_operacion_uq" ON "pagos" USING btree ("nro_operacion");--> statement-breakpoint
CREATE INDEX "pagos_matricula_idx" ON "pagos" USING btree ("matricula_id");--> statement-breakpoint
CREATE INDEX "pagos_fecha_idx" ON "pagos" USING btree ("fecha_operacion");--> statement-breakpoint
CREATE INDEX "descuentos_matricula_idx" ON "descuentos" USING btree ("matricula_id");--> statement-breakpoint
