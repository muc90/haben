import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: [
    "./src/server/db/schema.ts",
    "./src/server/db/schema-rechner.ts",
    "./src/server/db/schema-plan.ts",
    "./src/server/db/schema-vorgang.ts",
    "./src/server/db/schema-versand.ts",
  ],
  out: "./drizzle",
  dbCredentials: { url: process.env.BETRIEB_MIGRATION_DATABASE_URL ?? "postgres://haben:haben@localhost:5432/betrieb" },
});
