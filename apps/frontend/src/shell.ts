/** Public shell identity. This module reads no environment variables. */
export const shell = {
  status: "up",
  serviceName: "frontend",
  featureScreens: false,
} as const;
