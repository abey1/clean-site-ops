const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim() ?? "";

/** Public shell identity. Only the browser-facing API address is read. */
export const shell = {
  status: "up",
  serviceName: "frontend",
  featureScreens: false,
  apiBaseUrl:
    configuredApiBaseUrl === "" ? "http://127.0.0.1:3001" : configuredApiBaseUrl,
} as const;
