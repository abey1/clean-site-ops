import {
  assertRuntimePool,
  closePrismaClients,
  probeDatabase,
} from "@cleaning-platform/database";
import { readWorkerSettings } from "@cleaning-platform/backend/settings";
import { buildApp } from "./app.js";
import { readServerConfig } from "./config.js";
import { assertProcessLogin } from "./process-login.js";

try {
  const config = readServerConfig();
  const settings = readWorkerSettings(process.env);
  if (databaseSettingsPresent(process.env)) {
    assertProcessLogin("app_worker");
    await assertRuntimePool("app_worker");
  }
  const app = buildApp(async () => {
    if (!databaseSettingsPresent(process.env)) {
      throw new Error("The database health probe failed.");
    }
    await probeDatabase("app_worker");
  });
  app.log.info(
    {
      appEnv: settings.appEnv,
      attachmentMaxBytes: settings.attachmentMaxBytes,
      emailProvider: settings.emailProvider,
      pools: databaseSettingsPresent(process.env) ? ["app_worker"] : [],
      dbHost: process.env["DB_HOST"]?.trim() || undefined,
    },
    "worker configuration loaded",
  );

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, "worker shutting down");
    await app.close();
    await closePrismaClients();
    process.exit(0);
  };
  process.once("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
  process.once("SIGINT", () => {
    void shutdown("SIGINT");
  });

  await app.listen({ host: config.listenHost, port: config.port });
} catch (error) {
  const message = error instanceof Error ? error.message : "Worker failed to start.";
  console.error(message);
  await closePrismaClients();
  process.exit(1);
}

function databaseSettingsPresent(env: NodeJS.ProcessEnv): boolean {
  const keys = ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD"];
  return keys.some((key) => (env[key]?.trim() ?? "") !== "");
}
