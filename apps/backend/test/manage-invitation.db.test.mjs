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

const { closePrismaClients, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { hashAccountToken } = await import("../dist/account-token.js");
const { readInvitation } = await import("../dist/accept-invitation.js");
const { inviteCleaner } = await import("../dist/invite-cleaner.js");
const { resetInvitationDelivery, setInvitationDelivery } = await import("../dist/invitation-mail.js");
const {
  listPendingCleanerInvitations,
  resendCleanerInvitation,
  revokeCleanerInvitation,
} = await import("../dist/manage-invitation.js");
const { hashPassword } = await import("../dist/password.js");
const { getPrismaClient } = await import("@cleaning-platform/database");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  resetInvitationDelivery();
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'emp005-%@example.test'`),
  );
  const invitations = Number(
    adminValue(
      `SELECT count(*) FROM "Invitation" i JOIN "Business" b ON b.id = i."businessId" WHERE b."businessEmail" ILIKE 'office-emp005-%@example.test'`,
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

describe("invitation resend and revoke", { concurrency: 1, timeout: 120000 }, () => {
  it("replaces the hash and leaves every other invitation alone", async () => {
    const messages = [];
    setInvitationDelivery((message) => {
      messages.push(message);
    });
    const owner = await openBusiness("owner");
    const supervisor = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const cleaner = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const other = await openBusiness("other");
    const invited = uniqueEmail("cleaner");
    const now = new Date();
    assert.deepEqual(
      await inviteCleaner({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email: invited,
        now,
      }),
      { outcome: "invited" },
    );
    const original = invitationRow(owner.businessId, invited);
    const originalToken = new URL(messages[0].link).searchParams.get("token");

    const listed = await listPendingCleanerInvitations({
      sessionId: supervisor.sessionId,
      membershipId: supervisor.membershipId,
      now,
    });
    assert.equal(listed.outcome, "listed");
    assert.deepEqual(
      listed.invitations.map((item) => item.email),
      [invited],
    );
    assert.equal(JSON.stringify(listed).includes(originalToken), false);
    assert.equal(JSON.stringify(listed).includes(original.tokenHash), false);
    const elsewhere = await listPendingCleanerInvitations({
      sessionId: other.sessionId,
      membershipId: other.membershipId,
      now,
    });
    assert.deepEqual(elsewhere, { outcome: "listed", invitations: [] });

    const resentAt = new Date(now.getTime() + 60_000);
    const resent = await resendCleanerInvitation({
      sessionId: supervisor.sessionId,
      membershipId: supervisor.membershipId,
      invitationId: original.id,
      now: resentAt,
      businessId: other.businessId,
    });
    assert.deepEqual(resent, { outcome: "resent" });
    const nextToken = new URL(messages[1].link).searchParams.get("token");
    assert.equal(messages[1].to, invited);
    assert.notEqual(nextToken, originalToken);
    const stored = invitationRow(owner.businessId, invited);
    assert.equal(stored.id, original.id);
    assert.equal(stored.status, "PENDING");
    assert.equal(stored.tokenHash, hashAccountToken(nextToken));
    assert.notEqual(stored.tokenHash, original.tokenHash);
    assert.equal(stored.invitedBy, original.invitedBy);
    assert.equal(stored.revokedAt, "");
    assert.notEqual(stored.emailSentAt, "");
    assert.ok(Math.abs(Number(stored.expiresEpoch) - Math.floor(resentAt.getTime() / 1000) - 604800) < 2);
    assert.equal(hashCount(original.tokenHash), 0);
    assert.equal(outboxCount(original.id), 1);
    const audit = auditText(original.id, "INVITATION_RESENT");
    assert.match(audit, /PENDING/);
    assert.equal(audit.includes(originalToken), false);
    assert.equal(audit.includes(nextToken), false);
    assert.equal(audit.includes(original.tokenHash), false);
    assert.equal(audit.includes(stored.tokenHash), false);
    assert.equal(auditActor(original.id, "INVITATION_RESENT"), userId(supervisor.email));
    assert.deepEqual(await readInvitation({ token: originalToken }), { error: "invitation" });
    const preview = await readInvitation({ token: nextToken });
    assert.equal(preview.outcome, "ready");
    assert.equal(preview.email, invited);

    assert.deepEqual(
      await resendCleanerInvitation({
        sessionId: cleaner.sessionId,
        membershipId: cleaner.membershipId,
        invitationId: stored.id,
      }),
      { error: "forbidden" },
    );
    assert.deepEqual(
      await resendCleanerInvitation({
        sessionId: other.sessionId,
        membershipId: other.membershipId,
        invitationId: stored.id,
      }),
      { error: "invitation" },
    );
    assert.equal(invitationRow(owner.businessId, invited).tokenHash, stored.tokenHash);

    const closed = await withSubscription(owner, { status: "past_due" }, () =>
      resendCleanerInvitation({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        invitationId: stored.id,
      }),
    );
    assert.deepEqual(closed, { error: "subscription" });
    assert.equal(invitationRow(owner.businessId, invited).tokenHash, stored.tokenHash);

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "INACTIVE" } }),
    );
    assert.deepEqual(
      await revokeCleanerInvitation({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        invitationId: stored.id,
      }),
      { error: "business" },
    );
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.business.update({ where: { id: owner.businessId }, data: { status: "ACTIVE" } }),
    );
    assert.equal(invitationRow(owner.businessId, invited).status, "PENDING");
    assert.deepEqual(
      await inviteCleaner({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email: invited,
      }),
      { error: "invitation" },
    );
    assert.equal(invitationCount(owner.businessId, invited), 1);
  });

  it("revokes a waiting invitation and refuses one that is no longer waiting", async () => {
    setInvitationDelivery(() => {
      throw new Error("sk_test_secret");
    });
    const owner = await openBusiness("revoke");
    const receptionist = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const email = uniqueEmail("revoke");
    assert.deepEqual(
      await inviteCleaner({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email,
      }),
      { outcome: "invited", mail: "unsent" },
    );
    const before = invitationRow(owner.businessId, email);
    const unsent = await resendCleanerInvitation({
      sessionId: receptionist.sessionId,
      membershipId: receptionist.membershipId,
      invitationId: before.id,
    });
    assert.deepEqual(unsent, { outcome: "resent", mail: "unsent" });
    const replaced = invitationRow(owner.businessId, email);
    assert.equal(replaced.status, "PENDING");
    assert.equal(replaced.emailSentAt, "");
    assert.notEqual(replaced.tokenHash, before.tokenHash);
    const resentAudit = auditText(before.id, "INVITATION_RESENT");
    assert.equal(resentAudit.includes("sk_test"), false);
    assert.equal(resentAudit.includes(replaced.tokenHash), false);

    resetInvitationDelivery();
    const revokedAt = new Date();
    assert.deepEqual(
      await revokeCleanerInvitation({
        sessionId: receptionist.sessionId,
        membershipId: receptionist.membershipId,
        invitationId: before.id,
        now: revokedAt,
      }),
      { outcome: "revoked" },
    );
    const revoked = invitationRow(owner.businessId, email);
    assert.equal(revoked.status, "REVOKED");
    assert.equal(revoked.tokenHash, replaced.tokenHash);
    assert.ok(Math.abs(Date.parse(revoked.revokedAt) - revokedAt.getTime()) < 1500);
    const revokeAudit = auditText(before.id, "INVITATION_REVOKED");
    assert.match(revokeAudit, /REVOKED/);
    assert.equal(revokeAudit.includes(revoked.tokenHash), false);
    assert.equal(auditActor(before.id, "INVITATION_REVOKED"), userId(receptionist.email));
    assert.deepEqual(
      await revokeCleanerInvitation({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        invitationId: before.id,
      }),
      { error: "invitation" },
    );
    assert.equal(invitationRow(owner.businessId, email).revokedAt, revoked.revokedAt);
    const afterRevoke = await listPendingCleanerInvitations({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
    });
    assert.equal(
      afterRevoke.invitations.some((item) => item.email === email),
      false,
    );
    assert.deepEqual(
      await inviteCleaner({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email,
      }),
      { outcome: "invited" },
    );

    const expiredEmail = uniqueEmail("expired");
    assert.deepEqual(
      await inviteCleaner({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email: expiredEmail,
      }),
      { outcome: "invited" },
    );
    const expired = invitationRow(owner.businessId, expiredEmail);
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.invitation.update({
        where: { id: expired.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      }),
    );
    assert.deepEqual(
      await resendCleanerInvitation({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        invitationId: expired.id,
      }),
      { error: "invitation" },
    );
    assert.deepEqual(
      await revokeCleanerInvitation({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        invitationId: expired.id,
      }),
      { error: "invitation" },
    );
    const stillExpired = invitationRow(owner.businessId, expiredEmail);
    assert.equal(stillExpired.status, "PENDING");
    assert.equal(stillExpired.tokenHash, expired.tokenHash);
    assert.equal(stillExpired.revokedAt, "");

    const acceptedEmail = uniqueEmail("accepted");
    assert.deepEqual(
      await inviteCleaner({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email: acceptedEmail,
      }),
      { outcome: "invited" },
    );
    const accepted = invitationRow(owner.businessId, acceptedEmail);
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.invitation.update({
        where: { id: accepted.id },
        data: { status: "ACCEPTED", acceptedAt: new Date() },
      }),
    );
    assert.deepEqual(
      await revokeCleanerInvitation({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        invitationId: accepted.id,
      }),
      { error: "invitation" },
    );
    assert.equal(invitationRow(owner.businessId, acceptedEmail).status, "ACCEPTED");

    const routeEmail = uniqueEmail("route");
    let routeToken = "";
    setInvitationDelivery((message) => {
      routeToken = new URL(message.link).searchParams.get("token") ?? "";
    });
    assert.deepEqual(
      await inviteCleaner({
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        email: routeEmail,
      }),
      { outcome: "invited" },
    );
    const routeInvitation = invitationRow(owner.businessId, routeEmail);
    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/invitation/cleaner/pending",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 401);
    assert.deepEqual(anonymous.json(), { error: "session" });
    const posted = await app.inject({
      method: "POST",
      url: "/invitation/cleaner/resend",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        invitationId: routeInvitation.id,
        businessId: "00000000-0000-0000-0000-000000000001",
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.deepEqual(posted.json(), { outcome: "resent" });
    assert.equal(posted.body.includes(routeToken), false);
    assert.equal(posted.body.includes("token"), false);
    const moved = invitationRow(owner.businessId, routeEmail);
    assert.equal(moved.status, "PENDING");
    assert.notEqual(moved.tokenHash, routeInvitation.tokenHash);
    const removed = await app.inject({
      method: "POST",
      url: "/invitation/cleaner/revoke",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        invitationId: routeInvitation.id,
      },
    });
    assert.equal(removed.statusCode, 200);
    assert.deepEqual(removed.json(), { outcome: "revoked" });
    assert.equal(invitationRow(owner.businessId, routeEmail).status, "REVOKED");
    const missing = await app.inject({
      method: "POST",
      url: "/invitation/cleaner/revoke",
      headers: { "content-type": "application/json" },
      payload: {
        sessionId: owner.sessionId,
        membershipId: owner.membershipId,
        invitationId: routeInvitation.id,
      },
    });
    assert.equal(missing.statusCode, 404);
    assert.deepEqual(missing.json(), { error: "invitation" });
    await app.close();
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
  return `emp005-${label}-${randomUUID()}@example.test`;
}

function invitationRow(businessId, email) {
  const output = adminValue(
    `SELECT id || '|' || status::text || '|' || "tokenHash" || '|' || coalesce("emailSentAt"::text, '') || '|' || floor(extract(epoch FROM "expiresAt"))::bigint::text || '|' || coalesce("revokedAt"::text, '') || '|' || "invitedByUserId"::text FROM "Invitation" WHERE "businessId" = '${businessId}' AND lower("invitedEmail") = lower('${email}') ORDER BY "createdAt" DESC LIMIT 1`,
  );
  const [id, status, tokenHash, emailSentAt, expiresEpoch, revokedAt, invitedBy] = output.split("|");
  return { id, status, tokenHash, emailSentAt, expiresEpoch, revokedAt, invitedBy };
}

function invitationCount(businessId, email) {
  return Number(
    adminValue(
      `SELECT count(*) FROM "Invitation" WHERE "businessId" = '${businessId}' AND lower("invitedEmail") = lower('${email}')`,
    ),
  );
}

function hashCount(tokenHash) {
  return Number(adminValue(`SELECT count(*) FROM "Invitation" WHERE "tokenHash" = '${tokenHash}'`));
}

function outboxCount(invitationId) {
  return Number(adminValue(`SELECT count(*) FROM "OutboxEvent" WHERE "entityId" = '${invitationId}'`));
}

function auditText(invitationId, action) {
  return adminValue(
    `SELECT action || '|' || coalesce("afterData"::text, '') FROM "AuditEvent" WHERE "entityId" = '${invitationId}' AND action = '${action}'`,
  );
}

function auditActor(invitationId, action) {
  return adminValue(
    `SELECT "actorUserId"::text FROM "AuditEvent" WHERE "entityId" = '${invitationId}' AND action = '${action}'`,
  );
}

function userId(email) {
  return adminValue(`SELECT id::text FROM "User" WHERE lower(email) = lower('${email}')`);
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'emp005-%@example.test';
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
    DELETE FROM "CleanerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SupervisorProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "ReceptionistProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "UserRole" WHERE "businessId" = ANY(businesses);
    DELETE FROM "BusinessOwnerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Subscription" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Business" WHERE id = ANY(businesses);
  END IF;
  UPDATE "User" SET "createdByUserId" = NULL WHERE "createdByUserId" = ANY(ids);
  DELETE FROM "AuthSession" WHERE "userId" = ANY(ids);
  DELETE FROM "AccountToken" WHERE "userId" = ANY(ids);
  DELETE FROM "UserRole" WHERE "userId" = ANY(ids);
  DELETE FROM "User" WHERE id = ANY(ids);
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'emp005-%@example.test') THEN
    RAISE EXCEPTION 'emp005 users remain';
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
