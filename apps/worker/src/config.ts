import { readAppEnvironment, type AppEnvironment } from "@cleaning-platform/backend/settings";

export const DEFAULT_PORT = 3002;
const DEFAULT_LISTEN_HOST = "127.0.0.1";

export type { AppEnvironment };

export type ServerConfig = {
  appEnv: AppEnvironment;
  port: number;
  listenHost: string;
};

/**
 * Read the non-secret process settings for this shell.
 * Missing APP_ENV defaults to development. Missing PORT defaults to 3002.
 * This does not load an env file and does not read secrets.
 */
export function readServerConfig(
  env: NodeJS.ProcessEnv = process.env,
): ServerConfig {
  return {
    appEnv: readAppEnvironment(env),
    port: readPort(env["PORT"]),
    listenHost: readListenHost(env["LISTEN_HOST"]),
  };
}

function readListenHost(value: string | undefined): string {
  const raw = value?.trim() ?? "";
  if (raw === "") {
    return DEFAULT_LISTEN_HOST;
  }
  return raw;
}

function readPort(value: string | undefined): number {
  const raw = value?.trim() ?? "";
  if (raw === "") {
    return DEFAULT_PORT;
  }
  if (!/^[1-9][0-9]{0,4}$/.test(raw)) {
    throw new Error("PORT must be a whole number from 1 to 65535.");
  }
  const port = Number(raw);
  if (port > 65535) {
    throw new Error("PORT must be a whole number from 1 to 65535.");
  }
  return port;
}
