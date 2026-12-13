import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const fileValues = readEnvFile(resolve(root, ".env"));
const rolePassword = {
  app_api: fileValues.POSTGRES_API_PASSWORD || "",
  app_worker: fileValues.POSTGRES_WORKER_PASSWORD || "",
};
useRole("app_api");
for (const key of ["STRIPE_SECRET_KEY", "STRIPE_PRICE_BASIC", "STRIPE_PRICE_BUSINESS", "STRIPE_PRICE_PROFESSIONAL", "STRIPE_PORTAL_CONFIGURATION_ID"]) {
  if (fileValues[key] !== undefined) process.env[key] = fileValues[key];
}

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { createDefaultNotificationPreferences } = await import("../../backend/dist/notification-catalogue.js");
const { enqueueOutboxEvent } = await import("../../backend/dist/outbox-event.js");
const { hashPassword } = await import("../../backend/dist/password.js");
const { openDirectConversation } = await import("../../backend/dist/direct-conversation.js");
const { registerOwner } = await import("../../backend/dist/register-owner.js");
const { sendMessage } = await import("../../backend/dist/send-message.js");
const { signIn } = await import("../../backend/dist/sign-in.js");
const { publishCommittedOutbox } = await import("../dist/outbox-publisher.js");
const { createEventNotifications } = await import("../dist/create-notification.js");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'qlt148-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("create a notification", { concurrency: 1, timeout: 120000 }, () => {
  it("creates one notification per eligible recipient and does not send email", async () => {
    const professional = await openBusiness("pro", "PROFESSIONAL");
    const basic = await openBusiness("basic", "BASIC");
    const kim = await addStaff(professional.businessId, "CLEANER", "Kim Cleaner");
    const retired = await addStaff(professional.businessId, "CLEANER", "Retired Cleaner");
    await withBusinessContext(verifiedBusinessId(professional.businessId), (tx) =>
      tx.userRole.update({ where: { id: retired.membershipId }, data: { deactivatedAt: new Date() } }),
    );
    await withBusinessContext(verifiedBusinessId(professional.businessId), (tx) =>
      tx.notificationPreference.updateMany({
        where: { userId: kim.userId, businessId: professional.businessId, notificationType: { code: "MESSAGE_RECEIVED" } },
        data: { pushEnabled: true },
      }),
    );
    const opened = await openDirectConversation({ sessionId: professional.sessionId, membershipId: professional.membershipId, colleagueUserId: kim.userId });
    const sent = await sendMessage({ sessionId: professional.sessionId, membershipId: professional.membershipId, conversationId: opened.conversationId, messageText: "Hello Kim" });
    const messageEvent = adminValue(`SELECT id FROM "OutboxEvent" WHERE "deduplicationKey" = 'message-sent:${sent.messageId}'`);
    const requiredEvent = await enqueue(basic, "PUBLIC_REPORT_RECEIVED", "PublicReport", [basic.userId]);
    const optionalEvent = await enqueue(basic, "SUPPLY_REQUEST_SUBMITTED", "SupplyRequest", [basic.userId]);
    const centreEvent = await enqueue(professional, "SUPPLY_REQUEST_SUBMITTED", "SupplyRequest", [professional.userId, retired.userId]);
    await closePrismaClients();
    useRole("app_worker");
    assert.equal((await publishCommittedOutbox({ eventId: messageEvent, businessId: professional.businessId })).outcome, "published");
    assert.equal((await publishCommittedOutbox(requiredEvent)).outcome, "published");
    assert.equal((await publishCommittedOutbox(optionalEvent)).outcome, "published");
    assert.equal((await publishCommittedOutbox(centreEvent)).outcome, "published");
    const message = await createEventNotifications({ eventId: messageEvent, businessId: professional.businessId });
    assert.equal(message.created, 1);
    assert.equal(adminValue(`SELECT count(*) FROM "Notification" n JOIN "NotificationType" t ON t.id = n."notificationTypeId" WHERE n."recipientUserId" = '${kim.userId}' AND t.code = 'MESSAGE_RECEIVED'`), "1");
    assert.equal(adminValue(`SELECT count(*) FROM "Notification" n JOIN "NotificationType" t ON t.id = n."notificationTypeId" WHERE n."recipientUserId" = '${professional.userId}' AND t.code = 'MESSAGE_RECEIVED'`), "0");
    assert.equal(adminValue(`SELECT count(*) FROM "NotificationDelivery" d JOIN "Notification" n ON n.id = d."notificationId" WHERE n."recipientUserId" = '${kim.userId}' AND d.channel = 'PUSH'`), "1");
    assert.equal(adminValue(`SELECT count(*) FROM "NotificationDelivery" d JOIN "Notification" n ON n.id = d."notificationId" WHERE n."businessId" IN ('${professional.businessId}', '${basic.businessId}') AND d.channel = 'EMAIL'`), "0");
    const required = await createEventNotifications(requiredEvent);
    assert.equal(required.created, 1);
    assert.equal(adminValue(`SELECT count(*) FROM "Notification" n JOIN "NotificationType" t ON t.id = n."notificationTypeId" WHERE n."businessId" = '${basic.businessId}' AND t.code = 'PUBLIC_REPORT_RECEIVED'`), "1");
    const optional = await createEventNotifications(optionalEvent);
    assert.equal(optional.created, 0);
    const centre = await createEventNotifications(centreEvent);
    assert.equal(centre.created, 1);
    assert.equal(adminValue(`SELECT count(*) FROM "Notification" WHERE "recipientUserId" = '${retired.userId}'`), "0");
    const again = await createEventNotifications({ eventId: messageEvent, businessId: professional.businessId });
    assert.equal(again.outcome, "already-processed");
    assert.equal(adminValue(`SELECT count(*) FROM "Notification" n JOIN "NotificationType" t ON t.id = n."notificationTypeId" WHERE n."recipientUserId" = '${kim.userId}' AND t.code = 'MESSAGE_RECEIVED'`), "1");
  });
});

async function enqueue(business, eventType, entityType, recipientUserIds) {
  return withBusinessContext(verifiedBusinessId(business.businessId), (tx) =>
    enqueueOutboxEvent(tx, {
      businessId: business.businessId,
      eventType,
      entityType,
      entityId: randomUUID(),
      deduplicationKey: `${eventType.toLowerCase()}:${randomUUID()}`,
      payload: { recipientUserIds },
    }),
  );
}
async function openBusiness(label, plan) {
  const email = `qlt148-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({ plan, name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd", businessEmail: `office-${email}`, timezone: "Australia/Adelaide" })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
async function addStaff(businessId, role, name) {
  const email = `qlt148-${role.toLowerCase()}-${randomUUID()}@example.test`;
  const user = await getPrismaClient("app_api").user.create({
    data: { name, email, passwordHash: hashPassword(password), accountStatus: "ACTIVE", emailVerifiedAt: new Date() },
    select: { id: true },
  });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({ data: { userId: user.id, businessId, role }, select: { id: true } });
    if (role === "CLEANER") await tx.cleanerProfile.create({ data: { businessId, userId: user.id, employmentStatus: "ACTIVE" } });
    await createDefaultNotificationPreferences(tx, user.id, businessId);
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
function useRole(role) {
  process.env.APP_ENV = "development";
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = rolePassword[role] || "";
  process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "86400";
  process.env.INVITATION_LIFETIME_SECONDS = "604800";
  delete process.env.DATABASE_URL;
}
function adminValue(sql) {
  return execFileSync("docker", ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql], { encoding: "utf8" }).trim();
}
function adminCleanup() {
  execFileSync("docker", ["exec", "-i", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1"], {
    input: `DO $$ DECLARE ids uuid[]; businesses uuid[]; BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'qlt148-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "ProcessedEvent" WHERE "eventId" IN (SELECT id FROM "OutboxEvent" WHERE "businessId" = ANY(businesses));
    DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (SELECT id FROM "Notification" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Notification" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationPreference" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "MessageRead" WHERE "messageId" IN (SELECT id FROM "Message" WHERE "conversationId" IN (SELECT id FROM "Conversation" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "Message" WHERE "conversationId" IN (SELECT id FROM "Conversation" WHERE "businessId" = ANY(businesses));
    DELETE FROM "ConversationParticipant" WHERE "conversationId" IN (SELECT id FROM "Conversation" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Conversation" WHERE "businessId" = ANY(businesses);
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
