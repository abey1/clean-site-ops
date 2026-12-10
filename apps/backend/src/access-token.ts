import { createHmac, timingSafeEqual } from "node:crypto";

/** Short-lived access credential. The refresh session stays at 12 hours. */
export const ACCESS_TOKEN_LIFETIME_MS = 15 * 60 * 1000;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AccessToken = {
  token: string;
  expiresAt: Date;
};

/** Sign a token for one session. The token is not stored. */
export function issueAccessToken(
  sessionId: string,
  signingKey: string,
  now = new Date(),
): AccessToken {
  const expiresAt = new Date(
    Math.floor((now.getTime() + ACCESS_TOKEN_LIFETIME_MS) / 1000) * 1000,
  );
  const payload = Buffer.from(
    JSON.stringify({ sessionId, exp: Math.floor(expiresAt.getTime() / 1000) }),
  ).toString("base64url");
  return { token: `${payload}.${sign(payload, signingKey)}`, expiresAt };
}

/** Return the session when the signature and expiry are valid. */
export function verifyAccessToken(
  token: string,
  signingKey: string,
  now = new Date(),
): { sessionId: string; expiresAt: Date } | null {
  const separator = token.lastIndexOf(".");
  if (separator <= 0) {
    return null;
  }
  const payload = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  const expected = sign(payload, signingKey);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    actualBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(actualBuffer, expectedBuffer)
  ) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object") {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  if (typeof record["sessionId"] !== "string" || !uuidPattern.test(record["sessionId"])) {
    return null;
  }
  if (typeof record["exp"] !== "number" || !Number.isInteger(record["exp"])) {
    return null;
  }
  if (record["exp"] * 1000 <= now.getTime()) {
    return null;
  }
  return {
    sessionId: record["sessionId"],
    expiresAt: new Date(record["exp"] * 1000),
  };
}

/** Absent until session refresh is configured. A blank value stays absent. */
export function readAccessTokenSigningKey(value: string | undefined): string | null {
  if (value === undefined || value.trim() === "") {
    return null;
  }
  if (/\s/.test(value)) {
    throw new Error("ACCESS_TOKEN_SIGNING_KEY must be a single token.");
  }
  return value;
}

function sign(payload: string, signingKey: string): string {
  return createHmac("sha256", signingKey).update(payload).digest("base64url");
}
