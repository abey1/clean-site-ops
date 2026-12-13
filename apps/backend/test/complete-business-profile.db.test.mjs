import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
for (const key of ["APP_ENV", "EMAIL_VERIFICATION_LIFETIME_SECONDS", "INVITATION_LIFETIME_SECONDS", "PASSWORD_RESET_LIFETIME_SECONDS", "STRIPE_SECRET_KEY", "STRIPE_PRICE_BASIC", "STRIPE_PRICE_BUSINESS", "STRIPE_PRICE_PROFESSIONAL", "STRIPE_PORTAL_CONFIGURATION_ID", "AZURITE_ACCOUNT_NAME", "AZURITE_ACCOUNT_KEY", "STORAGE_ACCOUNT_NAME", "STORAGE_CONTAINER", "STORAGE_BLOB_ENDPOINT", "STORAGE_PUBLIC_BLOB_ENDPOINT", "UPLOAD_AUTHORISATION_SECONDS"]) {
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
const { authoriseBusinessLogo, saveBusinessProfile } = await import("../dist/complete-business-profile.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'qlt156-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("complete the business profile", { concurrency: 1, timeout: 120000 }, () => {
  it("saves optional details and one logo while billing is inactive", async () => {
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) => tx.subscription.update({ where: { businessId: owner.businessId }, data: { status: "past_due" } }));
    const saved = await saveBusinessProfile({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      tradingName: "Ada Cleaning",
      businessPhone: "0881234567",
      addressLine1: "10 King William Street",
      addressLine2: null,
      suburb: "Adelaide",
      state: "SA",
      postcode: "5000",
      country: "Australia",
    });
    assert.equal(saved.outcome, "saved");
    assert.equal(saved.profile.tradingName, "Ada Cleaning");
    assert.equal(saved.profile.logo, "none");
    assert.equal(adminValue(`SELECT "legalName" FROM "Business" WHERE id = '${owner.businessId}'`), "Ada Cleaning Pty Ltd");
    assert.equal((await saveBusinessProfile({
      sessionId: sam.sessionId,
      membershipId: sam.membershipId,
      tradingName: "Other",
      businessPhone: null,
      addressLine1: null,
      addressLine2: null,
      suburb: null,
      state: null,
      postcode: null,
      country: null,
    })).error, "forbidden");
    const first = withoutUrl(await authoriseBusinessLogo({ sessionId: owner.sessionId, membershipId: owner.membershipId }));
    assert.equal(first.outcome, "authorised");
    const second = withoutUrl(await authoriseBusinessLogo({ sessionId: owner.sessionId, membershipId: owner.membershipId }));
    assert.equal(second.outcome, "authorised");
    assert.equal(second.attachmentId, first.attachmentId);
    assert.equal(adminValue(`SELECT "logoFileId" FROM "Business" WHERE id = '${owner.businessId}'`), first.attachmentId);
    assert.equal(adminValue(`SELECT count(*) FROM "Attachment" WHERE "businessId" = '${owner.businessId}' AND "entityType" = 'Business'`), "1");
    assert.equal((await authoriseBusinessLogo({ sessionId: sam.sessionId, membershipId: sam.membershipId })).error, "forbidden");
  });
});

function withoutUrl(result) {
  if (result !== null && typeof result === "object" && "uploadUrl" in result) {
    const { uploadUrl: _hidden, ...rest } = result;
    return rest;
  }
  return result;
}
async function openBusiness(label) {
  const email = `qlt156-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({ plan: "BUSINESS", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd", businessEmail: `office-${email}`, timezone: "Australia/Adelaide" })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
async function addStaff(businessId, role, name) {
  const email = `qlt156-${role.toLowerCase()}-${randomUUID()}@example.test`;
  const user = await getPrismaClient("app_api").user.create({
    data: { name, email, passwordHash: hashPassword(password), accountStatus: "ACTIVE", emailVerifiedAt: new Date() },
    select: { id: true },
  });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({ data: { userId: user.id, businessId, role }, select: { id: true } });
    if (role === "SUPERVISOR") await tx.supervisorProfile.create({ data: { businessId, userId: user.id, supervisorStatus: "ACTIVE" } });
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'qlt156-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    UPDATE "Business" SET "logoFileId" = NULL WHERE id = ANY(businesses);
    DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (SELECT id FROM "Notification" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Notification" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationPreference" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Attachment" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SupervisorProfile" WHERE "businessId" = ANY(businesses);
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
