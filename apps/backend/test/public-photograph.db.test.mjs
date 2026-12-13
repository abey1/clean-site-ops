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
  "UPLOAD_AUTHORISATION_SECONDS", "DOWNLOAD_AUTHORISATION_SECONDS", "UPLOAD_TOKEN_SIGNING_KEY",
  "STRIPE_SECRET_KEY", "STRIPE_PRICE_BASIC", "STRIPE_PRICE_BUSINESS", "STRIPE_PRICE_PROFESSIONAL",
  "STRIPE_PORTAL_CONFIGURATION_ID", "AZURITE_ACCOUNT_NAME", "AZURITE_ACCOUNT_KEY", "STORAGE_ACCOUNT_NAME",
  "STORAGE_CONTAINER", "STORAGE_BLOB_ENDPOINT", "STORAGE_PUBLIC_BLOB_ENDPOINT",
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

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { openBlobStore } = await import("../dist/blob-store.js");
const { finaliseAttachment } = await import("../dist/finalise-attachment.js");
const { authorisePublicPhotograph } = await import("../dist/public-photograph.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { registerSiteQr } = await import("../dist/register-site-qr.js");
const { resetPublicReportRateLimit } = await import("../dist/public-report-rate-limit.js");
const { signIn } = await import("../dist/sign-in.js");
const { submitPublicReport } = await import("../dist/submit-public-report.js");

const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'pub111-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("public report photographs", { concurrency: 1, timeout: 120000 }, () => {
  it("uploads one to three anonymous photographs with a signed token", async () => {
    resetPublicReportRateLimit();
    const owner = await openBusiness("owner");
    const site = await addSite(owner.businessId, owner.userId);
    const label = await registerSiteQr({ sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: site.id });
    assert.equal(label.outcome, "registered");
    const stored = await submitPublicReport({
      token: label.token, reportType: "CLEANING_ATTENTION", description: "pub111 lobby", clientAddress: "203.0.113.111",
    });
    assert.equal(stored.outcome, "received");
    assert.equal(typeof stored.uploadToken, "string");
    assert.equal(stored.uploadToken.includes(owner.businessId), false);

    const app = await buildApp();
    const siteOnly = await app.inject({
      method: "POST", url: "/public/uploads", headers: { "content-type": "application/json" },
      payload: { token: label.token, businessId: owner.businessId, storageKey: "businesses/other/original" },
    });
    assert.equal(siteOnly.statusCode, 200);
    assert.equal(siteOnly.json().outcome, "allowed");
    assert.equal(photoCount(stored.reportId, true), "0");

    const altered = `${stored.uploadToken.slice(0, -1)}${stored.uploadToken.endsWith("a") ? "b" : "a"}`;
    assert.equal((await authorisePublicPhotograph({ uploadToken: altered, clientAddress: "203.0.113.111" })).error, "token");
    assert.equal(photoCount(stored.reportId, true), "0");
    const later = new Date(Date.now() + 601 * 1000);
    assert.equal((await authorisePublicPhotograph({ uploadToken: stored.uploadToken, now: later, clientAddress: "203.0.113.111" })).error, "token");

    await withBusinessContext(verifiedBusinessId(owner.businessId), (tx) => tx.attachment.create({
      data: {
        businessId: owner.businessId, entityType: "PublicReport", entityId: stored.reportId,
        storageKey: `businesses/${owner.businessId}/attachments/${randomUUID()}/original`,
        mimeType: "image/webp", status: "PENDING_UPLOAD", uploadedByUserId: owner.userId,
      },
    }));

    const webp = await sharp({ create: { width: 2, height: 2, channels: 3, background: { r: 10, g: 20, b: 30 } } }).webp().toBuffer();
    resetPublicReportRateLimit();
    const first = await authorisePublicPhotograph({ uploadToken: stored.uploadToken, clientAddress: "203.0.113.112" });
    assert.equal(first.outcome, "authorised");
    assert.match(first.uploadUrl, new RegExp(`/attachments/${first.attachmentId}/original\\?`));
    assert.equal(first.uploadUrl.includes("businesses/other"), false);
    assert.equal((await fetch(first.uploadUrl, { method: "PUT", headers: { "x-ms-blob-type": "BlockBlob" }, body: webp })).status, 201);
    const retried = await authorisePublicPhotograph({ uploadToken: first.uploadToken, clientAddress: "203.0.113.112" });
    assert.equal(retried.attachmentId, first.attachmentId);
    await asWorker();
    assert.equal((await finaliseAttachment({ businessId: owner.businessId, attachmentId: first.attachmentId })).outcome, "available");
    await asApi();
    const saved = await openBlobStore().read(`businesses/${owner.businessId}/attachments/${first.attachmentId}/original`);
    assert.equal(saved?.equals(webp), true);
    assert.equal(photoCount(stored.reportId, true), "1");
    assert.equal(photoCount(stored.reportId, false), "1");

    for (const address of ["203.0.113.113", "203.0.113.114"]) {
      const next = await authorisePublicPhotograph({ uploadToken: retried.uploadToken, clientAddress: address });
      assert.equal(next.outcome, "authorised");
      assert.notEqual(next.attachmentId, first.attachmentId);
      assert.equal((await fetch(next.uploadUrl, { method: "PUT", headers: { "x-ms-blob-type": "BlockBlob" }, body: webp })).status, 201);
      await asWorker();
      assert.equal((await finaliseAttachment({ businessId: owner.businessId, attachmentId: next.attachmentId })).outcome, "available");
      await asApi();
      retried.uploadToken = next.uploadToken;
    }
    resetPublicReportRateLimit();
    const fourth = await app.inject({
      method: "POST", url: "/public/uploads", headers: { "content-type": "application/json" },
      payload: { uploadToken: retried.uploadToken, businessId: "other-business" },
    });
    assert.equal(fourth.statusCode, 429);
    assert.equal(fourth.json().error, "limit");
    assert.equal(photoCount(stored.reportId, true), "3");
  });
});

function photoCount(reportId, anonymous) {
  const user = anonymous ? `"uploadedByUserId" IS NULL` : `"uploadedByUserId" IS NOT NULL`;
  return adminValue(`SELECT count(*) FROM "Attachment" WHERE "entityId" = '${reportId}' AND "deletedAt" IS NULL AND ${user}`);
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
  const email = `pub111-${label}-${randomUUID()}@example.test`;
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
  assert.equal(signedIn.outcome, "signed-in");
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
function addSite(businessId, createdByUserId) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) => tx.site.create({
    data: {
      businessId, siteCode: "ND-111", siteName: "North Depot", addressLine1: "10 North Street", suburb: "Adelaide",
      state: "SA", postcode: "5000", country: "Australia", timezone: "Australia/Adelaide", status: "ACTIVE", createdByUserId,
    },
    select: { id: true },
  }));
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'pub111-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "Attachment" WHERE "businessId" = ANY(businesses);
    DELETE FROM "PublicReport" WHERE "businessId" = ANY(businesses);
    DELETE FROM "QRReplacement" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "QRLabel" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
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
