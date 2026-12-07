import { buildApp } from "./app.js";
import { LISTEN_HOST, readServerConfig } from "./config.js";

try {
  const config = readServerConfig();
  const app = buildApp();
  app.log.info({ appEnv: config.appEnv }, "backend configuration loaded");
  await app.listen({ host: LISTEN_HOST, port: config.port });
} catch (error) {
  const message =
    error instanceof Error ? error.message : "Backend failed to start.";
  console.error(message);
  process.exit(1);
}
