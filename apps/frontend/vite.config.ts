import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const packageRoot = path.dirname(fileURLToPath(import.meta.url));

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
    watch: {
      usePolling: process.env["CHOKIDAR_USEPOLLING"] === "1",
      interval: 1000,
    },
  },
});
