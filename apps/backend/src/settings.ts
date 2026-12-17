export const PHOTOGRAPH_FORMATS = ["jpeg", "png", "webp"] as const;

export type AppEnvironment = "development" | "production";

export type SharedLimits = {
  attachmentMaxBytes: number;
  imageMaxDecodedPixels: number;
};

export type StorageSettings = {
  accountName: string;
  container: string;
  blobEndpoint: string;
  publicBlobEndpoint: string;
};

export type EmailProviderName = "none" | "mailpit" | "azure";

export type EmailDeliverySettings =
  | { provider: "none" }
  | { provider: "mailpit"; host: string; port: number; senderAddress: string }
  | { provider: "azure"; connectionString: string; senderAddress: string };

export type WorkerSettings = SharedLimits & {
  appEnv: AppEnvironment;
  pendingUploadSeconds: number;
  orphanBlobGraceSeconds: number;
  storage: StorageSettings | null;
  emailProvider: EmailProviderName;
};

export function readAppEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): AppEnvironment {
  const raw = env["APP_ENV"]?.trim() ?? "";
  if (raw === "" || raw === "development") {
    return "development";
  }
  if (raw === "production") {
    return "production";
  }
  throw new Error("APP_ENV must be development or production.");
}

export function readSharedLimits(env: NodeJS.ProcessEnv = process.env): SharedLimits {
  return {
    attachmentMaxBytes: readWholeNumber(env["ATTACHMENT_MAX_BYTES"], "ATTACHMENT_MAX_BYTES"),
    imageMaxDecodedPixels: readWholeNumber(
      env["IMAGE_MAX_DECODED_PIXELS"],
      "IMAGE_MAX_DECODED_PIXELS",
    ),
  };
}

export function readWorkerSettings(env: NodeJS.ProcessEnv = process.env): WorkerSettings {
  const appEnv = readAppEnvironment(env);
  rejectProductionEmulator(appEnv, env);
  const email = readEmailDeliverySettings(env, appEnv);
  return {
    appEnv,
    ...readSharedLimits(env),
    pendingUploadSeconds: readWholeNumber(
      env["PENDING_UPLOAD_SECONDS"],
      "PENDING_UPLOAD_SECONDS",
    ),
    orphanBlobGraceSeconds: readWholeNumber(
      env["ORPHAN_BLOB_GRACE_SECONDS"],
      "ORPHAN_BLOB_GRACE_SECONDS",
    ),
    storage: readStorageSettings(env),
    emailProvider: email.provider,
  };
}

/**
 * Choose the account-mail provider.
 * Development does not use Azure unless EMAIL_PROVIDER is azure.
 * Production rejects Mailpit and requires a complete Azure configuration.
 * The returned connection string is for the sender only. Do not log it.
 */
export function readEmailDeliverySettings(
  env: NodeJS.ProcessEnv = process.env,
  appEnv: AppEnvironment = readAppEnvironment(env),
): EmailDeliverySettings {
  const selected = env["EMAIL_PROVIDER"]?.trim().toLowerCase() ?? "";
  if (selected !== "" && selected !== "mailpit" && selected !== "azure") {
    throw new Error("EMAIL_PROVIDER must be mailpit or azure.");
  }
  if (selected === "mailpit") {
    if (appEnv === "production") {
      throw new Error(
        "Production must use Azure Communication Services for email. Mailpit is only for local development.",
      );
    }
    return readMailpitSettings(env);
  }
  if (appEnv === "production" || selected === "azure") {
    return readAzureEmailSettings(env, appEnv);
  }
  return { provider: "none" };
}

export function rejectProductionEmulator(
  appEnv: AppEnvironment,
  env: NodeJS.ProcessEnv,
): void {
  if (appEnv !== "production") {
    return;
  }
  const name = env["AZURITE_ACCOUNT_NAME"]?.trim() ?? "";
  const key = env["AZURITE_ACCOUNT_KEY"] ?? "";
  if (name !== "" || key.trim() !== "") {
    throw new Error("Production must not use the Azurite storage emulator.");
  }
}

export function readStorageSettings(env: NodeJS.ProcessEnv): StorageSettings | null {
  const accountName = env["STORAGE_ACCOUNT_NAME"]?.trim() ?? "";
  const container = env["STORAGE_CONTAINER"]?.trim() ?? "";
  const blobEndpoint = env["STORAGE_BLOB_ENDPOINT"]?.trim() ?? "";
  if (accountName === "" && container === "" && blobEndpoint === "") {
    return null;
  }
  if (accountName === "" || container === "" || blobEndpoint === "") {
    throw new Error(
      "Set STORAGE_ACCOUNT_NAME, STORAGE_CONTAINER, and STORAGE_BLOB_ENDPOINT together.",
    );
  }
  const publicBlobEndpoint = env["STORAGE_PUBLIC_BLOB_ENDPOINT"]?.trim() || blobEndpoint;
  return { accountName, container, blobEndpoint, publicBlobEndpoint };
}

function readMailpitSettings(env: NodeJS.ProcessEnv): EmailDeliverySettings {
  const host = env["MAILPIT_SMTP_HOST"]?.trim() || "127.0.0.1";
  if (host.includes("/") || /\s/.test(host)) {
    throw new Error("MAILPIT_SMTP_HOST must be a host name.");
  }
  const portText = env["MAILPIT_SMTP_PORT"]?.trim() ?? "";
  const port = portText === "" ? 1025 : readWholeNumber(portText, "MAILPIT_SMTP_PORT", 1, 65535);
  const senderAddress = env["EMAIL_SENDER_ADDRESS"]?.trim() || "DoNotReply@localhost";
  return { provider: "mailpit", host, port, senderAddress };
}

function readAzureEmailSettings(
  env: NodeJS.ProcessEnv,
  appEnv: AppEnvironment,
): EmailDeliverySettings {
  const senderAddress = env["EMAIL_SENDER_ADDRESS"]?.trim() ?? "";
  const connectionString = azureConnectionString(env);
  if (senderAddress !== "" && connectionString !== "") {
    return { provider: "azure", connectionString, senderAddress };
  }
  if (appEnv !== "production" && azureCredentialsBlank(env)) {
    return { provider: "none" };
  }
  throw new Error("Account email is not configured.");
}

function azureCredentialsBlank(env: NodeJS.ProcessEnv): boolean {
  return (
    (env["COMMUNICATION_SERVICES_CONNECTION_STRING"]?.trim() ?? "") === "" &&
    (env["COMMUNICATION_SERVICES_ENDPOINT"]?.trim() ?? "") === "" &&
    (env["COMMUNICATION_SERVICES_ACCESS_KEY"]?.trim() ?? "") === ""
  );
}

function azureConnectionString(env: NodeJS.ProcessEnv): string {
  const connectionString = env["COMMUNICATION_SERVICES_CONNECTION_STRING"]?.trim() ?? "";
  if (connectionString !== "") {
    return connectionString;
  }
  const endpoint = env["COMMUNICATION_SERVICES_ENDPOINT"]?.trim() ?? "";
  const accessKey = env["COMMUNICATION_SERVICES_ACCESS_KEY"]?.trim() ?? "";
  if (endpoint === "" || accessKey === "") {
    return "";
  }
  const normalized = endpoint.endsWith("/") ? endpoint : `${endpoint}/`;
  return `endpoint=${normalized};accesskey=${accessKey}`;
}

export function readWholeNumber(
  value: string | undefined,
  name: string,
  minimum = 1,
  maximum?: number,
): number {
  const raw = value?.trim() ?? "";
  if (!/^[1-9][0-9]*$/.test(raw)) {
    throw new Error(`${name} must be a positive whole number.`);
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < minimum) {
    throw new Error(`${name} must be a positive whole number.`);
  }
  if (maximum !== undefined && parsed > maximum) {
    throw new Error(`${name} must be a whole number from ${minimum} to ${maximum}.`);
  }
  return parsed;
}
