import { createHmac, timingSafeEqual } from "node:crypto";
import { readApiSettings, requireUploadTokenSigningKey } from "./api-settings.js";

const purpose = "PUBLIC_REPORT_PHOTO";

export type PublicUploadClaims = {
  reportId: string;
  businessId: string;
  tokenHash: string;
  exp: number;
};

/**
 * Sign one public photograph upload.
 * The token is not stored. The signing secret is not returned.
 */
export function signPublicUploadToken(
  claims: { reportId: string; businessId: string; tokenHash: string },
  now: Date,
): string | null {
  let secret: string;
  try {
    secret = requireUploadTokenSigningKey(readApiSettings());
  } catch {
    return null;
  }
  const lifetime = readApiSettings().uploadAuthorisationSeconds;
  const payload = Buffer.from(JSON.stringify({
    reportId: claims.reportId,
    businessId: claims.businessId,
    purpose,
    tokenHash: claims.tokenHash,
    exp: Math.floor(now.getTime() / 1000) + lifetime,
  })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function readPublicUploadToken(token: unknown, now: Date): PublicUploadClaims | null {
  if (typeof token !== "string" || !token.includes(".")) return null;
  let secret: string;
  try {
    secret = requireUploadTokenSigningKey(readApiSettings());
  } catch {
    return null;
  }
  const separator = token.lastIndexOf(".");
  const payload = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  let parsed: { reportId?: unknown; businessId?: unknown; purpose?: unknown; tokenHash?: unknown; exp?: unknown };
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as typeof parsed;
  } catch {
    return null;
  }
  if (
    typeof parsed.reportId !== "string" ||
    typeof parsed.businessId !== "string" ||
    typeof parsed.tokenHash !== "string" ||
    parsed.purpose !== purpose ||
    typeof parsed.exp !== "number" ||
    parsed.exp * 1000 <= now.getTime()
  ) {
    return null;
  }
  return {
    reportId: parsed.reportId,
    businessId: parsed.businessId,
    tokenHash: parsed.tokenHash,
    exp: parsed.exp,
  };
}
