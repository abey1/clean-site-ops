import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_BYTES = 32;

/** Store a password as scrypt parameters, salt, and hash. The password is not recoverable. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return encode(salt, derive(password, salt));
}

/** Compare a submitted password with a stored scrypt hash. A missing or foreign hash does not match. */
export function verifyPassword(password: string, stored: string | null): boolean {
  const parsed = stored === null ? null : decode(stored);
  const salt = parsed?.salt ?? randomBytes(16);
  const actual = derive(password, salt);
  if (parsed === null) {
    return false;
  }
  return timingSafeEqual(actual, parsed.hash);
}

function derive(password: string, salt: Buffer): Buffer {
  return scryptSync(password, salt, KEY_BYTES, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
}

function encode(salt: Buffer, hash: Buffer): string {
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

function decode(stored: string): { salt: Buffer; hash: Buffer } | null {
  const parts = stored.split("$");
  if (
    parts.length !== 6 ||
    parts[0] !== "scrypt" ||
    parts[1] !== String(SCRYPT_N) ||
    parts[2] !== String(SCRYPT_R) ||
    parts[3] !== String(SCRYPT_P)
  ) {
    return null;
  }
  const salt = fromBase64Url(parts[4] ?? "");
  const hash = fromBase64Url(parts[5] ?? "");
  if (salt === null || hash === null || salt.length !== 16 || hash.length !== KEY_BYTES) {
    return null;
  }
  return { salt, hash };
}

function fromBase64Url(value: string): Buffer | null {
  try {
    return Buffer.from(value, "base64url");
  } catch {
    return null;
  }
}
