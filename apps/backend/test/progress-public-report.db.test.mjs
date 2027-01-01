import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
for (const key of [
  "APP_ENV", "ATTACHMENT_MAX_BYTES", "IMAGE_MAX_DECODED_PIXELS", "INVITATION_LIFETIME_SECONDS",
  "EMAIL_VERIFICATION_LIFETIME_SECONDS", "PASSWORD_RESET_LIFETIME_SECONDS", "PHOTO_MAX_ATTACHMENTS",
  "IMAGE_OUTPUT_MAX_EDGE_PX", "IMAGE_OUTPUT_WEBP_QUALITY_PERCENT", "IMAGE_OUTPUT_WEBP_RETRY_QUALITY_PERCENT",
  "UPLOAD_AUTHORISATION_SECONDS", "DOWNLOAD_AUTHORISATION_SECONDS", "STRIPE_SECRET_KEY", "STRIPE_PRICE_BASIC",
  "STRIPE_PRICE_BUSINESS", "STRIPE_PRICE_PROFESSIONAL", "STRIPE_PORTAL_CONFIGURATION_ID",
  "AZURITE_ACCOUNT_NAME", "AZURITE_ACCOUNT_KEY", "STORAGE_ACCOUNT_NAME", "STORAGE_CONTAINER",
  "STORAGE_BLOB_ENDPOINT", "STORAGE_PUBLIC_BLOB_ENDPOINT",
]) {
  if (fileValues[key] !== undefined) process.env[key] = fileValues[key];
}
process.env.APP_ENV = "development";
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
process.env.API_DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
process.env.WORKER_DB_PASSWORD = fileValues.POSTGRES_WORKER_PASSWORD || "";
process.env.PUBLIC_REPORT_DB_PASSWORD = fileValues.POSTGRES_PUBLIC_REPORT_PASSWORD || "";
delete process.env.DATABASE_URL;

const started = new Date("2020-01-01T00:00:00.000Z");
const { closePrismaClients, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { assignPublicReport } = await import("../dist/assign-public-report.js");
const { decidePublicReport } = await import("../dist/decide-public-report.js");
const { finaliseAttachment } = await import("../dist/finalise-attachment.js");
const { hashPassword } = await import("../dist/password.js");
const { authoriseReportPhotograph } = await import("../dist/private-attachment.js");
const { listAssignedReports, startAssignedReport } = await import("../dist/progress-public-report.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { registerSiteQr } = await import("../dist/register-site-qr.js");
const { resetPublicReportRateLimit } = await import("../dist/public-report-rate-limit.js");
const { signIn } = await import("../dist/sign-in.js");
const { submitPublicReport } = await import("../dist/submit-public-report.js");
const { getPrismaClient } = await import("@cleaning-platform/database");

const password = "correct-horse";
const webp = await sharp({ create: { width: 2, height: 2, channels: 3, background: { r: 1, g: 2, b: 3 } } }).webp().toBuffer();

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'prog112-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("cleaner report progress", { concurrency: 1, timeout: 120000 }, () => {
  it("lets the assigned cleaner start work and add photographs", async () => {
    resetPublicReportRateLimit();
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const casey = await addStaff(owner.businessId, "CLEANER", "Casey Cleaner");
    const other = await addStaff(owner.businessId, "CLEANER", "Other Cleaner");
    const site = await addSite(owner.businessId, owner.userId, sam.userId);
    await addAssignment(owner.businessId, site.id, casey.userId, owner.userId);
    const label = await registerSiteQr({ sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: site.id });
    const reportId = (await submitPublicReport({
      token: label.token, reportType: "CLEANING_ATTENTION", description: "prog112 lobby", clientAddress: "203.0.113.120",
    })).reportId;
    assert.equal((await assignPublicReport({
      sessionId: sam.sessionId, membershipId: sam.membershipId, reportId, cleanerUserId: casey.userId,
    })).outcome, "assigned");

    assert.equal((await startAssignedReport({
      sessionId: owner.sessionId, membershipId: owner.membershipId, reportId, notes: "Owner notes",
    })).error, "forbidden");
    assert.equal((await startAssignedReport({
      sessionId: casey.sessionId, membershipId: casey.membershipId, reportId, notes: "x".repeat(2001),
    })).error, "notes");
    assert.equal(reportStatus(reportId), "RECEIVED");
    const startedWork = await startAssignedReport({
      sessionId: casey.sessionId, membershipId: casey.membershipId, reportId, notes: "Wiped the lobby glass",
    });
    assert.equal(startedWork.outcome, "started");
    assert.equal(reportStatus(reportId), "IN_PROGRESS");
    assert.equal(adminValue(`SELECT "resolutionNotes" FROM "PublicReport" WHERE id = '${reportId}'`), "Wiped the lobby glass");
    assert.equal(adminValue(`SELECT count(*) FROM "AuditEvent" WHERE "entityId" = '${reportId}' AND action = 'PUBLIC_REPORT_STARTED'`), "1");
    assert.equal((await decidePublicReport({
      sessionId: casey.sessionId, membershipId: casey.membershipId, reportId, decision: "dismiss", dismissalReason: "Not ours",
    })).error, "forbidden");
    assert.equal(reportStatus(reportId), "IN_PROGRESS");
    await startAssignedReport({ sessionId: casey.sessionId, membershipId: casey.membershipId, reportId, notes: "Wiped the lobby glass" });
    assert.equal(adminValue(`SELECT count(*) FROM "AuditEvent" WHERE "entityId" = '${reportId}' AND action = 'PUBLIC_REPORT_STARTED'`), "1");
    assert.equal((await startAssignedReport({
      sessionId: other.sessionId, membershipId: other.membershipId, reportId, notes: "No",
    })).error, "report");
    const listed = await listAssignedReports({ sessionId: casey.sessionId, membershipId: casey.membershipId });
    assert.equal(listed.reports.some((report) => report.reportId === reportId && report.notes === "Wiped the lobby glass" && typeof report.siteId === "string"), true);
    assert.equal((await listAssignedReports({ sessionId: other.sessionId, membershipId: other.membershipId })).reports.length, 0);

    let token = { sessionId: casey.sessionId, membershipId: casey.membershipId, reportId };
    for (let index = 0; index < 3; index += 1) {
      const authorised = await authoriseReportPhotograph(token);
      assert.equal(authorised.outcome, "authorised");
      assert.equal((await fetch(authorised.uploadUrl, { method: "PUT", headers: { "x-ms-blob-type": "BlockBlob" }, body: webp })).status, 201);
      await asWorker();
      assert.equal((await finaliseAttachment({ businessId: owner.businessId, attachmentId: authorised.attachmentId })).outcome, "available");
      await asApi();
    }
    assert.equal((await authoriseReportPhotograph(token)).error, "limit");
    assert.equal(adminValue(`SELECT count(*) FROM "Attachment" WHERE "entityId" = '${reportId}' AND "uploadedByUserId" IS NULL`), "0");
    assert.equal(adminValue(`SELECT count(*) FROM "Attachment" WHERE "entityId" = '${reportId}' AND "uploadedByUserId" = '${casey.userId}'`), "3");
  });
});

function reportStatus(reportId) {
  return adminValue(`SELECT status FROM "PublicReport" WHERE id = '${reportId}'`);
}
async function asWorker() {
  process.env.DB_USER = "app_worker";
  process.env.DB_PASSWORD = fileValues.POSTGRES_WORKER_PASSWORD || "";
  await closePrismaClients();
}
async function asApi() {
  process.env.DB_USER = "app_api";
  process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
  await closePrismaClients();
}
async function openBusiness(label) {
  const email = `prog112-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({
    plan: "BASIC", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd",
    businessEmail: `office-${email}`, timezone: "Australia/Adelaide",
  })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({
    where: { id: stored.id }, data: { status: "active" },
  }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
async function addStaff(businessId, role, name) {
  const email = `prog112-${role.toLowerCase()}-${randomUUID()}@example.test`;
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
function addSite(businessId, createdByUserId, supervisorId) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) => tx.site.create({
    data: {
      businessId, siteCode: "ND-112", siteName: "North Depot", addressLine1: "10 North Street", suburb: "Adelaide",
      state: "SA", postcode: "5000", country: "Australia", timezone: "Australia/Adelaide", status: "ACTIVE",
      supervisorId, createdByUserId,
    },
    select: { id: true },
  }));
}
function addAssignment(businessId, siteId, cleanerUserId, createdByUserId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const schedule = await tx.shiftSchedule.create({
      data: { siteId, shiftName: "Morning", expectedDurationMinutes: 480, effectiveFrom: started, status: "ACTIVE", createdByUserId },
      select: { id: true },
    });
    await tx.siteAssignment.create({
      data: { shiftScheduleId: schedule.id, cleanerUserId, startDate: started, assignmentStatus: "ACTIVE", createdByUserId },
    });
  });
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'prog112-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "Attachment" WHERE "businessId" = ANY(businesses);
    DELETE FROM "PublicReport" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Attendance" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "SiteAssignment" WHERE "shiftScheduleId" IN (SELECT id FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "QRReplacement" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "QRLabel" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "CleanerProfile" WHERE "businessId" = ANY(businesses);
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
