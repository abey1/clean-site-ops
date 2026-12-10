import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(
  resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"),
);
const saved = new Map(
  ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD"].map((key) => [
    key,
    process.env[key],
  ]),
);
useRole("app_api", fileValues.POSTGRES_API_PASSWORD || "");

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { hashPassword } = await import("../dist/password.js");
const { logOut } = await import("../dist/log-out.js");
const { signIn } = await import("../dist/sign-in.js");

const password = "correct-horse";
const createdUsers = [];
const createdBusinesses = [];

after(async () => {
  await cleanup();
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("log out", { timeout: 30000 }, () => {
  it("revokes the presented session and the next login uses a new id", async () => {
    const user = await createUser();
    const businessId = await createBusiness();
    await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      await tx.userRole.create({
        data: { userId: user.id, businessId, role: "CLEANER" },
      });
    });

    const first = await signIn({ email: user.email, password });
    assert.equal(first.outcome, "signed-in");
    const revoked = await logOut(first.sessionId);
    assert.deepEqual(revoked, { outcome: "logged-out" });
    const stored = await getPrismaClient("app_api").authSession.findUnique({
      where: { id: first.sessionId },
    });
    assert.ok(stored?.revokedAt instanceof Date);

    const again = await logOut(first.sessionId);
    assert.deepEqual(again, { outcome: "logged-out" });
    const still = await getPrismaClient("app_api").authSession.findUnique({
      where: { id: first.sessionId },
    });
    assert.equal(still?.revokedAt?.toISOString(), stored.revokedAt.toISOString());

    const second = await signIn({ email: user.email, password });
    assert.equal(second.outcome, "signed-in");
    assert.notEqual(second.sessionId, first.sessionId);
    assert.equal(
      await getPrismaClient("app_api").authSession.count({ where: { id: first.sessionId } }),
      0,
    );

    await logOut(first.sessionId);
    const current = await getPrismaClient("app_api").authSession.findUnique({
      where: { id: second.sessionId },
    });
    assert.equal(current?.revokedAt, null);

    await logOut(randomUUID());
    const untouched = await getPrismaClient("app_api").authSession.findUnique({
      where: { id: second.sessionId },
    });
    assert.equal(untouched?.revokedAt, null);

    const app = buildApp(async () => {});
    const response = await app.inject({
      method: "POST",
      url: "/log-out",
      headers: {
        origin: "http://127.0.0.1:5173",
        "content-type": "application/json",
      },
      payload: { sessionId: second.sessionId },
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { outcome: "logged-out" });
    assert.equal(response.headers["access-control-allow-origin"], "http://127.0.0.1:5173");
    const afterHttp = await getPrismaClient("app_api").authSession.findUnique({
      where: { id: second.sessionId },
    });
    assert.ok(afterHttp?.revokedAt instanceof Date);
    await app.close();
  });
});

async function createUser() {
  const id = randomUUID();
  const email = `auth005-${id}@example.test`;
  await getPrismaClient("app_api").user.create({
    data: {
      id,
      name: "Log out test",
      email,
      passwordHash: hashPassword(password),
      accountStatus: "ACTIVE",
    },
  });
  createdUsers.push(id);
  return { id, email };
}

async function createBusiness() {
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName: "Log out office",
        businessEmail: `auth005-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
    await tx.subscription.create({
      data: { businessId: id, plan: "BASIC", status: "active" },
    });
  });
  createdBusinesses.push(id);
  return id;
}

async function cleanup() {
  const prisma = getPrismaClient("app_api");
  for (const userId of createdUsers) {
    await prisma.authSession.deleteMany({ where: { userId } });
  }
  for (const businessId of createdBusinesses) {
    try {
      await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
        await tx.userRole.deleteMany({ where: { businessId } });
        await tx.subscription.deleteMany({ where: { businessId } });
        await tx.business.delete({ where: { id: businessId } });
      });
    } catch {
      execFileSync(
        "docker",
        [
          "exec",
          "cleaning-platform-postgres",
          "psql",
          "-U",
          "cleaning_platform_admin",
          "-d",
          "cleaning_platform",
          "-v",
          "ON_ERROR_STOP=1",
          "-c",
          `DELETE FROM "UserRole" WHERE "businessId" = '${businessId}'; DELETE FROM "Subscription" WHERE "businessId" = '${businessId}'; DELETE FROM "Business" WHERE id = '${businessId}';`,
        ],
        { stdio: "pipe" },
      );
    }
  }
  if (createdUsers.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
  }
}

function useRole(role, passwordValue) {
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = passwordValue;
  delete process.env.DATABASE_URL;
}

function readEnvFile(path) {
  let text = "";
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return {};
  }
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}
