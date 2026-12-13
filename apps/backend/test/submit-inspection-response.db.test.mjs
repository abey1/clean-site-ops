import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
for (const key of ["APP_ENV", "EMAIL_VERIFICATION_LIFETIME_SECONDS", "INVITATION_LIFETIME_SECONDS", "PASSWORD_RESET_LIFETIME_SECONDS", "STRIPE_SECRET_KEY", "STRIPE_PRICE_BASIC", "STRIPE_PRICE_BUSINESS", "STRIPE_PRICE_PROFESSIONAL", "STRIPE_PORTAL_CONFIGURATION_ID", "AZURITE_ACCOUNT_NAME", "AZURITE_ACCOUNT_KEY", "STORAGE_ACCOUNT_NAME", "STORAGE_CONTAINER", "STORAGE_BLOB_ENDPOINT", "STORAGE_PUBLIC_BLOB_ENDPOINT"]) {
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
const { authoriseResponsePhotograph, submitInspectionResponse } = await import("../dist/submit-inspection-response.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'qlt133-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("submit an inspection response", { concurrency: 1, timeout: 120000 }, () => {
  it("keeps the first response and allows three photographs on the new one", async () => {
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const kim = await addStaff(owner.businessId, "CLEANER", "Kim Cleaner");
    const pat = await addStaff(owner.businessId, "CLEANER", "Pat Cleaner");
    const north = await addSite(owner.businessId, owner.userId, sam.userId, "North Depot", "ND133");
    const item = await addResult(owner.businessId, north.id, sam.userId, kim.userId);
    assert.equal((await submitInspectionResponse({ sessionId: owner.sessionId, membershipId: owner.membershipId, resultId: item.id, responseText: "Mopped" })).error, "forbidden");
    assert.equal((await submitInspectionResponse({ sessionId: pat.sessionId, membershipId: pat.membershipId, resultId: item.id, responseText: "Mopped" })).error, "item");
    assert.equal((await submitInspectionResponse({ sessionId: kim.sessionId, membershipId: kim.membershipId, resultId: item.id, responseText: " " })).error, "response");
    const first = await submitInspectionResponse({ sessionId: kim.sessionId, membershipId: kim.membershipId, resultId: item.id, responseText: "Mopped the floor" });
    assert.equal(first.outcome, "submitted");
    assert.equal((await submitInspectionResponse({ sessionId: kim.sessionId, membershipId: kim.membershipId, resultId: item.id, responseText: "Again" })).error, "item");
    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) => tx.inspectionItemResult.update({ where: { id: item.id }, data: { status: "FURTHER_ATTENTION" } }));
    const second = await submitInspectionResponse({ sessionId: kim.sessionId, membershipId: kim.membershipId, resultId: item.id, responseText: "Mopped it again" });
    assert.equal(second.outcome, "submitted");
    assert.equal(adminValue(`SELECT string_agg("responseText", '|' ORDER BY "respondedAt") FROM "InspectionResponse" WHERE "inspectionItemResultId" = '${item.id}'`), "Mopped the floor|Mopped it again");
    for (let index = 0; index < 3; index += 1) {
      assert.equal((await authoriseResponsePhotograph({ sessionId: kim.sessionId, membershipId: kim.membershipId, responseId: second.responseId })).outcome, "authorised");
    }
    assert.equal((await authoriseResponsePhotograph({ sessionId: kim.sessionId, membershipId: kim.membershipId, responseId: second.responseId })).error, "limit");
    assert.equal(adminValue(`SELECT count(*) FROM "Attachment" WHERE "entityType" = 'InspectionResponse' AND "entityId" = '${second.responseId}'`), "3");
  });
});

async function addResult(businessId, siteId, supervisorId, cleanerId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const template = await tx.inspectionTemplate.create({
      data: { templateName: "Daily clean", isActive: true, siteId, versionNumber: 1, createdByUserId: supervisorId, items: { create: [{ itemLabel: "Floors are dry", sortOrder: 1 }] } },
      select: { id: true, items: { select: { id: true } } },
    });
    const label = await tx.qRLabel.create({ data: { siteId, labelNumber: 1, locationDescription: "North Depot", labelStatus: "ACTIVE", tokenHash: randomUUID(), keyVersion: 1 }, select: { id: true } });
    const inspection = await tx.inspection.create({
      data: { siteId, templateId: template.id, supervisorId, qrLabelId: label.id, scannedAt: new Date(), startedAt: new Date(), submittedAt: new Date(), status: "SUBMITTED" },
      select: { id: true },
    });
    return tx.inspectionItemResult.create({
      data: { inspectionId: inspection.id, templateItemId: template.items[0].id, outcome: "NEEDS_ATTENTION", status: "OPEN", responsibleCleanerId: cleanerId },
      select: { id: true },
    });
  });
}
async function addSite(businessId, createdByUserId, supervisorId, siteName, siteCode) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) => tx.site.create({
    data: { businessId, siteCode, siteName, addressLine1: "10 North Street", suburb: "Adelaide", state: "SA", postcode: "5000", country: "Australia", timezone: "Australia/Adelaide", status: "ACTIVE", supervisorId, createdByUserId },
    select: { id: true },
  }));
}
async function openBusiness(label) {
  const email = `qlt133-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({ plan: "BASIC", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd", businessEmail: `office-${email}`, timezone: "Australia/Adelaide" })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
async function addStaff(businessId, role, name) {
  const email = `qlt133-${role.toLowerCase()}-${randomUUID()}@example.test`;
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'qlt133-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Attachment" WHERE "businessId" = ANY(businesses);
    DELETE FROM "InspectionResponse" WHERE "inspectionItemResultId" IN (SELECT id FROM "InspectionItemResult" WHERE "inspectionId" IN (SELECT id FROM "Inspection" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses))));
    DELETE FROM "InspectionItemResult" WHERE "inspectionId" IN (SELECT id FROM "Inspection" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "Inspection" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "InspectionTemplateItem" WHERE "templateId" IN (SELECT id FROM "InspectionTemplate" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "InspectionTemplate" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "QRLabel" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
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
