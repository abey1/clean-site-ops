import Fastify, { type FastifyInstance } from "fastify";

type HealthResponse = {
  status: "ok";
  service: "worker";
};

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: true });

  app.get("/health", async (): Promise<HealthResponse> => {
    return { status: "ok", service: "worker" };
  });

  return app;
}
