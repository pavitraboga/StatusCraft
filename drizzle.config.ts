import { defineConfig } from "drizzle-kit";

// drizzle-kit runs outside Next.js, so load .env.local ourselves.
try {
  process.loadEnvFile(".env.local");
} catch {
  // In CI/production the variables come from the real environment instead.
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle", // generated SQL migrations live here. Commit them!
  casing: "snake_case",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
