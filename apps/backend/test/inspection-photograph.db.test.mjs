import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
for (const key of ["APP_ENV", "EMAIL_VERIFICATION_LIFETIME_SECONDS", "INVITATION_LIFETIME_SECONDS", "PASSWORD_RESET_LIFETIME_SECONDS", "STRIPE_SECRET_KEY", "STRIPE_PRICE_BASIC", "STRIPE_PRICE_BUSINESS", "STRIPE_PRICE_PROFESSIONAL", "STRIPE_PORTAL_CONFIGURATION_ID", "AZURITE_ACCOUNT_NAME", "AZURITE_ACCOUNT_KEY", "STORAGE_ACCOUNT_NAME", "STORAGE_CONTAINER", "STORAGE_BLOB_ENDPOINT", "STORAGE_PUBLIC_BLOB_ENDPOINT", "UPLOAD_TOKEN_SIGNING_KEY"]) {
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
const { authoriseInspectionPhotograph, listSavedInspections, markInspectionPhotographReady } = await import("../dist/inspection-photograph.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'qlt131-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("inspection photographs", { concurrency: 1, timeout: 120000 }, () => {
  it("allows three photographs on a saved inspection and rejects a fourth", async () => {
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const pat = await addStaff(owner.businessId, "SUPERVISOR", "Pat Supervisor");
    const north = await addSite(owner.businessId, owner.userId, sam.userId, "North Depot", "ND131");
    const parent = await addTemplate(owner.businessId, north.id, sam.userId);
    const saved = await addInspection(owner.businessId, north.id, sam.userId, parent, "SUBMITTED");
    const open = await addInspection(owner.businessId, north.id, sam.userId, parent, "IN_PROGRESS");
    const listed = await listSavedInspections({ sessionId: sam.sessionId, membershipId: sam.membershipId });
    assert.equal(listed.outcome, "listed");
    assert.deepEqual(listed.inspections.map((row) => row.inspectionId), [saved.id]);
    assert.equal((await authoriseInspectionPhotograph({ sessionId: owner.sessionId, membershipId: owner.membershipId, inspectionId: saved.id })).error, "forbidden");
    assert.equal((await authoriseInspectionPhotograph({ sessionId: pat.sessionId, membershipId: pat.membershipId, inspectionId: saved.id })).error, "inspection");
    assert.equal((await authoriseInspectionPhotograph({ sessionId: sam.sessionId, membershipId: sam.membershipId, inspectionId: open.id })).error, "inspection");
    const first = await authoriseInspectionPhotograph({ sessionId: sam.sessionId, membershipId: sam.membershipId, inspectionId: saved.id });
    const second = await authoriseInspectionPhotograph({ sessionId: sam.sessionId, membershipId: sam.membershipId, inspectionId: saved.id });
    const third = await authoriseInspectionPhotograph({ sessionId: sam.sessionId, membershipId: sam.membershipId, inspectionId: saved.id });
    assert.equal(first.outcome, "authorised");
    assert.equal(second.outcome, "authorised");
    assert.equal(third.outcome, "authorised");
    assert.equal(typeof first.uploadUrl, "string");
    const retried = await authoriseInspectionPhotograph({ sessionId: sam.sessionId, membershipId: sam.membershipId, inspectionId: saved.id, attachmentId: first.attachmentId });
    assert.equal(retried.attachmentId, first.attachmentId);
    assert.equal((await authoriseInspectionPhotograph({ sessionId: sam.sessionId, membershipId: sam.membershipId, inspectionId: saved.id })).error, "limit");
    assert.equal(adminValue(`SELECT count(*) FROM "Attachment" WHERE "entityType" = 'Inspection' AND "entityId" = '${saved.id}'`), "3");
    assert.equal((await markInspectionPhotographReady({ sessionId: sam.sessionId, membershipId: sam.membershipId, inspectionId: saved.id, attachmentId: first.attachmentId })).outcome, "queued");
    assert.equal(adminValue(`SELECT status FROM "Attachment" WHERE id = '${first.attachmentId}'`), "PROCESSING");
  });
});

async function addTemplate(businessId, siteId, supervisorId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const template = await tx.inspectionTemplate.create({
      data: {
        templateName: "Daily clean", isActive: true, siteId, versionNumber: 1, createdByUserId: supervisorId,
        items: { create: [{ itemLabel: "Floors are dry", sortOrder: 1 }] },
      },
      select: { id: true, items: { select: { id: true } } },
    });
    const label = await tx.qRLabel.create({
      data: { siteId, labelNumber: 1, locationDescription: "North Depot", labelStatus: "ACTIVE", tokenHash: randomUUID(), keyVersion: 1 },
      select: { id: true },
    });
    return { templateId: template.id, itemId: template.items[0].id, labelId: label.id };
  });
}
async function addInspection(businessId, siteId, supervisorId, parent, status) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const inspection = await tx.inspection.create({
      data: {
        siteId, templateId: parent.templateId, supervisorId, qrLabelId: parent.labelId,
        scannedAt: new Date(), startedAt: new Date(), submittedAt: status === "SUBMITTED" ? new Date() : null, status,
      },
      select: { id: true },
    });
    if (status === "SUBMITTED") {
      await tx.inspectionItemResult.create({
        data: { inspectionId: inspection.id, templateItemId: parent.itemId, outcome: "PASS", status: "OPEN" },
      });
    }
    return inspection;
  });
}
async function addSite(businessId, createdByUserId, supervisorId, siteName, siteCode) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) => tx.site.create({
    data: {
      businessId, siteCode, siteName, addressLine1: "10 North Street", suburb: "Adelaide", state: "SA",
      postcode: "5000", country: "Australia", timezone: "Australia/Adelaide", status: "ACTIVE", supervisorId, createdByUserId,
    },
    select: { id: true },
  }));
}
async function openBusiness(label) {
  const email = `qlt131-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({
    plan: "BASIC", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd",
    businessEmail: `office-${email}`, timezone: "Australia/Adelaide",
  })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
async function addStaff(businessId, role, name) {
  const email = `qlt131-${role.toLowerCase()}-${randomUUID()}@example.test`;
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'qlt131-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Attachment" WHERE "businessId" = ANY(businesses);
    DELETE FROM "InspectionItemResult" WHERE "inspectionId" IN (SELECT id FROM "Inspection" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "Inspection" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "InspectionTemplateItem" WHERE "templateId" IN (SELECT id FROM "InspectionTemplate" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "InspectionTemplate" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "QRLabel" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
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
END $$;`,
    stdio: ["pipe", "pipe", "pipe"],
  });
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
