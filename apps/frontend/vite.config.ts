import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type ProxyOptions } from "vite";

const packageRoot = path.dirname(fileURLToPath(import.meta.url));

const apiPrefixes = [
  "/sign-in",
  "/session",
  "/log-out",
  "/operations",
  "/password-reset",
  "/verify-email",
  "/password-change",
  "/profile",
  "/subscription",
  "/stripe",
  "/invitation",
  "/sites",
  "/public",
  "/media",
  "/attachments",
  "/reports",
  "/equipment",
  "/supplies",
  "/inspections",
  "/conversations",
  "/notifications",
  "/notification-preferences",
  "/faults",
  "/attendance",
  "/employees",
  "/business",
  "/dashboard",
  "/audit",
  "/plans",
  "/health",
];

function localHttps(): { key: Buffer; cert: Buffer } | null {
  const certPath = process.env["VITE_HTTPS_CERT"]?.trim() ?? "";
  const keyPath = process.env["VITE_HTTPS_KEY"]?.trim() ?? "";
  if (certPath === "" || keyPath === "") return null;
  return {
    cert: fs.readFileSync(certPath),
    key: fs.readFileSync(keyPath),
  };
}

function apiProxy(): Record<string, ProxyOptions> {
  const target = process.env["VITE_API_PROXY_TARGET"]?.trim() || "http://127.0.0.1:3001";
  const proxy: Record<string, ProxyOptions> = {};
  for (const prefix of apiPrefixes) {
    proxy[prefix] = {
      target,
      changeOrigin: true,
      ws: prefix === "/conversations",
      bypass(request) {
        const accept = request.headers.accept ?? "";
        if (request.method === "GET" && accept.includes("text/html")) {
          return request.url;
        }
        return undefined;
      },
    };
  }
  const blobTarget = process.env["VITE_BLOB_PROXY_TARGET"]?.trim() || "http://127.0.0.1:10000";
  proxy["/devstoreaccount1"] = {
    target: blobTarget,
    changeOrigin: true,
  };
  return proxy;
}

const https = localHttps();

export default defineConfig({
  root: packageRoot,
  // Stay inside this package. Do not point envDir at the repository root.
  envDir: packageRoot,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(packageRoot, "src"),
    },
  },
  server: {
    host: process.env["VITE_HOST"]?.trim() || "127.0.0.1",
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy: apiProxy(),
    watch: {
      usePolling: process.env["CHOKIDAR_USEPOLLING"] === "1",
      interval: 1000,
    },
    ...(https === null ? {} : { https }),
  },
});
