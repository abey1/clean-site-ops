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
const { inviteSupervisor } = await import("../dist/invite-supervisor.js");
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
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'emp001-%@example.test'`),
  );
  const invitations = Number(
    adminValue(
      `SELECT count(*) FROM "Invitation" i JOIN "Business" b ON b.id = i."businessId" WHERE b."businessEmail" ILIKE 'office-emp001-%@example.test'`,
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

describe("supervisor invitation", { concurrency: 1, timeout: 120000 }, () => {
  it("lets an owner or receptionist invite a supervisor", async () => {
    const messages = [];
    setInvitationDelivery((message) => {
      messages.push(message);
    });
    const owner = await openBusiness("owner");
    const supervisor = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const receptionist = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const cleaner = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const other = await openBusiness("other");
    const invited = `emp001-supervisor-${randomUUID()}@example.test`;

    assert.deepEqual(
      await inviteCleaner({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email: invited,
      }),
      { outcome: "invited" },
    );
    const now = new Date();
    const sent = await inviteSupervisor({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      email: `  ${invited.toUpperCase()}  `,
      now,
    });
    assert.deepEqual(sent, { outcome: "invited" });
    const supervisorMessage = messages.find((message) => message.to === invited && message.link.includes("token"));
    assert.equal(messages.filter((message) => message.to === invited).length, 2);
    const token = new URL(messages.at(-1).link).searchParams.get("token");
    assert.equal(typeof token, "string");
    assert.equal(messages.at(-1).link.startsWith("http://127.0.0.1:5173/invitation?token="), true);
    const stored = invitationRow(owner.businessId, invited, "SUPERVISOR");
    assert.equal(stored.status, "PENDING");
    assert.equal(stored.role, "SUPERVISOR");
    assert.equal(stored.email, invited);
    assert.equal(stored.tokenHash, hashAccountToken(token));
    assert.equal(stored.tokenHash === token, false);
    assert.notEqual(stored.emailSentAt, "");
    assert.ok(Math.abs(Number(stored.expiresEpoch) - Math.floor(now.getTime() / 1000) - 604800) < 2);
    assert.equal(userCount(invited), 0);
    assert.equal(invitationCount(owner.businessId, invited, "SUPERVISOR"), 1);
    assert.equal(invitationCount(owner.businessId, invited, "CLEANER"), 1);
    const audit = auditText(stored.id);
    const payload = outboxPayload(stored.id);
    assert.equal(audit.includes(token), false);
    assert.equal(audit.includes(stored.tokenHash), false);
    assert.equal(payload.includes(token), false);
    assert.equal(payload.includes(stored.tokenHash), false);
    const divider = payload.lastIndexOf("|");
    assert.equal(payload.slice(divider + 1), "PENDING");
    assert.deepEqual(JSON.parse(payload.slice(0, divider)), { invitedRole: "SUPERVISOR" });
    assert.match(audit, /SUPERVISOR_INVITED/);
    assert.equal(supervisorMessage.to, invited);

    assert.deepEqual(
      await inviteSupervisor({
        sessionId: receptionist.sessionId,
        membershipId: receptionist.membershipId,
        email: invited,
      }),
      { error: "invitation" },
    );
    assert.equal(invitationCount(owner.businessId, invited, "SUPERVISOR"), 1);

    const fromReception = `emp001-second-${randomUUID()}@example.test`;
    assert.deepEqual(
      await inviteSupervisor({
        sessionId: receptionist.sessionId,
        membershipId: receptionist.membershipId,
        email: fromReception,
      }),
      { outcome: "invited" },
    );
    assert.equal(invitationRow(owner.businessId, fromReception, "SUPERVISOR").role, "SUPERVISOR");
    assert.deepEqual(
      await inviteSupervisor({
        sessionId: supervisor.sessionId,
        membershipId: supervisor.membershipId,
        email: `emp001-third-${randomUUID()}@example.test`,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await inviteSupervisor({
        sessionId: cleaner.sessionId,
        membershipId: cleaner.membershipId,
        email: `emp001-fourth-${randomUUID()}@example.test`,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await inviteSupervisor({
        sessionId: owner.sessionId,
        membershipId: other.membershipId,
        email: invited,
      }),
      { error: "session" },
    );
    assert.deepEqual(
      await inviteSupervisor({
        sessionId: other.sessionId,
        membershipId: other.membershipId,
        email: invited,
      }),
      { outcome: "invited" },
    );
    assert.equal(invitationCount(other.businessId, invited, "SUPERVISOR"), 1);

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/invitation/supervisor",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });
    const routeEmail = `emp001-route-${randomUUID()}@example.test`;
    const posted = await app.inject({
      method: "POST",
      url: "/invitation/supervisor",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email: routeEmail,
        role: "CLEANER",
        businessId: other.businessId,
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.deepEqual(posted.json(), { outcome: "invited" });
    assert.equal(posted.body.includes("token"), false);
    assert.equal(invitationRow(owner.businessId, routeEmail, "SUPERVISOR").role, "SUPERVISOR");
    assert.equal(invitationCount(other.businessId, routeEmail, "SUPERVISOR"), 0);
    await app.close();
  });

  it("keeps a saved invitation when mail fails and refuses a closed business", async () => {
    setInvitationDelivery(() => {
      throw new Error("sk_test_secret");
    });
    const owner = await openBusiness("mail");
    const email = `emp001-unsent-${randomUUID()}@example.test`;
    assert.deepEqual(
      await inviteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email,
      }),
      { outcome: "invited", mail: "unsent" },
    );
    const stored = invitationRow(owner.businessId, email, "SUPERVISOR");
    assert.equal(stored.status, "PENDING");
    assert.equal(stored.emailSentAt, "");
    assert.equal(auditText(stored.id).includes("sk_test"), false);
    assert.equal(outboxPayload(stored.id).includes("sk_test"), false);
    assert.equal(userCount(email), 0);

    const closed = await withSubscription(owner, { status: "past_due" }, async () => {
      return inviteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email: `emp001-closed-${randomUUID()}@example.test`,
      });
    });
    assert.deepEqual(closed, { error: "subscription" });

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await inviteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email: `emp001-inactive-${randomUUID()}@example.test`,
      }),
      { error: "business" },
    );
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );

    setInvitationDelivery(() => {});
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.invitation.updateMany({
        where: { businessId: owner.businessId, invitedEmail: email },
        data: { expiresAt: new Date(Date.now() - 1000) },
      }),
    );
    assert.deepEqual(
      await inviteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email,
      }),
      { outcome: "invited" },
    );
    assert.equal(invitationCount(owner.businessId, email, "SUPERVISOR"), 2);
    assert.deepEqual(
      await inviteSupervisor({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email: "not-an-email",
      }),
      { error: "email" },
    );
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
      emailVerifiedAt: new Date(),
    },
    select: { id: true },
  });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({
      data: { userId: user.id, businessId, role },
      select: { id: true },
    });
    if (role === "CLEANER") {
      await tx.cleanerProfile.create({
        data: { businessId, userId: user.id, employmentStatus: "ACTIVE" },
      });
    }
    if (role === "SUPERVISOR") {
      await tx.supervisorProfile.create({
        data: { businessId, userId: user.id, supervisorStatus: "ACTIVE" },
      });
    }
    if (role === "RECEPTIONIST") {
      await tx.receptionistProfile.create({
        data: { businessId, userId: user.id },
      });
    }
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
  return `emp001-${label}-${randomUUID()}@example.test`;
}

function invitationRow(businessId, email, role) {
  const output = adminValue(
    `SELECT id || '|' || status::text || '|' || "invitedRole"::text || '|' || "invitedEmail" || '|' || "tokenHash" || '|' || coalesce("emailSentAt"::text, '') || '|' || floor(extract(epoch FROM "expiresAt"))::bigint::text FROM "Invitation" WHERE "businessId" = '${businessId}' AND lower("invitedEmail") = lower('${email}') AND "invitedRole" = '${role}' ORDER BY "createdAt" DESC LIMIT 1`,
  );
  const [id, status, invitedRole, invitedEmail, tokenHash, emailSentAt, expiresEpoch] = output.split("|");
  return { id, status, role: invitedRole, email: invitedEmail, tokenHash, emailSentAt, expiresEpoch };
}

function invitationCount(businessId, email, role) {
  return Number(
    adminValue(
      `SELECT count(*) FROM "Invitation" WHERE "businessId" = '${businessId}' AND lower("invitedEmail") = lower('${email}') AND "invitedRole" = '${role}'`,
    ),
  );
}

function userCount(email) {
  return Number(adminValue(`SELECT count(*) FROM "User" WHERE lower(email) = lower('${email}')`));
}

function auditText(invitationId) {
  return adminValue(
    `SELECT action || '|' || coalesce("afterData"::text, '') FROM "AuditEvent" WHERE "entityId" = '${invitationId}' AND action = 'SUPERVISOR_INVITED'`,
  );
}

function outboxPayload(invitationId) {
  return adminValue(
    `SELECT coalesce(payload::text, '') || '|' || status::text FROM "OutboxEvent" WHERE "deduplicationKey" = 'supervisor-invitation-${invitationId}'`,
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'emp001-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "Invitation" WHERE "businessId" = ANY(businesses);
      DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (
        SELECT id FROM "Notification" WHERE "businessId" = ANY(businesses)
      );
      DELETE FROM "Notification" WHERE "businessId" = ANY(businesses);
      DELETE FROM "NotificationPreference" WHERE "businessId" = ANY(businesses);
      DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "CleanerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SupervisorProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "ReceptionistProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "UserRole" WHERE "businessId" = ANY(businesses);
    DELETE FROM "BusinessOwnerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Subscription" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Business" WHERE id = ANY(businesses);
  END IF;
  UPDATE "User" SET "createdByUserId" = NULL WHERE "createdByUserId" = ANY(ids) OR id = ANY(ids);
  DELETE FROM "AuthSession" WHERE "userId" = ANY(ids);
  DELETE FROM "AccountToken" WHERE "userId" = ANY(ids);
  DELETE FROM "UserRole" WHERE "userId" = ANY(ids);
  DELETE FROM "User" WHERE id = ANY(ids);
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'emp001-%@example.test') THEN
    RAISE EXCEPTION 'emp001 users remain';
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
