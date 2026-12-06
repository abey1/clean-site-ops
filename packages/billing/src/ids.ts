import { BillingConfigError } from "./errors.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const nilUuid = "00000000-0000-0000-0000-000000000000";

export function requireBusinessId(businessId: string): string {
  if (!uuidPattern.test(businessId) || businessId.toLowerCase() === nilUuid) {
    throw new BillingConfigError("businessId must be a real UUID.");
  }
  return businessId.toLowerCase();
}

export function businessIdFromMetadata(
  metadata: StripeMetadata | null | undefined,
): string | null {
  const value = metadata?.["businessId"];
  if (typeof value !== "string") {
    return null;
  }
  if (!uuidPattern.test(value) || value.toLowerCase() === nilUuid) {
    return null;
  }
  return value.toLowerCase();
}

export function requireHttpsUrl(value: string, name: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BillingConfigError(`${name} must be an absolute URL.`);
  }
  const localHttp = url.protocol === "http:" && url.hostname === "localhost";
  if (url.protocol !== "https:" && !localHttp) {
    throw new BillingConfigError(
      `${name} must use https, or http://localhost for local development.`,
    );
  }
  return value;
}

type StripeMetadata = { [key: string]: string };
