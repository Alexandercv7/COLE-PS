import { defineConfig } from "drizzle-kit";

// Las migraciones SQL versionadas (RNF-08) se generan en src/db/migrations.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
});
