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

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { openBlobStore } = await import("../dist/blob-store.js");
const { finaliseAttachment } = await import("../dist/finalise-attachment.js");
const { authoriseReportPhotograph } = await import("../dist/private-attachment.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const password = "correct-horse";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'pub110-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("private photograph storage", { concurrency: 1, timeout: 120000 }, () => {
  it("keeps a photograph unavailable until the worker validates the bytes", async () => {
    const owner = await openBusiness("owner");
    const away = await openBusiness("away");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const rita = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const site = await addSite(owner.businessId, owner.userId, sam.userId);
    const reportId = await addReport(owner.businessId, site.id, "pub110 lobby");
    assert.equal((await authoriseReportPhotograph({
      sessionId: rita.sessionId, membershipId: rita.membershipId, reportId,
    })).error, "forbidden");
    assert.equal((await authoriseReportPhotograph({
      sessionId: away.sessionId, membershipId: away.membershipId, reportId,
    })).error, "report");

    const app = await buildApp();
    const authorised = await app.inject({
      method: "POST",
      url: "/attachments/upload",
      payload: { sessionId: owner.sessionId, membershipId: owner.membershipId, reportId, businessId: away.businessId, storageKey: "businesses/other/original" },
    });
    assert.equal(authorised.statusCode, 200);
    const upload = authorised.json();
    assert.equal(upload.outcome, "authorised");
    assert.match(upload.uploadUrl, new RegExp(`/attachments/${upload.attachmentId}/original\\?`));
    assert.equal(upload.uploadUrl.includes("businesses/other"), false);
    assert.ok(Math.abs(secondsUntil(upload.expiresAt) - 600) < 30);
    assert.equal(attachmentState(upload.attachmentId), `PENDING_UPLOAD|${owner.businessId}`);

    const earlyDownload = await app.inject({
      method: "POST",
      url: "/attachments/download",
      payload: { sessionId: owner.sessionId, membershipId: owner.membershipId, reportId, attachmentId: upload.attachmentId },
    });
    assert.equal(earlyDownload.statusCode, 409);
    assert.equal(earlyDownload.json().error, "pending");

    const put = await fetch(upload.uploadUrl, {
      method: "PUT",
      headers: { "x-ms-blob-type": "BlockBlob", "Content-Type": "text/plain" },
      body: png,
    });
    assert.equal(put.status, 201);
    const elsewhere = upload.uploadUrl.replace("/original?", "/elsewhere?");
    const wrongPath = await fetch(elsewhere, {
      method: "PUT",
      headers: { "x-ms-blob-type": "BlockBlob" },
      body: png,
    });
    assert.notEqual(wrongPath.status, 201);

    const queued = await app.inject({
      method: "POST",
      url: "/attachments/ready",
      payload: { sessionId: owner.sessionId, membershipId: owner.membershipId, reportId, attachmentId: upload.attachmentId },
    });
    assert.equal(queued.statusCode, 200);
    assert.equal(queued.json().outcome, "queued");
    assert.equal(Number(adminValue(`SELECT count(*) FROM "OutboxEvent" WHERE "entityId" = '${upload.attachmentId}'`)), 1);

    assert.equal((await finaliseAttachment({ businessId: owner.businessId, attachmentId: upload.attachmentId })).error, "role");
    await asWorker();
    assert.equal((await finaliseAttachment({ businessId: owner.businessId, attachmentId: upload.attachmentId })).outcome, "available");
    await asApi();
    assert.equal(attachmentState(upload.attachmentId).startsWith("AVAILABLE|"), true);
    assert.equal(adminValue(`SELECT "thumbnailMimeType" FROM "Attachment" WHERE id = '${upload.attachmentId}'`), "image/webp");
    const stored = await openBlobStore().read(`businesses/${owner.businessId}/attachments/${upload.attachmentId}/original`);
    assert.equal(stored?.equals(png), true);

    const download = await app.inject({
      method: "POST",
      url: "/attachments/download",
      payload: { sessionId: sam.sessionId, membershipId: sam.membershipId, reportId, attachmentId: upload.attachmentId },
    });
    assert.equal(download.statusCode, 200);
    const ready = download.json();
    assert.ok(Math.abs(secondsUntil(ready.expiresAt) - 300) < 30);
    const fetched = await fetch(ready.downloadUrl);
    assert.equal(fetched.status, 200);
    assert.equal(Buffer.from(await fetched.arrayBuffer()).equals(png), true);
    await assert.rejects(() => withBusinessContext(verifiedBusinessId(owner.businessId), (tx) => tx.attachment.update({
      where: { id: upload.attachmentId },
      data: { storageKey: `businesses/${owner.businessId}/attachments/${upload.attachmentId}/replaced` },
    })));

    const webp = await sharp({ create: { width: 2, height: 3, channels: 3, background: { r: 20, g: 40, b: 60 } } }).webp().toBuffer();
    const second = await authoriseReportPhotograph({ sessionId: owner.sessionId, membershipId: owner.membershipId, reportId });
    assert.equal(second.outcome, "authorised");
    assert.equal((await fetch(second.uploadUrl, { method: "PUT", headers: { "x-ms-blob-type": "BlockBlob" }, body: webp })).status, 201);
    await asWorker();
    assert.equal((await finaliseAttachment({ businessId: owner.businessId, attachmentId: second.attachmentId })).outcome, "available");
    await asApi();

    const text = await authoriseReportPhotograph({ sessionId: owner.sessionId, membershipId: owner.membershipId, reportId });
    assert.equal((await fetch(text.uploadUrl, { method: "PUT", headers: { "x-ms-blob-type": "BlockBlob" }, body: Buffer.from("not a photograph") })).status, 201);
    await asWorker();
    assert.equal((await finaliseAttachment({ businessId: owner.businessId, attachmentId: text.attachmentId })).error, "rejected");
    await asApi();
    assert.equal(attachmentState(text.attachmentId).startsWith("FAILED|"), true);
    const retried = await authoriseReportPhotograph({ sessionId: owner.sessionId, membershipId: owner.membershipId, reportId });
    assert.equal(retried.attachmentId, text.attachmentId);

    const huge = pngWithSize(8000, 4000);
    assert.equal((await fetch(retried.uploadUrl, { method: "PUT", headers: { "x-ms-blob-type": "BlockBlob" }, body: huge })).status, 201);
    await asWorker();
    assert.equal((await finaliseAttachment({ businessId: owner.businessId, attachmentId: retried.attachmentId })).error, "rejected");
    await asApi();

    const third = await authoriseReportPhotograph({ sessionId: owner.sessionId, membershipId: owner.membershipId, reportId });
    assert.equal((await fetch(third.uploadUrl, { method: "PUT", headers: { "x-ms-blob-type": "BlockBlob" }, body: png })).status, 201);
    await asWorker();
    assert.equal((await finaliseAttachment({ businessId: owner.businessId, attachmentId: third.attachmentId })).outcome, "available");
    await asApi();
    const fourth = await app.inject({
      method: "POST",
      url: "/attachments/upload",
      payload: { sessionId: owner.sessionId, membershipId: owner.membershipId, reportId },
    });
    assert.equal(fourth.statusCode, 409);
    assert.equal(fourth.json().error, "limit");

    const expired = openBlobStore().uploadUrl(`businesses/${owner.businessId}/attachments/${randomUUID()}/original`, new Date(Date.now() - 30_000));
    const late = await fetch(expired, { method: "PUT", headers: { "x-ms-blob-type": "BlockBlob" }, body: png });
    assert.notEqual(late.status, 201);
  });
});

function secondsUntil(iso) {
  return Math.round((Date.parse(iso) - Date.now()) / 1000);
}
function pngWithSize(width, height) {
  const bytes = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12, "ascii");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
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
  const email = `pub110-${label}-${randomUUID()}@example.test`;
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
async function addStaff(businessId, role, name) {
  const email = `pub110-${role.toLowerCase()}-${randomUUID()}@example.test`;
  const user = await getPrismaClient("app_api").user.create({
    data: { name, email, passwordHash: hashPassword(password), accountStatus: "ACTIVE", emailVerifiedAt: new Date() },
    select: { id: true },
  });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({ data: { userId: user.id, businessId, role }, select: { id: true } });
    if (role === "SUPERVISOR") await tx.supervisorProfile.create({ data: { businessId, userId: user.id, supervisorStatus: "ACTIVE" } });
    if (role === "RECEPTIONIST") await tx.receptionistProfile.create({ data: { businessId, userId: user.id } });
    return created.id;
  });
  const opened = await signIn({ email, password, membershipId });
  assert.equal(opened.outcome, "signed-in");
  return { userId: user.id, sessionId: opened.sessionId, membershipId };
}
function addSite(businessId, createdByUserId, supervisorId) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) => tx.site.create({
    data: {
      businessId, siteCode: "ND-110", siteName: "North Depot", addressLine1: "10 North Street", suburb: "Adelaide",
      state: "SA", postcode: "5000", country: "Australia", timezone: "Australia/Adelaide", status: "ACTIVE",
      supervisorId, createdByUserId,
    },
    select: { id: true },
  }));
}
function addReport(businessId, siteId, description) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) => tx.publicReport.create({
    data: { businessId, siteId, reportType: "CLEANING_ATTENTION", description },
    select: { id: true },
  })).then((row) => row.id);
}
function attachmentState(id) {
  return adminValue(`SELECT status || '|' || "businessId"::text FROM "Attachment" WHERE id = '${id}'`);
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'pub110-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "Attachment" WHERE "businessId" = ANY(businesses);
    DELETE FROM "PublicReport" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SupervisorProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "ReceptionistProfile" WHERE "businessId" = ANY(businesses);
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
