/** Read the site attendance token from a scanned QR payload or a typed code. */
export function siteTokenFromScan(raw: string): string | null {
  const text = raw.trim();
  if (text === "") return null;
  try {
    const url = new URL(text);
    const path = url.pathname.replace(/\/+$/, "");
    if (!path.startsWith("/report/")) return null;
    const token = decodeURIComponent(path.slice("/report/".length)).trim();
    return token === "" ? null : token;
  } catch {
    if (text.includes("://") || text.includes("/")) return null;
    return text;
  }
}
