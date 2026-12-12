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
  ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD", "ACCESS_TOKEN_SIGNING_KEY"].map(
    (key) => [key, process.env[key]],
  ),
);
useRole("app_api", fileValues.POSTGRES_API_PASSWORD || "");
process.env.ACCESS_TOKEN_SIGNING_KEY = "sec002-test-signing-key";

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { issueAccessToken } = await import("../dist/access-token.js");
const { buildApp } = await import("../dist/app.js");
const { hashPassword } = await import("../dist/password.js");
const { signIn } = await import("../dist/sign-in.js");

const password = "correct-horse";
const signingKey = "sec002-test-signing-key";
const createdUsers = [];
const createdBusinesses = [];

after(async () => {
  useRole("app_api", fileValues.POSTGRES_API_PASSWORD || "");
  await cleanup();
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("verified business context", { timeout: 30000 }, () => {
  it("returns the business id visible inside the transaction after the checks allow it", async () => {
    const user = await createUser();
    const businessId = await createBusiness("active");
    const membershipId = await addRole(user.id, businessId, "BUSINESS_OWNER");
    const opened = await signIn({ email: user.email, password, membershipId });
    assert.equal(opened.outcome, "signed-in");
    const token = issueAccessToken(opened.sessionId, signingKey).token;
    const app = buildApp(async () => {});

    const operational = await open(app, token, membershipId, null);
    assert.equal(operational.statusCode, 200);
    assert.deepEqual(operational.json(), {
      outcome: "allowed",
      businessId,
      role: "BUSINESS_OWNER",
    });

    const staff = await open(app, token, membershipId, "invite-owner");
    assert.equal(staff.statusCode, 200);
    assert.equal(staff.json().businessId, businessId);
    assert.equal(staff.json().action, "invite-owner");
  });

  it("does not open business work when the subscription check rejects the request", async () => {
    const user = await createUser();
    const businessId = await createBusiness("past_due");
    const membershipId = await addRole(user.id, businessId, "BUSINESS_OWNER");
    const opened = await signIn({ email: user.email, password, membershipId });
    assert.equal(opened.outcome, "signed-in");
    const token = issueAccessToken(opened.sessionId, signingKey).token;
    const app = buildApp(async () => {});

    const rejected = await open(app, token, membershipId, null);
    assert.equal(rejected.statusCode, 403);
    assert.deepEqual(rejected.json(), { error: "subscription" });
  });

  it("lets the reporting login select the business inside the same helper", async () => {
    const businessId = await createBusiness("active");
    useRole("app_reporting", fileValues.POSTGRES_REPORTING_PASSWORD || "");
    try {
      const seen = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
        return tx.business.findUnique({
          where: { id: businessId },
          select: { id: true },
        });
      });
      assert.equal(seen?.id, businessId);
    } finally {
      useRole("app_api", fileValues.POSTGRES_API_PASSWORD || "");
    }
  });
});

async function open(app, token, membershipId, action) {
  return app.inject({
    method: "POST",
    url: "/operations/access",
    headers: { authorization: `Bearer ${token}` },
    payload: action === null ? { membershipId } : { membershipId, action },
  });
}

async function createUser() {
  const id = randomUUID();
  const email = `sec002-${id}@example.test`;
  await getPrismaClient("app_api").user.create({
    data: {
      id,
      name: "Context test",
      email,
      passwordHash: hashPassword(password),
      accountStatus: "ACTIVE",
    },
  });
  createdUsers.push(id);
  return { id, email };
}

async function createBusiness(subscriptionStatus) {
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName: "Context office",
        businessEmail: `sec002-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
    await tx.subscription.create({
      data: { businessId: id, plan: "BASIC", status: subscriptionStatus },
    });
  });
  createdBusinesses.push(id);
  return id;
}

async function addRole(userId, businessId, role) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({
      data: { userId, businessId, role },
      select: { id: true },
    });
    return created.id;
  });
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
  const remaining = await prisma.user.count({
    where: { email: { startsWith: "sec002-" } },
  });
  if (remaining !== 0) {
    throw new Error(`Expected no sec002 users, found ${remaining}.`);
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
