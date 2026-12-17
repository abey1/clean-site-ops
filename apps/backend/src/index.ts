import {
  assertRuntimePool,
  closePrismaClients,
  probeDatabase,
} from "@cleaning-platform/database";
import { readApiSettings } from "./api-settings.js";
import { buildApp } from "./app.js";
import { attachMessageSocket } from "./message-delivery.js";
import { readServerConfig } from "./config.js";
import { assertProcessLogin } from "./process-login.js";

const apiPools = ["app_api", "app_public_report"] as const;

try {
  const config = readServerConfig();
  const settings = readApiSettings(process.env, config.appEnv);
  if (databaseSettingsPresent(process.env)) {
    assertProcessLogin("app_api");
    await assertRuntimePool("app_api");
    await assertRuntimePool("app_public_report");
  }
  const app = buildApp(async () => {
    if (!databaseSettingsPresent(process.env)) {
      throw new Error("The database health probe failed.");
    }
    await probeDatabase("app_api");
    await probeDatabase("app_public_report");
  });
  attachMessageSocket(app.server);
  app.log.info(
    {
      appEnv: config.appEnv,
      photoMaxAttachments: settings.photoMaxAttachments,
      uploadTokenConfigured: settings.uploadTokenSigningKey !== null,
      accessTokenConfigured: settings.accessTokenSigningKey !== null,
      emailProvider: settings.emailProvider,
      pools: databaseSettingsPresent(process.env) ? apiPools : [],
      dbHost: process.env["DB_HOST"]?.trim() || undefined,
    },
    "backend configuration loaded",
  );

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, "backend shutting down");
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
  const message = error instanceof Error ? error.message : "Backend failed to start.";
  console.error(message);
  await closePrismaClients();
  process.exit(1);
}

function databaseSettingsPresent(env: NodeJS.ProcessEnv): boolean {
  const keys = [
    "DATABASE_URL",
    "DB_HOST",
    "DB_PORT",
    "DB_NAME",
    "DB_USER",
    "DB_PASSWORD",
    "PUBLIC_REPORT_DB_PASSWORD",
  ];
  return keys.some((key) => (env[key]?.trim() ?? "") !== "");
}
