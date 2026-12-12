const expectedMessage = {
  app_api: "DB_USER must be app_api",
  app_worker: "DB_USER must be app_worker",
} as const;

export type ProcessLogin = keyof typeof expectedMessage;

/** Refuse a process login other than the role this process is allowed to use. */
export function assertProcessLogin(
  expected: ProcessLogin,
  env: NodeJS.ProcessEnv = process.env,
): void {
  const dbUser = env.DB_USER?.trim() ?? "";
  const url = env.DATABASE_URL?.trim() ?? "";
  if (dbUser === "" && url === "") {
    throw new Error(expectedMessage[expected]);
  }
  if (dbUser !== "" && dbUser !== expected) {
    throw new Error(expectedMessage[expected]);
  }
  if (url !== "" && roleFromUrl(url) !== expected) {
    throw new Error(expectedMessage[expected]);
  }
}

function roleFromUrl(connectionString: string): string | undefined {
  try {
    return decodeURIComponent(new URL(connectionString).username);
  } catch {
    return undefined;
  }
}
