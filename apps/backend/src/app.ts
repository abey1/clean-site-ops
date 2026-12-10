import Fastify, { type FastifyInstance } from "fastify";
import { logOut } from "./log-out.js";
import { signIn } from "./sign-in.js";

export type HealthReport = {
  status: "ok" | "unavailable";
  service: "backend";
  database: "ok" | "unavailable";
};

const allowedOrigins = new Set(["http://127.0.0.1:5173", "http://localhost:5173"]);

export function buildApp(probeDatabase: () => Promise<void>): FastifyInstance {
  const app = Fastify({ logger: true });

  app.addHook("onRequest", async (request, reply) => {
    const origin = request.headers.origin;
    if (typeof origin === "string" && allowedOrigins.has(origin)) {
      reply.header("Access-Control-Allow-Origin", origin);
      reply.header("Vary", "Origin");
      reply.header("Access-Control-Allow-Headers", "Content-Type");
      reply.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    }
    if (request.method === "OPTIONS") {
      return reply.code(204).send();
    }
  });

  app.post("/sign-in", async (request, reply) => {
    const body = request.body;
    if (body === null || typeof body !== "object") {
      reply.code(400);
      return { error: "credentials" };
    }
    const record = body as Record<string, unknown>;
    if (typeof record["email"] !== "string" || typeof record["password"] !== "string") {
      reply.code(400);
      return { error: "credentials" };
    }
    const membershipId =
      typeof record["membershipId"] === "string" ? record["membershipId"] : undefined;
    try {
      const result = await signIn({
        email: record["email"],
        password: record["password"],
        ...(membershipId === undefined ? {} : { membershipId }),
      });
      if ("error" in result) {
        reply.code(result.error === "account" ? 403 : result.error === "selection" ? 400 : 401);
      }
      return result;
    } catch {
      app.log.warn("sign-in failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/log-out", async (request, reply) => {
    const body = request.body;
    if (body === null || typeof body !== "object") {
      reply.code(400);
      return { error: "session" };
    }
    const sessionId = (body as Record<string, unknown>)["sessionId"];
    if (typeof sessionId !== "string") {
      reply.code(400);
      return { error: "session" };
    }
    try {
      return await logOut(sessionId);
    } catch {
      app.log.warn("log-out failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.get("/health", async (_request, reply): Promise<HealthReport> => {
    try {
      await probeDatabase();
      return { status: "ok", service: "backend", database: "ok" };
    } catch {
      reply.code(503);
      app.log.warn("database health probe failed");
      return { status: "unavailable", service: "backend", database: "unavailable" };
    }
  });

  return app;
}
