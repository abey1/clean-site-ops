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

export type WorkerSettings = SharedLimits & {
  appEnv: AppEnvironment;
  pendingUploadSeconds: number;
  orphanBlobGraceSeconds: number;
  storage: StorageSettings | null;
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
  };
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
