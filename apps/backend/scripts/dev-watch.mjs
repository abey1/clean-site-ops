import { spawn } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";

const sourceRoot = path.resolve("src");
const pollMs = 1000;
let child = null;
let stamp = "";
let stopping = false;
let restarting = false;

async function fingerprint(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const parts = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      parts.push(await fingerprint(fullPath));
      continue;
    }
    const info = await stat(fullPath);
    parts.push(`${fullPath}:${info.mtimeMs}:${info.size}`);
  }
  return parts.join("|");
}

function startChild() {
  child = spawn("pnpm", ["exec", "tsx", "src/index.ts"], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  child.once("exit", (code) => {
    if (stopping || restarting) {
      return;
    }
    process.exit(code ?? 1);
  });
}

function stopChild() {
  if (!child || child.exitCode !== null) {
    return Promise.resolve();
  }
  restarting = true;
  child.kill("SIGTERM");
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
    }, 10000);
    child.once("exit", () => {
      clearTimeout(timer);
      restarting = false;
      resolve();
    });
  });
}

async function poll() {
  if (stopping) {
    return;
  }
  try {
    const next = await fingerprint(sourceRoot);
    if (next !== stamp) {
      stamp = next;
      await stopChild();
      if (!stopping) {
        startChild();
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Source poll failed.";
    console.error(message);
  }
  setTimeout(() => {
    void poll();
  }, pollMs);
}

process.once("SIGTERM", () => {
  stopping = true;
  void stopChild().then(() => process.exit(0));
});
process.once("SIGINT", () => {
  stopping = true;
  void stopChild().then(() => process.exit(0));
});

void poll();
