ALTER TABLE "usuarios" ADD COLUMN "debe_cambiar_clave" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE "usuarios" SET "debe_cambiar_clave" = true WHERE "dni" IN ('20000001','20000002','20000003','20000004');
