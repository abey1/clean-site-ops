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
const { createAccountToken, hashAccountToken } = await import("../dist/account-token.js");
const {
  acceptInvitation,
  readInvitation,
  resetAcceptanceFailure,
  setAcceptanceFailure,
} = await import("../dist/accept-invitation.js");
const { buildApp } = await import("../dist/app.js");
const { inviteCleaner } = await import("../dist/invite-cleaner.js");
const { resetInvitationDelivery, setInvitationDelivery } = await import("../dist/invitation-mail.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  resetAcceptanceFailure();
  resetInvitationDelivery();
  adminCleanup();
  const remaining = Number(
    adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'emp004-%@example.test'`),
  );
  const invitations = Number(
    adminValue(
      `SELECT count(*) FROM "Invitation" i JOIN "Business" b ON b.id = i."businessId" WHERE b."businessEmail" ILIKE 'office-emp004-%@example.test'`,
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

describe("invitation acceptance", { concurrency: 1, timeout: 120000 }, () => {
  it("creates a new cleaner in one transaction and rolls back a failed attempt", async () => {
    const owner = await openBusiness("owner");
    const email = uniqueEmail("new");
    const sent = await sendCleanerInvite(owner, email);
    const preview = await readInvitation({ token: sent.token });
    assert.equal(preview.outcome, "ready");
    assert.equal(preview.account, "new");
    assert.equal(preview.role, "Cleaner");
    assert.equal(preview.email, email);
    assert.equal(preview.businessName, "Ada Cleaning Pty Ltd");
    assert.equal(JSON.stringify(preview).includes(sent.token), false);

    const accepted = await acceptInvitation({
      token: sent.token,
      name: "  Casey Cleaner  ",
      password,
      businessId: owner.otherBusinessId,
    });
    assert.deepEqual(accepted, { outcome: "accepted" });
    assert.equal(userCount(email), 1);
    const person = await userRow(email);
    assert.equal(person.name, "Casey Cleaner");
    assert.equal(person.accountStatus, "ACTIVE");
    assert.notEqual(person.emailVerifiedAt, "");
    assert.equal(invitationStatus(sent.invitationId), "ACCEPTED");
    assert.equal(roleCount(owner.businessId, person.id, "CLEANER"), 1);
    assert.equal(profileStatus(owner.businessId, person.id), "ACTIVE");
    const audit = auditText(sent.invitationId);
    assert.match(audit, /INVITATION_ACCEPTED/);
    assert.equal(audit.includes(sent.token), false);
    assert.equal(audit.includes("password"), false);
    const signedIn = await signIn({ email, password });
    assert.equal(signedIn.outcome, "signed-in");
    assert.equal(signedIn.role, "Cleaner");
    const repeat = await acceptInvitation({ token: sent.token, name: "Casey Cleaner", password });
    assert.deepEqual(repeat, { error: "invitation" });
    assert.equal(userCount(email), 1);

    const rolledEmail = uniqueEmail("rolled");
    const rolled = await sendCleanerInvite(owner, rolledEmail);
    setAcceptanceFailure(() => {
      throw new Error("sk_test_secret");
    });
    await assert.rejects(
      () => acceptInvitation({ token: rolled.token, name: "Rolled Person", password }),
      /sk_test_secret/,
    );
    resetAcceptanceFailure();
    assert.equal(userCount(rolledEmail), 0);
    assert.equal(invitationStatus(rolled.invitationId), "PENDING");
    const rolledAudit = auditText(rolled.invitationId);
    assert.equal(rolledAudit.includes("INVITATION_ACCEPTED"), false);
    assert.equal(rolledAudit.includes("sk_test"), false);
  });

  it("reuses a verified user and leaves a pending invitation when acceptance is refused", async () => {
    const owner = await openBusiness("host");
    const existing = await openBusiness("member");
    await verifyEmail(existing.email);
    const home = await roleState(existing.userId, existing.businessId, "BUSINESS_OWNER");
    const away = await openBusiness("away");
    const awayRole = await addDeactivatedCleaner(away.businessId, existing.userId);

    const invited = await sendCleanerInvite(owner, existing.email);
    const wrong = await acceptInvitation({
      token: invited.token,
      name: "Ignored",
      password: "wrong-password",
    });
    assert.deepEqual(wrong, { error: "password" });
    assert.equal(invitationStatus(invited.invitationId), "PENDING");
    assert.equal(roleCount(owner.businessId, existing.userId, "CLEANER"), 0);

    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "past_due" });
    const joined = await acceptInvitation({ token: invited.token, password });
    assert.deepEqual(joined, { outcome: "accepted" });
    assert.equal(userCount(existing.email), 1);
    assert.equal(roleCount(owner.businessId, existing.userId, "CLEANER"), 1);
    assert.equal(await roleState(existing.userId, existing.businessId, "BUSINESS_OWNER"), home);
    const awayState = await roleState(existing.userId, away.businessId, "CLEANER");
    assert.equal(awayState.startsWith(`${awayRole}|`), true);
    assert.notEqual(awayState, `${awayRole}|`);
    const blocked = await signIn({
      email: existing.email,
      password,
      membershipId: membershipId(owner.businessId, existing.userId, "CLEANER"),
    });
    assert.equal(blocked.error, "selection");
    await storeSubscription(owner.businessId, owner.subscriptionId, { status: "active" });

    const unverified = await openBusiness("plain");
    const waiting = await sendCleanerInvite(owner, unverified.email);
    const held = await acceptInvitation({ token: waiting.token, password });
    assert.deepEqual(held, { error: "unverified" });
    assert.equal(invitationStatus(waiting.invitationId), "PENDING");

    const activeEmail = uniqueEmail("active");
    const activeUser = await prisma.user.create({
      data: {
        name: "Active Cleaner",
        email: activeEmail,
        passwordHash: (await userRow(existing.email)).passwordHash,
        accountStatus: "ACTIVE",
        emailVerifiedAt: new Date(),
      },
      select: { id: true },
    });
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.userRole.create({
        data: { userId: activeUser.id, businessId: owner.businessId, role: "CLEANER" },
      }),
    );
    const duplicate = await sendCleanerInvite(owner, activeEmail);
    const refused = await acceptInvitation({ token: duplicate.token, password });
    assert.deepEqual(refused, { error: "role" });
    assert.equal(invitationStatus(duplicate.invitationId), "PENDING");
    assert.equal(roleCount(owner.businessId, activeUser.id, "CLEANER"), 1);

    const restoredEmail = uniqueEmail("restored");
    const restoredUser = await prisma.user.create({
      data: {
        name: "Returned Cleaner",
        email: restoredEmail,
        passwordHash: (await userRow(existing.email)).passwordHash,
        accountStatus: "ACTIVE",
        emailVerifiedAt: new Date(),
      },
      select: { id: true },
    });
    const restoredRole = await addDeactivatedCleaner(owner.businessId, restoredUser.id);
    const restoreInvite = await sendCleanerInvite(owner, restoredEmail);
    const restored = await acceptInvitation({ token: restoreInvite.token, password });
    assert.deepEqual(restored, { outcome: "accepted" });
    assert.equal(await roleState(restoredUser.id, owner.businessId, "CLEANER"), `${restoredRole}|`);
    assert.equal(roleCount(owner.businessId, restoredUser.id, "CLEANER"), 1);

    const supervisorEmail = uniqueEmail("supervisor");
    const supervisorToken = await queueInvitation(owner, supervisorEmail, "SUPERVISOR");
    const supervisor = await acceptInvitation({
      token: supervisorToken,
      name: "Sam Supervisor",
      password,
    });
    assert.deepEqual(supervisor, { outcome: "accepted" });
    const supervisorUser = await userRow(supervisorEmail);
    assert.equal(roleCount(owner.businessId, supervisorUser.id, "SUPERVISOR"), 1);
    assert.equal(supervisorProfile(owner.businessId, supervisorUser.id), "ACTIVE");

    const expired = await sendCleanerInvite(owner, uniqueEmail("expired"));
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
      tx.invitation.update({
        where: { id: expired.invitationId },
        data: { expiresAt: new Date(Date.now() - 1000) },
      }),
    );
    assert.deepEqual(
      await acceptInvitation({ token: expired.token, name: "Late Person", password }),
      { error: "invitation" },
    );

    const app = buildApp(async () => {});
    const anonymous = await app.inject({
      method: "POST",
      url: "/invitation/preview",
      headers: { "content-type": "application/json" },
      payload: {},
    });
    assert.equal(anonymous.statusCode, 400);
    assert.deepEqual(anonymous.json(), { error: "invitation" });
    const routeEmail = uniqueEmail("route");
    const routeInvite = await sendCleanerInvite(owner, routeEmail);
    const posted = await app.inject({
      method: "POST",
      url: "/invitation/accept",
      headers: { "content-type": "application/json" },
      payload: {
        token: routeInvite.token,
        name: "Route Cleaner",
        password,
        businessId: away.businessId,
      },
    });
    assert.equal(posted.statusCode, 200);
    assert.deepEqual(posted.json(), { outcome: "accepted" });
    assert.equal(posted.body.includes(routeInvite.token), false);
    assert.equal(roleCount(away.businessId, (await userRow(routeEmail)).id, "CLEANER"), 0);
    assert.equal(roleCount(owner.businessId, (await userRow(routeEmail)).id, "CLEANER"), 1);
    await app.close();
  });
});

async function openBusiness(label) {
  const email = uniqueEmail(label);
  const created = await registerOwner({
    plan: "BASIC",
    name: "Ada Owner",
    email,
    password,
    legalName: "Ada Cleaning Pty Ltd",
    businessEmail: `office-${email}`,
    timezone: "Australia/Adelaide",
  });
  assert.equal(created.outcome, "registered");
  const stored = subscriptionFor(email);
  await storeSubscription(stored.businessId, stored.id, { status: "active" });
  const opened = await signIn({ email, password });
  assert.equal(opened.outcome, "signed-in");
  const user = await prisma.user.findFirst({ where: { email }, select: { id: true } });
  return {
    email,
    userId: user.id,
    sessionId: opened.sessionId,
    membershipId: opened.membershipId,
    businessId: stored.businessId,
    subscriptionId: stored.id,
    otherBusinessId: "00000000-0000-0000-0000-000000000001",
  };
}

async function sendCleanerInvite(owner, email) {
  let token = "";
  setInvitationDelivery((message) => {
    token = new URL(message.link).searchParams.get("token") ?? "";
  });
  const sent = await inviteCleaner({
    sessionId: owner.sessionId,
    membershipId: owner.membershipId,
    email,
  });
  assert.deepEqual(sent, { outcome: "invited" });
  assert.notEqual(token, "");
  const invitationId = adminValue(
    `SELECT id::text FROM "Invitation" WHERE "businessId" = '${owner.businessId}' AND lower("invitedEmail") = lower('${email}') AND status = 'PENDING' ORDER BY "createdAt" DESC LIMIT 1`,
  );
  return { token, invitationId };
}

async function queueInvitation(owner, email, role) {
  const token = createAccountToken();
  await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
    tx.invitation.create({
      data: {
        businessId: owner.businessId,
        invitedEmail: email,
        invitedRole: role,
        invitedByUserId: owner.userId,
        tokenHash: hashAccountToken(token),
        status: "PENDING",
        expiresAt: new Date(Date.now() + 604800 * 1000),
      },
    }),
  );
  return token;
}

async function addDeactivatedCleaner(businessId, userId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({
      data: { userId, businessId, role: "CLEANER", deactivatedAt: new Date() },
      select: { id: true },
    });
    await tx.cleanerProfile.create({
      data: { businessId, userId, employmentStatus: "ACTIVE" },
    });
    return created.id;
  });
}

function verifyEmail(email) {
  return prisma.user.updateMany({
    where: { email },
    data: { emailVerifiedAt: new Date() },
  });
}

function storeSubscription(businessId, subscriptionId, data) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.subscription.update({ where: { id: subscriptionId }, data }),
  );
}

function uniqueEmail(label) {
  return `emp004-${label}-${randomUUID()}@example.test`;
}

function userCount(email) {
  return Number(adminValue(`SELECT count(*) FROM "User" WHERE lower(email) = lower('${email}')`));
}

function userRow(email) {
  const output = adminValue(
    `SELECT name || '|' || "accountStatus"::text || '|' || coalesce("emailVerifiedAt"::text, '') || '|' || id::text || '|' || coalesce("passwordHash", '') FROM "User" WHERE lower(email) = lower('${email}')`,
  );
  const [name, accountStatus, emailVerifiedAt, id, passwordHash] = output.split("|");
  return { name, accountStatus, emailVerifiedAt, id, passwordHash };
}

function invitationStatus(invitationId) {
  return adminValue(`SELECT status::text FROM "Invitation" WHERE id = '${invitationId}'`);
}

function roleCount(businessId, userId, role) {
  return Number(
    adminValue(
      `SELECT count(*) FROM "UserRole" WHERE "businessId" = '${businessId}' AND "userId" = '${userId}' AND role = '${role}'`,
    ),
  );
}

function roleState(userId, businessId, role) {
  return adminValue(
    `SELECT id::text || '|' || coalesce("deactivatedAt"::text, '') FROM "UserRole" WHERE "userId" = '${userId}' AND "businessId" = '${businessId}' AND role = '${role}'`,
  );
}

function membershipId(businessId, userId, role) {
  return adminValue(
    `SELECT id::text FROM "UserRole" WHERE "businessId" = '${businessId}' AND "userId" = '${userId}' AND role = '${role}'`,
  );
}

function profileStatus(businessId, userId) {
  return adminValue(
    `SELECT "employmentStatus" FROM "CleanerProfile" WHERE "businessId" = '${businessId}' AND "userId" = '${userId}'`,
  );
}

function supervisorProfile(businessId, userId) {
  return adminValue(
    `SELECT "supervisorStatus" FROM "SupervisorProfile" WHERE "businessId" = '${businessId}' AND "userId" = '${userId}'`,
  );
}

function auditText(invitationId) {
  return adminValue(
    `SELECT coalesce(string_agg(action || '|' || coalesce("afterData"::text, ''), ','), '') FROM "AuditEvent" WHERE "entityId" = '${invitationId}'`,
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'emp004-%@example.test';
  IF ids IS NULL THEN
    RETURN;
  END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "Invitation" WHERE "businessId" = ANY(businesses);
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
  IF EXISTS (SELECT 1 FROM "User" WHERE email ILIKE 'emp004-%@example.test') THEN
    RAISE EXCEPTION 'emp004 users remain';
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
