import Fastify, { type FastifyInstance } from "fastify";

export type HealthReport = {
  status: "ok" | "unavailable";
  service: "backend";
  database: "ok" | "unavailable";
};

export function buildApp(probeDatabase: () => Promise<void>): FastifyInstance {
  const app = Fastify({ logger: true });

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
