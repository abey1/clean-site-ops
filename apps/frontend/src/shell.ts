const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim() ?? "";

function apiPort(): string {
  if (configuredApiBaseUrl === "") return "3001";
  try {
    const port = new URL(configuredApiBaseUrl).port;
    return port === "" ? "3001" : port;
  } catch {
    return "3001";
  }
}

/** Use the page host so a phone on the LAN does not call 127.0.0.1. */
function browserApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    if (window.location.protocol === "https:") {
      return window.location.origin;
    }
    const host = window.location.hostname;
    if (host !== "" && host !== "localhost" && host !== "127.0.0.1") {
      return `http://${host}:${apiPort()}`;
    }
  }
  return configuredApiBaseUrl === "" ? "http://127.0.0.1:3001" : configuredApiBaseUrl;
}

/** Keep photograph uploads on the page origin so HTTPS pages are not blocked as mixed content. */
export function browserStorageUrl(url: string): string {
  if (typeof window === "undefined") return url;
  try {
    const parsed = new URL(url);
    if (parsed.pathname.startsWith("/devstoreaccount1/")) {
      return `${window.location.origin}${parsed.pathname}${parsed.search}`;
    }
  } catch {
    return url;
  }
  return url;
}

/** Public shell identity. Only the browser-facing API address is read. */
export const shell = {
  status: "up",
  serviceName: "frontend",
  featureScreens: false,
  get apiBaseUrl() {
    return browserApiBaseUrl();
  },
};
