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
const { openDirectConversation } = await import("../dist/direct-conversation.js");
const { sendMessage } = await import("../dist/send-message.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'qlt137-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("send a message", { concurrency: 1, timeout: 120000 }, () => {
  it("commits the message, summary, audit, and outbox together", async () => {
    const owner = await openBusiness("owner");
    const kim = await addStaff(owner.businessId, "CLEANER", "Kim Cleaner");
    const pat = await addStaff(owner.businessId, "SUPERVISOR", "Pat Supervisor");
    const opened = await openDirectConversation({ sessionId: owner.sessionId, membershipId: owner.membershipId, colleagueUserId: kim.userId });
    assert.equal((await sendMessage({ sessionId: owner.sessionId, membershipId: owner.membershipId, conversationId: opened.conversationId, messageText: "   " })).error, "text");
    assert.equal(adminValue(`SELECT count(*) FROM "Message" WHERE "conversationId" = '${opened.conversationId}'`), "0");
    assert.equal((await sendMessage({ sessionId: pat.sessionId, membershipId: pat.membershipId, conversationId: opened.conversationId, messageText: "Hello" })).error, "conversation");
    const sent = await sendMessage({ sessionId: owner.sessionId, membershipId: owner.membershipId, conversationId: opened.conversationId, messageText: "  Hello Kim  " });
    assert.equal(sent.outcome, "sent");
    assert.equal(adminValue(`SELECT "messageText" FROM "Message" WHERE id = '${sent.messageId}'`), "Hello Kim");
    assert.equal(adminValue(`SELECT "hasUnseenMessage" FROM "Conversation" WHERE id = '${opened.conversationId}'`), "t");
    assert.equal(adminValue(`SELECT "lastMessageAt" IS NOT NULL FROM "Conversation" WHERE id = '${opened.conversationId}'`), "t");
    assert.equal(adminValue(`SELECT count(*) FROM "AuditEvent" WHERE action = 'MESSAGE_SENT' AND "entityId" = '${sent.messageId}'`), "1");
    assert.equal(adminValue(`SELECT count(*) FROM "OutboxEvent" WHERE "eventType" = 'MESSAGE_SENT' AND "entityId" = '${sent.messageId}'`), "1");
  });
});

async function openBusiness(label) {
  const email = `qlt137-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({ plan: "BASIC", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd", businessEmail: `office-${email}`, timezone: "Australia/Adelaide" })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
async function addStaff(businessId, role, name) {
  const email = `qlt137-${role.toLowerCase()}-${randomUUID()}@example.test`;
  const user = await getPrismaClient("app_api").user.create({
    data: { name, email, passwordHash: hashPassword(password), accountStatus: "ACTIVE", emailVerifiedAt: new Date() },
    select: { id: true },
  });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({ data: { userId: user.id, businessId, role }, select: { id: true } });
    if (role === "SUPERVISOR") await tx.supervisorProfile.create({ data: { businessId, userId: user.id, supervisorStatus: "ACTIVE" } });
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'qlt137-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "MessageRead" WHERE "messageId" IN (SELECT id FROM "Message" WHERE "conversationId" IN (SELECT id FROM "Conversation" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "Message" WHERE "conversationId" IN (SELECT id FROM "Conversation" WHERE "businessId" = ANY(businesses));
    DELETE FROM "ConversationParticipant" WHERE "conversationId" IN (SELECT id FROM "Conversation" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Conversation" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SupervisorProfile" WHERE "businessId" = ANY(businesses);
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
