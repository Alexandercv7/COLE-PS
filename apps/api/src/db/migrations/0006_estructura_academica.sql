ALTER TABLE "grados" ADD COLUMN "activo" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "aulas" ADD COLUMN "activo" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
-- El colegio solo tiene Inicial y Primaria: la estructura de Secundaria (datos semilla) se desactiva sin borrar historial.
UPDATE "aulas" SET "activo" = false WHERE "grado_id" IN (SELECT g."id" FROM "grados" g JOIN "niveles" n ON n."id" = g."nivel_id" WHERE n."nombre" = 'Secundaria');
--> statement-breakpoint
UPDATE "grados" SET "activo" = false WHERE "nivel_id" IN (SELECT "id" FROM "niveles" WHERE "nombre" = 'Secundaria');
