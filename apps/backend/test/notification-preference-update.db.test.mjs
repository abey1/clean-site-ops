import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
for (const key of ["APP_ENV", "EMAIL_VERIFICATION_LIFETIME_SECONDS", "INVITATION_LIFETIME_SECONDS", "PASSWORD_RESET_LIFETIME_SECONDS", "STRIPE_SECRET_KEY", "STRIPE_PRICE_BASIC", "STRIPE_PRICE_BUSINESS", "STRIPE_PRICE_PROFESSIONAL", "STRIPE_PORTAL_CONFIGURATION_ID"]) {
  if (fileValues[key] !== undefined) process.env[key] = fileValues[key];
}
process.env.APP_ENV = "development";
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
delete process.env.DATABASE_URL;

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { hashPassword } = await import("../dist/password.js");
const { createDefaultNotificationPreferences } = await import("../dist/notification-catalogue.js");
const { listNotificationPreferences, updateNotificationPreference } = await import("../dist/notification-preferences.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'qlt153-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("notification preferences", { concurrency: 1, timeout: 120000 }, () => {
  it("keeps required alerts on and refuses email or a push channel the plan does not include", async () => {
    const business = await openBusiness("business", "BUSINESS");
    const professional = await openBusiness("professional", "PROFESSIONAL");
    const kim = await addStaff(business.businessId, "CLEANER", "Kim Cleaner");
    const listed = await listNotificationPreferences({ sessionId: business.sessionId, membershipId: business.membershipId });
    assert.equal(listed.outcome, "listed");
    assert.equal(listed.push, false);
    assert.equal(listed.preferences.length, 8);
    assert.equal(listed.preferences.every((row) => row.emailEnabled === false), true);
    assert.equal(listed.preferences.find((row) => row.code === "PUBLIC_REPORT_RECEIVED").inAppEnabled, true);
    assert.equal(listed.preferences.find((row) => row.code === "ATTENDANCE_CHECKOUT_REMINDER").inAppEnabled, true);
    const required = await updateNotificationPreference({
      sessionId: business.sessionId,
      membershipId: business.membershipId,
      code: "ATTENDANCE_CHECKOUT_REMINDER",
      inAppEnabled: false,
      pushEnabled: false,
    });
    assert.equal(required.error, "required");
    assert.equal(flag(business.userId, "ATTENDANCE_CHECKOUT_REMINDER", "inAppEnabled"), "t");
    const email = await updateNotificationPreference({
      sessionId: business.sessionId,
      membershipId: business.membershipId,
      code: "SUPPLY_REQUEST_SUBMITTED",
      inAppEnabled: true,
      pushEnabled: false,
      emailEnabled: true,
    });
    assert.equal(email.error, "email");
    assert.equal(flag(business.userId, "SUPPLY_REQUEST_SUBMITTED", "emailEnabled"), "f");
    const push = await updateNotificationPreference({
      sessionId: business.sessionId,
      membershipId: business.membershipId,
      code: "SUPPLY_REQUEST_SUBMITTED",
      inAppEnabled: true,
      pushEnabled: true,
    });
    assert.equal(push.error, "push");
    assert.equal(flag(business.userId, "SUPPLY_REQUEST_SUBMITTED", "pushEnabled"), "f");
    const optional = await updateNotificationPreference({
      sessionId: business.sessionId,
      membershipId: business.membershipId,
      code: "SUPPLY_REQUEST_SUBMITTED",
      inAppEnabled: false,
      pushEnabled: false,
    });
    assert.equal(optional.outcome, "updated");
    assert.equal(flag(business.userId, "SUPPLY_REQUEST_SUBMITTED", "inAppEnabled"), "f");
    assert.equal(flag(kim.userId, "SUPPLY_REQUEST_SUBMITTED", "inAppEnabled"), "t");
    const enabled = await updateNotificationPreference({
      sessionId: professional.sessionId,
      membershipId: professional.membershipId,
      code: "MESSAGE_RECEIVED",
      inAppEnabled: true,
      pushEnabled: true,
    });
    assert.equal(enabled.outcome, "updated");
    assert.equal(flag(professional.userId, "MESSAGE_RECEIVED", "pushEnabled"), "t");
    assert.equal(flag(professional.userId, "MESSAGE_RECEIVED", "emailEnabled"), "f");
    await withBusinessContext(verifiedBusinessId(business.businessId), (tx) => tx.subscription.update({ where: { businessId: business.businessId }, data: { status: "past_due" } }));
    assert.equal((await updateNotificationPreference({
      sessionId: business.sessionId,
      membershipId: business.membershipId,
      code: "SUPPLY_REQUEST_SUBMITTED",
      inAppEnabled: true,
      pushEnabled: false,
    })).error, "subscription");
    assert.equal(flag(business.userId, "SUPPLY_REQUEST_SUBMITTED", "inAppEnabled"), "f");
  });
});

function flag(userId, code, column) {
  return adminValue(`SELECT p."${column}" FROM "NotificationPreference" p JOIN "NotificationType" t ON t.id = p."notificationTypeId" WHERE p."userId" = '${userId}' AND t.code = '${code}'`);
}
async function openBusiness(label, plan) {
  const email = `qlt153-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({ plan, name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd", businessEmail: `office-${email}`, timezone: "Australia/Adelaide" })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
async function addStaff(businessId, role, name) {
  const email = `qlt153-${role.toLowerCase()}-${randomUUID()}@example.test`;
  const user = await getPrismaClient("app_api").user.create({
    data: { name, email, passwordHash: hashPassword(password), accountStatus: "ACTIVE", emailVerifiedAt: new Date() },
    select: { id: true },
  });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({ data: { userId: user.id, businessId, role }, select: { id: true } });
    await createDefaultNotificationPreferences(tx, user.id, businessId);
    if (role === "CLEANER") await tx.cleanerProfile.create({ data: { businessId, userId: user.id, employmentStatus: "ACTIVE" } });
    return created.id;
  });
  const opened = await signIn({ email, password, membershipId });
  return { userId: user.id, sessionId: opened.sessionId, membershipId };
}
function subscriptionFor(email) {
  const output = adminValue(`SELECT s.id || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" AND r.role = 'BUSINESS_OWNER' WHERE lower(u.email) = lower('${email}')`);
  const [id, businessId] = output.split("|");
  return { id, businessId };
}
function adminValue(sql) {
  return execFileSync("docker", ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql], { encoding: "utf8" }).trim();
}
function adminCleanup() {
  execFileSync("docker", ["exec", "-i", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1"], {
    input: `DO $$ DECLARE ids uuid[]; businesses uuid[]; BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'qlt153-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (SELECT id FROM "Notification" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Notification" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationPreference" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "CleanerProfile" WHERE "businessId" = ANY(businesses);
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
END $$;`, stdio: ["pipe", "pipe", "pipe"] });
}
function readEnvFile(filePath) {
  const values = {};
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[trimmed.slice(0, separator).trim()] = value;
  }
  return values;
}
