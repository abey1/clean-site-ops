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
useRole("app_api");
process.env.ACCESS_TOKEN_SIGNING_KEY = "sec005-test-signing-key";

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { issueAccessToken } = await import("../dist/access-token.js");
const { appendAuditEvent, recordAuditedChange } = await import("../dist/audit-event.js");
const { hashPassword } = await import("../dist/password.js");
const { signIn } = await import("../dist/sign-in.js");

const password = "correct-horse";
const signingKey = "sec005-test-signing-key";
const createdUsers = [];
const createdBusinesses = [];

after(async () => {
  useRole("app_api");
  removeFixtures();
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("audit events", { timeout: 30000 }, () => {
  it("writes the audit row in the same transaction as the change", async () => {
    const user = await createUser();
    const businessId = await createBusiness("active");
    const membershipId = await addRole(user.id, businessId, "BUSINESS_OWNER");
    const opened = await signIn({ email: user.email, password, membershipId });
    assert.equal(opened.outcome, "signed-in");
    const token = issueAccessToken(opened.sessionId, signingKey).token;

    const recorded = await recordAuditedChange({
      accessToken: token,
      membershipId,
      signingKey,
      change: async (tx, scope) => {
        await tx.business.update({
          where: { id: scope.businessId },
          data: { tradingName: "Audited office" },
        });
        return {
          value: "saved",
          audit: {
            entityType: "Business",
            entityId: scope.businessId,
            action: "sec005-record",
            beforeData: { tradingName: null },
            afterData: { tradingName: "Audited office" },
            reason: "  Owner request  ",
          },
        };
      },
    });
    assert.equal(recorded.outcome, "recorded");
    assert.equal(recorded.value, "saved");
    const stored = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      return tx.auditEvent.findUnique({
        where: { id: recorded.auditId },
        select: {
          businessId: true,
          actorUserId: true,
          entityType: true,
          entityId: true,
          action: true,
          beforeData: true,
          afterData: true,
          reason: true,
        },
      });
    });
    assert.equal(stored?.businessId, businessId);
    assert.equal(stored?.actorUserId, user.id);
    assert.equal(stored?.entityType, "Business");
    assert.equal(stored?.entityId, businessId);
    assert.equal(stored?.action, "sec005-record");
    assert.deepEqual(stored?.beforeData, { tradingName: null });
    assert.deepEqual(stored?.afterData, { tradingName: "Audited office" });
    assert.equal(stored?.reason, "Owner request");
    assert.equal(await tradingName(businessId), "Audited office");

    await assert.rejects(() =>
      recordAuditedChange({
        accessToken: token,
        membershipId,
        signingKey,
        change: async (tx, scope) => {
          await tx.business.update({
            where: { id: scope.businessId },
            data: { tradingName: "Rolled back" },
          });
          throw new Error("change failed");
        },
      }),
    );
    assert.equal(await tradingName(businessId), "Audited office");
    assert.equal(await auditCount(businessId, "sec005-rollback"), 0);

    await assert.rejects(() =>
      withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
        await tx.business.update({
          where: { id: businessId },
          data: { tradingName: "Wrong audit" },
        });
        await appendAuditEvent(tx, {
          businessId: randomUUID(),
          actorUserId: user.id,
          entityType: "Business",
          entityId: businessId,
          action: "sec005-mismatch",
        });
      }),
    );
    assert.equal(await tradingName(businessId), "Audited office");
    assert.equal(await auditCount(businessId, "sec005-mismatch"), 0);

    await assert.rejects(() =>
      recordAuditedChange({
        accessToken: token,
        membershipId,
        signingKey,
        change: async (tx, scope) => {
          await tx.business.update({
            where: { id: scope.businessId },
            data: { tradingName: "Invalid audit" },
          });
          return {
            value: "saved",
            audit: {
              entityType: "Business",
              entityId: scope.businessId,
              action: "x".repeat(81),
            },
          };
        },
      }),
    );
    assert.equal(await tradingName(businessId), "Audited office");
  });

  it("does not write an audit row when the membership check rejects the request", async () => {
    const user = await createUser();
    const businessId = await createBusiness("past_due");
    const membershipId = await addRole(user.id, businessId, "BUSINESS_OWNER");
    const opened = await signIn({ email: user.email, password, membershipId });
    assert.equal(opened.outcome, "signed-in");
    const token = issueAccessToken(opened.sessionId, signingKey).token;
    let called = false;
    const rejected = await recordAuditedChange({
      accessToken: token,
      membershipId,
      signingKey,
      change: async () => {
        called = true;
        return {
          value: "saved",
          audit: {
            entityType: "Business",
            entityId: businessId,
            action: "sec005-rejected",
          },
        };
      },
    });
    assert.deepEqual(rejected, { error: "subscription" });
    assert.equal(called, false);
    assert.equal(await auditCount(businessId, "sec005-rejected"), 0);

    const missing = await recordAuditedChange({
      accessToken: null,
      membershipId,
      signingKey,
      change: async () => {
        called = true;
        return {
          value: "saved",
          audit: {
            entityType: "Business",
            entityId: businessId,
            action: "sec005-rejected",
          },
        };
      },
    });
    assert.deepEqual(missing, { error: "session" });
    assert.equal(called, false);
  });

  it("rejects updates, deletes, and truncates of an audit row", async () => {
    const user = await createUser();
    const north = await createBusiness("active");
    const south = await createBusiness("active");
    const membershipId = await addRole(user.id, north, "BUSINESS_OWNER");
    const opened = await signIn({ email: user.email, password, membershipId });
    assert.equal(opened.outcome, "signed-in");
    const token = issueAccessToken(opened.sessionId, signingKey).token;
    const recorded = await recordAuditedChange({
      accessToken: token,
      membershipId,
      signingKey,
      change: async (_tx, scope) => {
        return {
          value: "saved",
          audit: {
            entityType: "Business",
            entityId: scope.businessId,
            action: "sec005-locked",
          },
        };
      },
    });
    assert.equal(recorded.outcome, "recorded");

    const hidden = await withBusinessContext(verifiedBusinessId(south), async (tx) => {
      return tx.auditEvent.findUnique({
        where: { id: recorded.auditId },
        select: { id: true },
      });
    });
    assert.equal(hidden, null);

    for (const role of ["app_api", "app_worker", "app_reporting"]) {
      useRole(role);
      await assert.rejects(() =>
        withBusinessContext(verifiedBusinessId(north), async (tx) => {
          await tx.auditEvent.update({
            where: { id: recorded.auditId },
            data: { action: "changed" },
          });
        }),
      );
      await assert.rejects(() =>
        withBusinessContext(verifiedBusinessId(north), async (tx) => {
          await tx.auditEvent.delete({ where: { id: recorded.auditId } });
        }),
      );
      await assert.rejects(
        () =>
          getPrismaClient(role).$transaction(async (tx) => {
            await tx.$executeRawUnsafe('TRUNCATE TABLE "AuditEvent"');
            throw new Error("truncate was allowed");
          }),
        (error) => {
          const text = error instanceof Error ? error.message : "";
          assert.equal(text.includes("truncate was allowed"), false);
          return true;
        },
      );
    }

    useRole("app_reporting");
    const visible = await withBusinessContext(verifiedBusinessId(north), async (tx) => {
      return tx.auditEvent.findUnique({
        where: { id: recorded.auditId },
        select: { action: true },
      });
    });
    assert.equal(visible?.action, "sec005-locked");
    useRole("app_api");
  });
});

async function tradingName(businessId) {
  const business = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    return tx.business.findUnique({
      where: { id: businessId },
      select: { tradingName: true },
    });
  });
  return business?.tradingName ?? null;
}

async function auditCount(businessId, action) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    return tx.auditEvent.count({ where: { businessId, action } });
  });
}

async function createUser() {
  const id = randomUUID();
  await getPrismaClient("app_api").user.create({
    data: {
      id,
      name: "Audit test",
      email: `sec005-${id}@example.test`,
      passwordHash: hashPassword(password),
      accountStatus: "ACTIVE",
    },
  });
  createdUsers.push(id);
  return { id, email: `sec005-${id}@example.test` };
}

async function createBusiness(subscriptionStatus) {
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName: "Audit office",
        businessEmail: `sec005-${id}@example.test`,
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

function removeFixtures() {
  const statements = [
    `DELETE FROM "AuditEvent" WHERE action LIKE 'sec005-%' OR "businessId" IN (SELECT id FROM "Business" WHERE "businessEmail" LIKE 'sec005-%');`,
    `DELETE FROM "AuthSession" WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE 'sec005-%');`,
    `DELETE FROM "UserRole" WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE 'sec005-%') OR "businessId" IN (SELECT id FROM "Business" WHERE "businessEmail" LIKE 'sec005-%');`,
    `DELETE FROM "Subscription" WHERE "businessId" IN (SELECT id FROM "Business" WHERE "businessEmail" LIKE 'sec005-%');`,
    `DELETE FROM "Business" WHERE "businessEmail" LIKE 'sec005-%';`,
    `DELETE FROM "User" WHERE email LIKE 'sec005-%';`,
    `
    DO $$
    BEGIN
      IF (SELECT count(*) FROM "User" WHERE email LIKE 'sec005-%') <> 0
        OR (SELECT count(*) FROM "Business" WHERE "businessEmail" LIKE 'sec005-%') <> 0
        OR (SELECT count(*) FROM "AuditEvent" WHERE action LIKE 'sec005-%') <> 0 THEN
        RAISE EXCEPTION 'sec005 fixtures remain';
      END IF;
    END $$;
  `,
  ];
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      "cleaning-platform-postgres",
      "psql",
      "-U",
      "cleaning_platform_admin",
      "-d",
      "cleaning_platform",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    { input: statements.join("\n"), stdio: ["pipe", "pipe", "pipe"] },
  );
}

function useRole(role) {
  const passwords = {
    app_api: fileValues.POSTGRES_API_PASSWORD || "",
    app_worker: fileValues.POSTGRES_WORKER_PASSWORD || "",
    app_reporting: fileValues.POSTGRES_REPORTING_PASSWORD || "",
  };
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = passwords[role] || "";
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
