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
  [
    "DATABASE_URL",
    "DB_HOST",
    "DB_PORT",
    "DB_NAME",
    "DB_USER",
    "DB_PASSWORD",
    "EMAIL_VERIFICATION_LIFETIME_SECONDS",
  ].map((key) => [key, process.env[key]]),
);
useRole("app_api", fileValues.POSTGRES_API_PASSWORD || "");
process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS =
  fileValues.EMAIL_VERIFICATION_LIFETIME_SECONDS || "86400";

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const { verifyPassword } = await import("../dist/password.js");

const prisma = getPrismaClient("app_api");

after(async () => {
  adminCleanup();
  const remaining = await prisma.user.count({
    where: { email: { startsWith: "auth001-", mode: "insensitive" } },
  });
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  assert.equal(remaining, 0);
});

describe("owner registration", { timeout: 60000 }, () => {
  it("creates the owner, business, and incomplete subscription together", async () => {
    const email = uniqueEmail("owner");
    const password = "correct-horse";
    const created = await registerOwner({
      plan: "PROFESSIONAL",
      name: "  Ada Owner  ",
      email,
      password,
      legalName: "  Ada Cleaning Pty Ltd  ",
      businessEmail: " office@ada.example.test ",
      timezone: "Australia/Adelaide",
    });
    assert.deepEqual(created, { outcome: "registered" });

    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
    });
    assert.ok(user);
    assert.equal(user.name, "Ada Owner");
    assert.equal(user.accountStatus, "ACTIVE");
    assert.equal(user.emailVerifiedAt, null);
    assert.equal(verifyPassword(password, user.passwordHash), true);
    assert.equal(await prisma.authSession.count({ where: { userId: user.id } }), 0);

    const businessId = membershipBusinessId(user.id);
    const stored = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
      const business = await tx.business.findUniqueOrThrow({ where: { id: businessId } });
      const role = await tx.userRole.findFirstOrThrow({
        where: { userId: user.id, businessId },
      });
      const profile = await tx.businessOwnerProfile.findUniqueOrThrow({
        where: { businessId_userId: { businessId, userId: user.id } },
      });
      const subscription = await tx.subscription.findUniqueOrThrow({ where: { businessId } });
      return { business, role, profile, subscription };
    });
    assert.equal(stored.business.legalName, "Ada Cleaning Pty Ltd");
    assert.equal(stored.business.businessEmail, "office@ada.example.test");
    assert.equal(stored.business.timezone, "Australia/Adelaide");
    assert.equal(stored.business.status, "ACTIVE");
    assert.equal(stored.role.role, "BUSINESS_OWNER");
    assert.equal(stored.profile.isPrimaryOwner, true);
    assert.equal(stored.subscription.plan, "PROFESSIONAL");
    assert.equal(stored.subscription.status, "incomplete");
    assert.equal(stored.subscription.stripeCustomerId, null);
    assert.equal(stored.subscription.stripeSubscriptionId, null);

    const signedIn = await signIn({ email: email.toUpperCase(), password });
    assert.equal(signedIn.outcome, "signed-in");
    assert.equal(signedIn.access, "owner-limited");
    assert.equal(signedIn.role, "Owner");
  });

  it("rejects a duplicate email and an unknown plan without creating a business", async () => {
    const email = uniqueEmail("duplicate");
    const first = await registerOwner(sample(email, "BASIC"));
    assert.deepEqual(first, { outcome: "registered" });
    const again = await registerOwner(sample(email.toUpperCase(), "BUSINESS"));
    assert.deepEqual(again, { error: "email" });
    assert.equal(await userCount(email), 1);
    assert.equal(businessCount(email), 1);

    const rejected = await registerOwner(sample(uniqueEmail("plan"), "ENTERPRISE"));
    assert.deepEqual(rejected, { error: "plan" });
    const blank = await registerOwner({ ...sample(uniqueEmail("blank"), "BASIC"), password: "" });
    assert.deepEqual(blank, { error: "registration" });
    assert.equal(
      await prisma.user.count({
        where: { email: { startsWith: "auth001-plan-", mode: "insensitive" } },
      }),
      0,
    );
    assert.equal(
      await prisma.user.count({
        where: { email: { startsWith: "auth001-blank-", mode: "insensitive" } },
      }),
      0,
    );
  });

  it("rolls back the owner when a later insert fails", async () => {
    const email = uniqueEmail("rollback");
    const businessId = randomUUID();
    await assert.rejects(
      () =>
        withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
          await tx.user.create({
            data: {
              name: "Rollback owner",
              email,
              passwordHash: "stored",
              accountStatus: "ACTIVE",
            },
          });
          await tx.business.create({
            data: {
              id: businessId,
              legalName: "Rollback Cleaning",
              businessEmail: email,
              timezone: "Australia/Adelaide",
              status: "ACTIVE",
            },
          });
          throw new Error("later registration insert failed");
        }),
      /later registration insert failed/,
    );
    assert.equal(await userCount(email), 0);
  });
});

function sample(email, plan) {
  return {
    plan,
    name: "Ada Owner",
    email,
    password: "correct-horse",
    legalName: "Ada Cleaning Pty Ltd",
    businessEmail: `office-${email}`,
    timezone: "Australia/Adelaide",
  };
}

function uniqueEmail(label) {
  return `auth001-${label}-${randomUUID()}@example.test`;
}

async function userCount(email) {
  return prisma.user.count({
    where: { email: { equals: email, mode: "insensitive" } },
  });
}

function membershipBusinessId(userId) {
  const output = execFileSync(
    "docker",
    [
      "exec",
      "cleaning-platform-postgres",
      "psql",
      "-U",
      "cleaning_platform_admin",
      "-d",
      "cleaning_platform",
      "-tA",
      "-c",
      `SELECT "businessId" FROM "UserRole" WHERE "userId" = '${userId}'`,
    ],
    { encoding: "utf8" },
  ).trim();
  assert.match(output, /^[0-9a-f-]{36}$/);
  return output;
}

function businessCount(email) {
  const output = execFileSync(
    "docker",
    [
      "exec",
      "cleaning-platform-postgres",
      "psql",
      "-U",
      "cleaning_platform_admin",
      "-d",
      "cleaning_platform",
      "-tA",
      "-c",
      `SELECT count(*) FROM "Business" b JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" WHERE lower(u.email) = lower('${email}')`,
    ],
    { encoding: "utf8" },
  ).trim();
  return Number(output);
}

function adminCleanup() {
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
      `DO $$
DECLARE
  ids uuid[];
  businesses uuid[];
BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'auth001-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg("businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  DELETE FROM "AuthSession" WHERE "userId" = ANY(ids);
  DELETE FROM "AccountToken" WHERE "userId" = ANY(ids);
  DELETE FROM "BusinessOwnerProfile" WHERE "userId" = ANY(ids);
  DELETE FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "Subscription" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Business" WHERE id = ANY(businesses);
  END IF;
  DELETE FROM "User" WHERE id = ANY(ids);
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'auth001-%@example.test') THEN
    RAISE EXCEPTION 'auth001 users remain';
  END IF;
END $$;`,
    ],
    { stdio: "pipe" },
  );
}

function useRole(role, passwordValue) {
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = passwordValue;
  delete process.env.DATABASE_URL;
}

function readEnvFile(filePath) {
  const values = {};
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    values[trimmed.slice(0, separator)] = trimmed.slice(separator + 1);
  }
  return values;
}
