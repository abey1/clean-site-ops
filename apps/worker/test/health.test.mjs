import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildApp } from "../dist/app.js";

const secret = "postgresql://app_worker:secret-value@postgres:5432/cleaning_platform";

describe("worker health", () => {
  it("reports the process and the database when the probe succeeds", async () => {
    const app = buildApp(async () => {});
    const response = await app.inject({ method: "GET", url: "/health" });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      status: "ok",
      service: "worker",
      database: "ok",
    });
    await app.close();
  });

  it("returns 503 without the probe error when the database cannot be reached", async () => {
    const app = buildApp(async () => {
      throw new Error(secret);
    });
    const response = await app.inject({ method: "GET", url: "/health" });
    assert.equal(response.statusCode, 503);
    assert.equal(response.body.includes("secret-value"), false);
    assert.equal(response.body.includes("postgresql"), false);
    assert.deepEqual(response.json(), {
      status: "unavailable",
      service: "worker",
      database: "unavailable",
    });
    await app.close();
  });
});
