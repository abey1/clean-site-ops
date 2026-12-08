import { buildApp } from "./app.js";
import { readServerConfig } from "./config.js";
import { assertDatabaseLogin, readDatabaseLogin } from "./database.js";

try {
  const config = readServerConfig();
  const login = readDatabaseLogin();
  if (login) {
    await assertDatabaseLogin(login);
  }
  const app = buildApp();
  app.log.info(
    {
      appEnv: config.appEnv,
      dbUser: login?.user,
      dbHost: login?.host,
    },
    "backend configuration loaded",
  );

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, "backend shutting down");
    await app.close();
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
  const message =
    error instanceof Error ? error.message : "Backend failed to start.";
  console.error(message);
  process.exit(1);
}
