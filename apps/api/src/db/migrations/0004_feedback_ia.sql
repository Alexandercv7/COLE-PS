CREATE TABLE "feedback_ia" (
	"id" serial PRIMARY KEY NOT NULL,
	"consulta_id" integer NOT NULL,
	"usuario_id" integer NOT NULL,
	"valor" smallint NOT NULL,
	"comentario" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "feedback_ia" ADD CONSTRAINT "feedback_ia_consulta_id_consultas_ia_id_fk" FOREIGN KEY ("consulta_id") REFERENCES "consultas_ia"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "feedback_ia_consulta_usuario_uq" ON "feedback_ia" USING btree ("consulta_id","usuario_id");
