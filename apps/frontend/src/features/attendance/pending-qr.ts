const PENDING_QR_KEY = "cleaning-platform.pending-site-qr";

/** Keep the scanned site token across cleaner sign-in. The token is not logged. */
export function rememberPendingSiteQr(token: string): void {
  const trimmed = token.trim();
  if (trimmed === "") return;
  sessionStorage.setItem(PENDING_QR_KEY, trimmed);
}

export function readPendingSiteQr(): string | null {
  const value = sessionStorage.getItem(PENDING_QR_KEY);
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function forgetPendingSiteQr(): void {
  sessionStorage.removeItem(PENDING_QR_KEY);
}

export function safeAppPath(path: string): string {
  if (path === "/" || path === "") return "/";
  return "/";
}
