import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const fileValues = readEnvFile(resolve(root, ".env"));
const rolePassword = { app_api: fileValues.POSTGRES_API_PASSWORD || "", app_worker: fileValues.POSTGRES_WORKER_PASSWORD || "" };
useRole("app_api");
for (const key of ["STRIPE_SECRET_KEY", "STRIPE_PRICE_BASIC", "STRIPE_PRICE_BUSINESS", "STRIPE_PRICE_PROFESSIONAL", "STRIPE_PORTAL_CONFIGURATION_ID"]) {
  if (fileValues[key] !== undefined) process.env[key] = fileValues[key];
}

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { registerOwner } = await import("../../backend/dist/register-owner.js");
const { signIn } = await import("../../backend/dist/sign-in.js");
const { updateNotificationPreference } = await import("../../backend/dist/notification-preferences.js");
const { deliverPushNotifications, resetPushSender, setPushSender } = await import("../dist/deliver-push.js");
const { RETRY_ERROR } = await import("../dist/retry-schedule.js");
const { retryDelayMs } = await import("../dist/retry-schedule.js");
const password = "correct-horse";

after(async () => {
  resetPushSender();
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'qlt155-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("notification delivery retry", { concurrency: 1, timeout: 120000 }, () => {
  it("waits between attempts and keeps the sixth failure for review", async () => {
    const professional = await openBusiness("professional", "PROFESSIONAL");
    assert.equal((await updateNotificationPreference({
      sessionId: professional.sessionId,
      membershipId: professional.membershipId,
      code: "MESSAGE_RECEIVED",
      inAppEnabled: true,
      pushEnabled: true,
    })).outcome, "updated");
    const failed = await queuePush(professional);
    const basic = await openBusiness("basic", "BASIC");
    const held = await queuePush(basic, { forcePush: true, attemptCount: 1 });
    await closePrismaClients();
    useRole("app_worker");
    setPushSender(async () => "retry");
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      if (attempt > 1) {
        const early = new Date(dueAt(failed.deliveryId, attempt - 1).getTime() - 1000);
        assert.equal((await deliverPushNotifications({ businessId: professional.businessId, now: early })).delivered, 0);
        assert.equal(adminValue(`SELECT "attemptCount" FROM "NotificationDelivery" WHERE id = '${failed.deliveryId}'`), String(attempt - 1));
      }
      const when = attempt === 1 ? new Date() : dueAt(failed.deliveryId, attempt - 1);
      assert.equal((await deliverPushNotifications({ businessId: professional.businessId, now: when })).delivered, 0);
      assert.equal(adminValue(`SELECT "attemptCount" FROM "NotificationDelivery" WHERE id = '${failed.deliveryId}'`), String(attempt));
    }
    assert.equal(adminValue(`SELECT "deliveryStatus" FROM "NotificationDelivery" WHERE id = '${failed.deliveryId}'`), "FAILED");
    assert.equal(adminValue(`SELECT "lastError" FROM "NotificationDelivery" WHERE id = '${failed.deliveryId}'`), RETRY_ERROR);
    assert.equal(adminValue(`SELECT "sentAt" IS NULL FROM "NotificationDelivery" WHERE id = '${failed.deliveryId}'`), "t");
    assert.equal((await deliverPushNotifications({ businessId: professional.businessId, now: new Date(dueAt(failed.deliveryId, 6).getTime() + 86_400_000) })).delivered, 0);
    assert.equal(adminValue(`SELECT "attemptCount" || '|' || "deliveryStatus" FROM "NotificationDelivery" WHERE id = '${failed.deliveryId}'`), "6|FAILED");
    assert.equal((await deliverPushNotifications({ businessId: basic.businessId, now: new Date(dueAt(held.deliveryId, 1).getTime() + 86_400_000) })).delivered, 0);
    assert.equal(adminValue(`SELECT "attemptCount" || '|' || "deliveryStatus" FROM "NotificationDelivery" WHERE id = '${held.deliveryId}'`), "1|PENDING");
    const recovered = await queuePush(professional);
    await closePrismaClients();
    useRole("app_worker");
    setPushSender(async () => "retry");
    assert.equal((await deliverPushNotifications({ businessId: professional.businessId })).delivered, 0);
    setPushSender(async () => "accepted");
    const early = new Date(dueAt(recovered.deliveryId, 1).getTime() - 1000);
    assert.equal((await deliverPushNotifications({ businessId: professional.businessId, now: early })).delivered, 0);
    assert.equal((await deliverPushNotifications({ businessId: professional.businessId, now: dueAt(recovered.deliveryId, 1) })).delivered, 1);
    assert.equal(adminValue(`SELECT "deliveryStatus" FROM "NotificationDelivery" WHERE id = '${recovered.deliveryId}'`), "ACCEPTED");
    assert.equal(adminValue(`SELECT "lastError" IS NULL FROM "NotificationDelivery" WHERE id = '${recovered.deliveryId}'`), "t");
    assert.equal(adminValue(`SELECT "readAt" IS NULL FROM "Notification" WHERE id = '${recovered.notificationId}'`), "t");
    assert.equal(adminValue(`SELECT count(*) FROM "NotificationDelivery" d JOIN "Notification" n ON n.id = d."notificationId" WHERE n."businessId" = '${professional.businessId}' AND d.channel = 'EMAIL'`), "0");
  });
});

function dueAt(deliveryId, attemptCount) {
  const stamp = Number(adminValue(`SELECT extract(epoch from "updatedAt") FROM "NotificationDelivery" WHERE id = '${deliveryId}'`));
  return new Date(stamp * 1000 + retryDelayMs(attemptCount, () => 0));
}
async function queuePush(owner, options = {}) {
  useRole("app_api");
  await closePrismaClients();
  if (options.forcePush) {
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) => tx.notificationPreference.updateMany({
      where: { userId: owner.userId, businessId: owner.businessId, notificationType: { code: "MESSAGE_RECEIVED" } },
      data: { pushEnabled: true },
    }));
  }
  const type = await getPrismaClient("app_api").notificationType.findUnique({ where: { code: "MESSAGE_RECEIVED" }, select: { id: true } });
  return withBusinessContext(verifiedBusinessId(owner.businessId), async (tx) => {
    const notification = await tx.notification.create({
      data: { businessId: owner.businessId, notificationTypeId: type.id, recipientUserId: owner.userId, title: "A message was received", message: "A new message is waiting." },
      select: { id: true },
    });
    const delivery = await tx.notificationDelivery.create({
      data: { notificationId: notification.id, channel: "PUSH", deliveryStatus: "PENDING", attemptCount: options.attemptCount ?? 0, lastError: options.attemptCount ? RETRY_ERROR : null },
      select: { id: true },
    });
    await tx.pushSubscription.create({ data: { userId: owner.userId, endpoint: `https://push.example.test/${randomUUID()}` } });
    return { notificationId: notification.id, deliveryId: delivery.id };
  });
}
async function openBusiness(label, plan) {
  useRole("app_api");
  await closePrismaClients();
  const email = `qlt155-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({ plan, name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd", businessEmail: `office-${email}`, timezone: "Australia/Adelaide" })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
function subscriptionFor(email) {
  const output = adminValue(`SELECT s.id || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" AND r.role = 'BUSINESS_OWNER' WHERE lower(u.email) = lower('${email}')`);
  const [id, businessId] = output.split("|");
  return { id, businessId };
}
function useRole(role) {
  process.env.APP_ENV = "development";
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = rolePassword[role] || "";
  process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "86400";
  process.env.INVITATION_LIFETIME_SECONDS = "604800";
  process.env.PASSWORD_RESET_LIFETIME_SECONDS = "3600";
  delete process.env.DATABASE_URL;
}
function adminValue(sql) {
  return execFileSync("docker", ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql], { encoding: "utf8" }).trim();
}
function adminCleanup() {
  execFileSync("docker", ["exec", "-i", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1"], {
    input: `DO $$ DECLARE ids uuid[]; businesses uuid[]; BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'qlt155-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (SELECT id FROM "Notification" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Notification" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationPreference" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "UserRole" WHERE "businessId" = ANY(businesses);
    DELETE FROM "BusinessOwnerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Subscription" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Business" WHERE id = ANY(businesses);
  END IF;
  DELETE FROM "NotificationDelivery" WHERE "pushSubscriptionId" IN (SELECT id FROM "PushSubscription" WHERE "userId" = ANY(ids));
  DELETE FROM "PushSubscription" WHERE "userId" = ANY(ids);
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
