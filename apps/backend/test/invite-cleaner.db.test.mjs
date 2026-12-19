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
const savedKeys = [
  "DATABASE_URL",
  "DB_HOST",
  "DB_PORT",
  "DB_NAME",
  "DB_USER",
  "DB_PASSWORD",
  "EMAIL_VERIFICATION_LIFETIME_SECONDS",
  "INVITATION_LIFETIME_SECONDS",
  "APP_ENV",
  "APP_PUBLIC_ORIGIN",
];
const saved = new Map(savedKeys.map((key) => [key, process.env[key]]));
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "86400";
process.env.INVITATION_LIFETIME_SECONDS = "604800";
process.env.APP_ENV = "development";
delete process.env.DATABASE_URL;
delete process.env.APP_PUBLIC_ORIGIN;

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { hashAccountToken } = await import("../dist/account-token.js");
const { inviteCleaner } = await import("../dist/invite-cleaner.js");
const { resetInvitationDelivery, setInvitationDelivery } = await import("../dist/invitation-mail.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  resetInvitationDelivery();
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'emp003-%@example.test'`),
  );
  const invitations = Number(
    adminValue(
      `SELECT count(*) FROM "Invitation" i JOIN "Business" b ON b.id = i."businessId" WHERE b."businessEmail" ILIKE 'office-emp003-%@example.test'`,
    ),
  );
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
  assert.equal(invitations, 0);
});

describe("cleaner invitation", { concurrency: 1, timeout: 120000 }, () => {
  it("lets an owner, receptionist, or supervisor invite a cleaner", async () => {
    const messages = [];
    setInvitationDelivery((message) => {
      messages.push(message);
    });
    const owner = await openBusiness("owner");
    const supervisor = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const receptionist = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const cleaner = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const other = await openBusiness("other");
    const invited = `emp003-cleaner-${randomUUID()}@example.test`;

    const now = new Date();
    const sent = await inviteCleaner({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      email: `  ${invited.toUpperCase()}  `,
      now,
    });
    assert.deepEqual(sent, { outcome: "invited" });
    assert.equal(messages.length, 1);
    assert.equal(messages[0].to, invited);
    const token = new URL(messages[0].link).searchParams.get("token");
    assert.equal(typeof token, "string");
    assert.equal(messages[0].link.startsWith("http://127.0.0.1:5173/invitation?token="), true);
    const stored = invitationRow(owner.businessId, invited);
    assert.equal(stored.status, "PENDING");
    assert.equal(stored.role, "CLEANER");
    assert.equal(stored.email, invited);
    assert.equal(stored.tokenHash, hashAccountToken(token));
    assert.equal(stored.tokenHash === token, false);
    assert.notEqual(stored.emailSentAt, "");
    assert.ok(Math.abs(Number(stored.expiresEpoch) - Math.floor(now.getTime() / 1000) - 604800) < 2);
    assert.equal(userCount(invited), 0);
    assert.equal(invitationCount(owner.businessId, invited), 1);
    const audit = auditText(stored.id);
    const payload = outboxPayload(stored.id);
    assert.equal(audit.includes(token), false);
    assert.equal(audit.includes(stored.tokenHash), false);
    assert.equal(payload.includes(token), false);
    assert.equal(payload.includes(stored.tokenHash), false);
    const divider = payload.lastIndexOf("|");
    assert.equal(payload.slice(divider + 1), "PENDING");
    assert.deepEqual(JSON.parse(payload.slice(0, divider)), { invitedRole: "CLEANER" });
    assert.match(audit, /CLEANER/);

    const again = await inviteCleaner({
      sessionId: supervisor.sessionId,
      membershipId: supervisor.membershipId,
      email: invited,
    });
    assert.deepEqual(again, { error: "invitation" });
    assert.equal(messages.length, 1);
    assert.equal(invitationCount(owner.businessId, invited), 1);

    const fromReception = await inviteCleaner({
      sessionId: receptionist.sessionId,
      membershipId: receptionist.membershipId,
      email: `emp003-second-${randomUUID()}@example.test`,
    });
    assert.deepEqual(fromReception, { outcome: "invited" });
    const fromSupervisor = await inviteCleaner({
      sessionId: supervisor.sessionId,
      membershipId: supervisor.membershipId,
      email: `emp003-third-${randomUUID()}@example.test`,
    });
    assert.deepEqual(fromSupervisor, { outcome: "invited" });

    const refused = await inviteCleaner({
      sessionId: cleaner.sessionId,
      membershipId: cleaner.membershipId,
      email: `emp003-fourth-${randomUUID()}@example.test`,
    });
    assert.deepEqual(refused, { error: "forbidden" });
    const crossed = await inviteCleaner({
      sessionId: owner.sessionId,
      membershipId: other.membershipId,
      email: invited,
    });
    assert.deepEqual(crossed, { error: "session" });
    const elsewhere = await inviteCleaner({
      sessionId: other.sessionId,
      membershipId: other.membershipId,
      email: invited,
    });
    assert.deepEqual(elsewhere, { outcome: "invited" });
    assert.equal(invitationCount(other.businessId, invited), 1);
    assert.equal(userCount(invited), 0);

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/invitation/cleaner",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });
    const posted = await app.inject({
      method: "POST",
      url: "/invitation/cleaner",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email: `emp003-route-${randomUUID()}@example.test`,
        role: "SUPERVISOR",
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.deepEqual(posted.json(), { outcome: "invited" });
    assert.equal(posted.body.includes("token"), false);
    const routeEmail = JSON.parse(posted.body) && messages.at(-1).to;
    assert.equal(invitationRow(owner.businessId, routeEmail).role, "CLEANER");
    await app.close();
  });

  it("keeps a saved invitation when mail fails and allows a new one after the first ends", async () => {
    setInvitationDelivery(() => {
      throw new Error("sk_test_secret");
    });
    const owner = await openBusiness("mail");
    const email = `emp003-unsent-${randomUUID()}@example.test`;
    const unsent = await inviteCleaner({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      email,
    });
    assert.deepEqual(unsent, { outcome: "invited", mail: "unsent" });
    const stored = invitationRow(owner.businessId, email);
    assert.equal(stored.status, "PENDING");
    assert.equal(stored.emailSentAt, "");
    assert.equal(auditText(stored.id).includes("sk_test"), false);
    assert.equal(outboxPayload(stored.id).includes("sk_test"), false);
    assert.equal(userCount(email), 0);

    const closed = await withSubscription(owner, { status: "past_due" }, async () => {
      return inviteCleaner({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email: `emp003-closed-${randomUUID()}@example.test`,
      });
    });
    assert.deepEqual(closed, { error: "subscription" });

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    const inactive = await inviteCleaner({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      email: `emp003-inactive-${randomUUID()}@example.test`,
    });
    assert.deepEqual(inactive, { error: "business" });
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );

    const fresh = await openBusiness("follow");
    setInvitationDelivery(() => {});
    const firstEmail = `emp003-follow-${randomUUID()}@example.test`;
    assert.deepEqual(
      await inviteCleaner({
        sessionId: fresh.sessionId,
        membershipId: fresh.membershipId,
        email: firstEmail,
      }),
      { outcome: "invited" },
    );
    await withBusinessContext(verifiedBusinessId(fresh.businessId), (tx) =>
      tx.invitation.updateMany({
        where: { businessId: fresh.businessId, invitedEmail: firstEmail },
        data: { expiresAt: new Date(Date.now() - 1000) },
      }),
    );
    assert.deepEqual(
      await inviteCleaner({
        sessionId: fresh.sessionId,
        membershipId: fresh.membershipId,
        email: firstEmail,
      }),
      { outcome: "invited" },
    );
    assert.equal(invitationCount(fresh.businessId, firstEmail), 2);

    const revokedEmail = `emp003-revoked-${randomUUID()}@example.test`;
    assert.deepEqual(
      await inviteCleaner({
        sessionId: fresh.sessionId,
        membershipId: fresh.membershipId,
        email: revokedEmail,
      }),
      { outcome: "invited" },
    );
    await withBusinessContext(verifiedBusinessId(fresh.businessId), (tx) =>
      tx.invitation.updateMany({
        where: { businessId: fresh.businessId, invitedEmail: revokedEmail, status: "PENDING" },
        data: { status: "REVOKED", revokedAt: new Date() },
      }),
    );
    assert.deepEqual(
      await inviteCleaner({
        sessionId: fresh.sessionId,
        membershipId: fresh.membershipId,
        email: revokedEmail,
      }),
      { outcome: "invited" },
    );

    const acceptedEmail = `emp003-accepted-${randomUUID()}@example.test`;
    assert.deepEqual(
      await inviteCleaner({
        sessionId: fresh.sessionId,
        membershipId: fresh.membershipId,
        email: acceptedEmail,
      }),
      { outcome: "invited" },
    );
    await withBusinessContext(verifiedBusinessId(fresh.businessId), (tx) =>
      tx.invitation.updateMany({
        where: { businessId: fresh.businessId, invitedEmail: acceptedEmail, status: "PENDING" },
        data: { status: "ACCEPTED", acceptedAt: new Date() },
      }),
    );
    assert.deepEqual(
      await inviteCleaner({
        sessionId: fresh.sessionId,
        membershipId: fresh.membershipId,
        email: acceptedEmail,
      }),
      { outcome: "invited" },
    );
    const blank = await inviteCleaner({
      sessionId: fresh.sessionId,
      membershipId: fresh.membershipId,
      email: "not-an-email",
    });
    assert.deepEqual(blank, { error: "email" });
  });
});

async function openBusiness(label) {
  const email = uniqueEmail(label);
  const created = await registerOwner(sample(email));
  assert.equal(created.outcome, "registered");
  const opened = await signIn({ email, password });
  assert.equal(opened.outcome, "signed-in");
  const stored = subscriptionFor(email);
  await storeSubscription(stored.businessId, stored.id, { status: "active" });
  const signedIn = await signIn({ email, password });
  assert.equal(signedIn.outcome, "signed-in");
  assert.equal(signedIn.access, "operations");
  return {
    email,
    sessionId: signedIn.sessionId,
    membershipId: signedIn.membershipId,
    businessId: stored.businessId,
    subscriptionId: stored.id,
  };
}

async function addStaff(businessId, role, name) {
  const email = uniqueEmail(role.toLowerCase());
  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: hashPassword(password),
      accountStatus: "ACTIVE",
    },
    select: { id: true },
  });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({
      data: { userId: user.id, businessId, role },
      select: { id: true },
    });
    return created.id;
  });
  const opened = await signIn({ email, password, membershipId });
  assert.equal(opened.outcome, "signed-in");
  assert.equal(opened.membershipId, membershipId);
  return { sessionId: opened.sessionId, membershipId, email };
}

async function withSubscription(owner, data, run) {
  await storeSubscription(owner.businessId, owner.subscriptionId, data);
  try {
    return await run();
  } finally {
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "active" });
  }
}

function storeSubscription(businessId, subscriptionId, data) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.subscription.update({ where: { id: subscriptionId }, data }),
  );
}

function sample(email) {
  return {
    plan: "BASIC",
    name: "Ada Owner",
    email,
    password,
    legalName: "Ada Cleaning Pty Ltd",
    businessEmail: `office-${email}`,
    timezone: "Australia/Adelaide",
  };
}

function uniqueEmail(label) {
  return `emp003-${label}-${randomUUID()}@example.test`;
}

function invitationRow(businessId, email) {
  const output = adminValue(
    `SELECT id || '|' || status::text || '|' || "invitedRole"::text || '|' || "invitedEmail" || '|' || "tokenHash" || '|' || coalesce("emailSentAt"::text, '') || '|' || floor(extract(epoch FROM "expiresAt"))::bigint::text FROM "Invitation" WHERE "businessId" = '${businessId}' AND lower("invitedEmail") = lower('${email}') ORDER BY "createdAt" DESC LIMIT 1`,
  );
  const [id, status, role, invitedEmail, tokenHash, emailSentAt, expiresEpoch] = output.split("|");
  return { id, status, role, email: invitedEmail, tokenHash, emailSentAt, expiresEpoch };
}

function invitationCount(businessId, email) {
  return Number(
    adminValue(
      `SELECT count(*) FROM "Invitation" WHERE "businessId" = '${businessId}' AND lower("invitedEmail") = lower('${email}')`,
    ),
  );
}

function userCount(email) {
  return Number(adminValue(`SELECT count(*) FROM "User" WHERE lower(email) = lower('${email}')`));
}

function auditText(invitationId) {
  return adminValue(
    `SELECT action || '|' || coalesce("afterData"::text, '') FROM "AuditEvent" WHERE "entityId" = '${invitationId}' AND action = 'CLEANER_INVITED'`,
  );
}

function outboxPayload(invitationId) {
  return adminValue(
    `SELECT coalesce(payload::text, '') || '|' || status::text FROM "OutboxEvent" WHERE "deduplicationKey" = 'cleaner-invitation-${invitationId}'`,
  );
}

function subscriptionFor(email) {
  const output = adminValue(
    `SELECT s.id || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" AND r.role = 'BUSINESS_OWNER' WHERE lower(u.email) = lower('${email}')`,
  );
  const [id, businessId] = output.split("|");
  return { id, businessId };
}

function adminValue(sql) {
  return execFileSync(
    "docker",
    ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql],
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'emp003-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "Invitation" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (SELECT id FROM "Notification" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Notification" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationPreference" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "UserRole" WHERE "businessId" = ANY(businesses);
    DELETE FROM "BusinessOwnerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Subscription" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Business" WHERE id = ANY(businesses);
  END IF;
  DELETE FROM "AuthSession" WHERE "userId" = ANY(ids);
  DELETE FROM "AccountToken" WHERE "userId" = ANY(ids);
  DELETE FROM "UserRole" WHERE "userId" = ANY(ids);
  DELETE FROM "User" WHERE id = ANY(ids);
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'emp003-%@example.test') THEN
    RAISE EXCEPTION 'emp003 users remain';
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
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[trimmed.slice(0, separator).trim()] = value;
  }
  return values;
}
