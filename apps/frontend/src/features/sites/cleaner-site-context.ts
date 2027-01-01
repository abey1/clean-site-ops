const SITE_CONTEXT_KEY = "cleaning-platform.cleaner-site-context";

/** Keep the selected cleaner site while opening an existing operational page. */
export function rememberCleanerSite(siteId: string): void {
  const trimmed = siteId.trim();
  if (trimmed === "") return;
  sessionStorage.setItem(SITE_CONTEXT_KEY, trimmed);
}

export function readCleanerSite(): string | null {
  const value = sessionStorage.getItem(SITE_CONTEXT_KEY);
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function forgetCleanerSite(): void {
  sessionStorage.removeItem(SITE_CONTEXT_KEY);
}
