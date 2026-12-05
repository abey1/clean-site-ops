import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, env } from "prisma/config";

const packageDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(packageDir, "../../.env") });

// Prisma CLI uses the migration login. Runtime processes use DATABASE_URL
// with app_api or app_worker, set by that process, not this file.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DIRECT_DATABASE_URL"),
  },
});
