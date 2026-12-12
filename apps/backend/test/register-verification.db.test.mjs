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
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "86400";
delete process.env.DATABASE_URL;

const { closePrismaClients, getPrismaClient } = await import("@cleaning-platform/database");
const { hashAccountToken } = await import("../dist/account-token.js");
const { buildApp } = await import("../dist/app.js");
const { registerOwner } = await import("../dist/register-owner.js");
const {
  resetVerificationDelivery,
  setVerificationDelivery,
} = await import("../dist/verification-mail.js");

const prisma = getPrismaClient("app_api");
const sent = [];

after(async () => {
  resetVerificationDelivery();
  adminCleanup();
  const remaining = await prisma.user.count({
    where: { email: { startsWith: "bus001-", mode: "insensitive" } },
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

describe("owner verification after registration", { timeout: 60000 }, () => {
  it("sends one verification link after the business commit", async () => {
    const email = uniqueEmail("owner");
    const messages = captureMail();
    const started = Date.now();
    const created = await registerOwner(sample(email, "BUSINESS"));
    assert.deepEqual(created, { outcome: "registered" });
    assert.equal(messages.length, 1);
    assert.equal(messages[0].to, email);

    const link = new URL(messages[0].link);
    const token = link.searchParams.get("token");
    assert.equal(link.origin, "http://127.0.0.1:5173");
    assert.equal(link.pathname, "/verify-email");
    assert.equal(typeof token, "string");
    assert.ok(token);

    const user = await prisma.user.findFirstOrThrow({
      where: { email: { equals: email, mode: "insensitive" } },
    });
    assert.equal(user.emailVerifiedAt, null);
    const tokens = await prisma.accountToken.findMany({ where: { userId: user.id } });
    assert.equal(tokens.length, 1);
    assert.equal(tokens[0].purpose, "EMAIL_VERIFICATION");
    assert.equal(tokens[0].tokenHash, hashAccountToken(token));
    assert.equal(tokens[0].tokenHash.includes(token), false);
    assert.equal(tokens[0].usedAt, null);
    assert.equal(tokens[0].revokedAt, null);
    assert.equal(Math.abs(tokens[0].expiresAt.getTime() - (started + 86400 * 1000)) < 5000, true);
    assert.equal(JSON.stringify(tokens).includes(token), false);

    const app = buildApp(async () => {});
    const response = await app.inject({
      method: "POST",
      url: "/register",
      payload: sample(uniqueEmail("http"), "BASIC"),
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { outcome: "registered" });
    assert.equal(response.body.includes(token), false);
    assert.equal(response.body.includes(messages[1].link), false);
    await app.close();
  });

  it("keeps the same business when registration is retried", async () => {
    const email = uniqueEmail("retry");
    const messages = captureMail();
    const first = await registerOwner(sample(email, "BASIC"));
    assert.deepEqual(first, { outcome: "registered" });
    const again = await registerOwner(sample(email.toUpperCase(), "PROFESSIONAL"));
    assert.deepEqual(again, { error: "email" });
    assert.equal(messages.length, 1);
    assert.equal(await userCount(email), 1);
    assert.equal(businessCount(email), 1);
    const stored = subscriptionFor(email);
    assert.equal(stored, "BASIC|incomplete|");
    const user = await prisma.user.findFirstOrThrow({
      where: { email: { equals: email, mode: "insensitive" } },
    });
    assert.equal(await prisma.accountToken.count({ where: { userId: user.id } }), 1);
  });

  it("sends nothing when the form is rejected or the message cannot be delivered", async () => {
    const messages = captureMail();
    const rejected = await registerOwner(sample(uniqueEmail("plan"), "ENTERPRISE"));
    assert.deepEqual(rejected, { error: "plan" });
    const blank = await registerOwner({ ...sample(uniqueEmail("blank"), "BASIC"), password: "" });
    assert.deepEqual(blank, { error: "registration" });
    assert.equal(messages.length, 0);
    assert.equal(
      await prisma.user.count({
        where: { email: { startsWith: "bus001-plan-", mode: "insensitive" } },
      }),
      0,
    );

    setVerificationDelivery(() => {
      throw new Error("mail failed");
    });
    const email = uniqueEmail("unsent");
    const created = await registerOwner(sample(email, "PROFESSIONAL"));
    assert.deepEqual(created, { outcome: "registered", verification: "unsent" });
    assert.equal(await userCount(email), 1);
    assert.equal(businessCount(email), 1);
    const user = await prisma.user.findFirstOrThrow({
      where: { email: { equals: email, mode: "insensitive" } },
    });
    assert.equal(user.emailVerifiedAt, null);
    assert.equal(await prisma.accountToken.count({ where: { userId: user.id } }), 1);

    const app = buildApp(async () => {});
    const response = await app.inject({
      method: "POST",
      url: "/register",
      payload: sample(uniqueEmail("http-unsent"), "BASIC"),
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { outcome: "registered" });
    assert.equal(response.body.includes("unsent"), false);
    await app.close();
  });
});

function captureMail() {
  sent.length = 0;
  setVerificationDelivery((message) => {
    sent.push(message);
  });
  return sent;
}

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
  return `bus001-${label}-${randomUUID()}@example.test`;
}

async function userCount(email) {
  return prisma.user.count({
    where: { email: { equals: email, mode: "insensitive" } },
  });
}

function businessCount(email) {
  return Number(adminValue(
    `SELECT count(*) FROM "Business" b JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" WHERE lower(u.email) = lower('${email}')`,
  ));
}

function subscriptionFor(email) {
  return adminValue(
    `SELECT s.plan || '|' || s.status || '|' || coalesce(s."stripeCustomerId", '') FROM "Subscription" s JOIN "UserRole" r ON r."businessId" = s."businessId" JOIN "User" u ON u.id = r."userId" WHERE lower(u.email) = lower('${email}')`,
  );
}

function adminValue(sql) {
  return execFileSync(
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
      sql,
    ],
    { encoding: "utf8" },
  ).trim();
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'bus001-%@example.test';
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
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'bus001-%@example.test') THEN
    RAISE EXCEPTION 'bus001 users remain';
  END IF;
END $$;`,
    ],
    { stdio: "pipe" },
  );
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
