import { Client } from "pg";

const EXPECTED_ROLE = "app_worker";

export type DatabaseLogin = {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
};

/**
 * Read the worker database login. Returns undefined when no database setting
 * is present, so a host process without Docker can still start the shell.
 * The password is never included in an error message.
 */
export function readDatabaseLogin(
  env: NodeJS.ProcessEnv = process.env,
): DatabaseLogin | undefined {
  return readLogin(env, EXPECTED_ROLE);
}

export async function assertDatabaseLogin(login: DatabaseLogin): Promise<void> {
  const client = new Client({
    host: login.host,
    port: login.port,
    database: login.database,
    user: login.user,
    password: login.password,
  });
  await client.connect();
  try {
    const result = await client.query<{ role: string }>(
      "SELECT current_user AS role",
    );
    const role = result.rows[0]?.role;
    if (role !== login.user) {
      throw new Error("The database session role did not match DB_USER.");
    }
  } finally {
    await client.end();
  }
}

function readLogin(
  env: NodeJS.ProcessEnv,
  expectedUser: string,
): DatabaseLogin | undefined {
  const host = env["DB_HOST"]?.trim() ?? "";
  const user = env["DB_USER"]?.trim() ?? "";
  const password = env["DB_PASSWORD"] ?? "";
  const database = env["DB_NAME"]?.trim() ?? "";
  const portRaw = env["DB_PORT"]?.trim() ?? "";
  const anySet =
    host !== "" || user !== "" || password !== "" || database !== "" || portRaw !== "";
  if (!anySet) {
    return undefined;
  }
  if (host === "" || user === "" || password === "" || database === "" || portRaw === "") {
    throw new Error(
      "Database login is incomplete. Set DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASSWORD together.",
    );
  }
  if (user !== expectedUser) {
    throw new Error(`DB_USER must be ${expectedUser}.`);
  }
  if (!/^[1-9][0-9]{0,4}$/.test(portRaw)) {
    throw new Error("DB_PORT must be a whole number from 1 to 65535.");
  }
  const port = Number(portRaw);
  if (port > 65535) {
    throw new Error("DB_PORT must be a whole number from 1 to 65535.");
  }
  return { host, port, database, user, password };
}
