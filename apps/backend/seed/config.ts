import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SEED_PASSWORD = "password";
export const SEED_MARKER = "cleanprof-mock-seed-v1";

export type SeedMode = "seed" | "dry-run" | "validate" | "live-attendance";

export type SeedConfig = {
  mode: SeedMode;
  randomSeed: number;
  referenceDate: Date;
  outputDir: string;
};

export function loadRootEnv(): void {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const values = readEnvFile(resolve(root, ".env"));
  for (const [key, value] of Object.entries(values)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
  process.env.DB_HOST = process.env.DB_HOST?.trim() || "127.0.0.1";
  process.env.DB_PORT = process.env.DB_PORT?.trim() || values.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = process.env.DB_NAME?.trim() || values.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = "app_api";
  process.env.DB_PASSWORD = process.env.DB_PASSWORD?.trim() || values.POSTGRES_API_PASSWORD || "";
  process.env.PUBLIC_REPORT_DB_PASSWORD = process.env.PUBLIC_REPORT_DB_PASSWORD?.trim() || values.POSTGRES_PUBLIC_REPORT_PASSWORD || "";
  delete process.env.DATABASE_URL;
}

export function readSeedConfig(argv: string[]): SeedConfig {
  const mode: SeedMode = argv.includes("--validate")
    ? "validate"
    : argv.includes("--dry-run")
      ? "dry-run"
      : argv.includes("--live-attendance")
        ? "live-attendance"
        : "seed";
  const seedText = process.env.MOCK_DATA_SEED_RANDOM?.trim() || "20270102";
  const randomSeed = Number(seedText);
  if (!Number.isInteger(randomSeed)) {
    throw new Error("MOCK_DATA_SEED_RANDOM must be an integer.");
  }
  const referenceText = process.env.MOCK_DATA_SEED_REFERENCE_DATE?.trim() || "";
  const referenceDate = referenceText === "" ? new Date() : new Date(referenceText);
  if (Number.isNaN(referenceDate.getTime())) {
    throw new Error("MOCK_DATA_SEED_REFERENCE_DATE must be a valid date.");
  }
  return {
    mode,
    randomSeed,
    referenceDate,
    outputDir: resolve(dirname(fileURLToPath(import.meta.url)), "../seed-output"),
  };
}

function readEnvFile(filePath: string): Record<string, string> {
  const values: Record<string, string> = {};
  let text = "";
  try {
    text = readFileSync(filePath, "utf8");
  } catch {
    return values;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}
