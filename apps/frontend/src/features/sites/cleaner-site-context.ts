const SITE_CONTEXT_KEY = "cleaning-platform.cleaner-site-context";
const COLLEAGUE_CONTEXT_KEY = "cleaning-platform.cleaner-colleague-context";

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

/** Keep the assigned supervisor while opening the existing Messages page. */
export function rememberCleanerColleague(userId: string): void {
  const trimmed = userId.trim();
  if (trimmed === "") return;
  sessionStorage.setItem(COLLEAGUE_CONTEXT_KEY, trimmed);
}

export function readCleanerColleague(): string | null {
  const value = sessionStorage.getItem(COLLEAGUE_CONTEXT_KEY);
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function forgetCleanerColleague(): void {
  sessionStorage.removeItem(COLLEAGUE_CONTEXT_KEY);
}
