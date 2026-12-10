import { SESSION_LIFETIME_MS } from "./sign-in.js";

const COOKIE_NAME = "refresh";
const MAX_AGE_SECONDS = SESSION_LIFETIME_MS / 1000;

/** HttpOnly cookie for the session id. The path is only the refresh route. */
export function refreshCookie(sessionId: string, secure: boolean): string {
  return `${COOKIE_NAME}=${sessionId}; HttpOnly; Path=/session; SameSite=Lax; Max-Age=${MAX_AGE_SECONDS}${secureFlag(secure)}`;
}

/** Remove the refresh cookie. The path matches the cookie that sign-in sets. */
export function clearRefreshCookie(secure: boolean): string {
  return `${COOKIE_NAME}=; HttpOnly; Path=/session; SameSite=Lax; Max-Age=0${secureFlag(secure)}`;
}

export function readRefreshSessionId(cookieHeader: string | undefined): string | null {
  if (cookieHeader === undefined || cookieHeader.trim() === "") {
    return null;
  }
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) {
      continue;
    }
    const name = part.slice(0, separator).trim();
    if (name === COOKIE_NAME) {
      return part.slice(separator + 1).trim();
    }
  }
  return null;
}

export function refreshCookieIsSecure(env: NodeJS.ProcessEnv = process.env): boolean {
  return env["APP_ENV"]?.trim() === "production";
}

function secureFlag(secure: boolean): string {
  return secure ? "; Secure" : "";
}
