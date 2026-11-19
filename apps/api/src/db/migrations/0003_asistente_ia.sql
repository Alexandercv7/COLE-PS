CREATE TABLE "configuracion_ia" (
	"id" serial PRIMARY KEY NOT NULL,
	"proveedor" text DEFAULT 'LOCAL' NOT NULL,
	"modelo" text,
	"endpoint" text,
	"api_key_cifrada" text,
	"activo" boolean DEFAULT true NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consultas_ia" (
	"id" serial PRIMARY KEY NOT NULL,
	"usuario_id" integer,
	"usuario_dni" text,
	"pregunta" text NOT NULL,
	"respuesta" text NOT NULL,
	"proveedor" text DEFAULT 'LOCAL' NOT NULL,
	"modo" text DEFAULT 'SIN_IA_EXTERNA' NOT NULL,
	"herramientas" jsonb,
	"duracion_ms" integer DEFAULT 0 NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "consultas_ia_usuario_idx" ON "consultas_ia" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "consultas_ia_fecha_idx" ON "consultas_ia" USING btree ("creado_en");--> statement-breakpoint
