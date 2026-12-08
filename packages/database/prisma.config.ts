import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, env } from "prisma/config";

const packageDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(packageDir, "../../.env") });

// Prisma CLI uses the migration login. Runtime pools use their own roles.
// This file does not choose app_api, app_worker, app_public_report, or app_reporting.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DIRECT_DATABASE_URL"),
  },
});
