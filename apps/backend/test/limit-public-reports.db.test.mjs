import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
const savedKeys = [
  "DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD", "PUBLIC_REPORT_DB_PASSWORD",
  "EMAIL_VERIFICATION_LIFETIME_SECONDS", "INVITATION_LIFETIME_SECONDS", "APP_ENV", "APP_PUBLIC_ORIGIN",
];
const saved = new Map(savedKeys.map((key) => [key, process.env[key]]));
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
process.env.PUBLIC_REPORT_DB_PASSWORD = fileValues.POSTGRES_PUBLIC_REPORT_PASSWORD || "";
process.env.EMAIL_VERIFICATION_LIFETIME_SECONDS = "86400";
process.env.INVITATION_LIFETIME_SECONDS = "604800";
process.env.APP_ENV = "development";
delete process.env.DATABASE_URL;
delete process.env.APP_PUBLIC_ORIGIN;

const { closePrismaClients, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { createSite } = await import("../dist/create-site.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { registerSiteQr } = await import("../dist/register-site-qr.js");
const { signIn } = await import("../dist/sign-in.js");
const { attemptPublicReportUpload, submitPublicReport } = await import("../dist/submit-public-report.js");
const { PUBLIC_REPORT_WINDOW_MS, resetPublicReportRateLimit } = await import("../dist/public-report-rate-limit.js");

const password = "correct-horse";
const address = "203.0.113.10";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'pub005-%@example.test'`));
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("public report limits", { concurrency: 1, timeout: 120000 }, () => {
  it("rejects the fifth submission and the fifth upload without writing a row", async () => {
    resetPublicReportRateLimit();
    const owner = await openBusiness("owner");
    const site = await createSite({
      sessionId: owner.sessionId, membershipId: owner.membershipId, siteCode: "ND-1", siteName: "North Depot",
      addressLine1: "10 North Street", suburb: "Adelaide", state: "SA", postcode: "5000", country: "Australia",
      timezone: "Australia/Adelaide", status: "ACTIVE",
    });
    const label = await registerSiteQr({ sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: site.siteId });
    const south = await createSite({
      sessionId: owner.sessionId, membershipId: owner.membershipId, siteCode: "SD-1", siteName: "South Depot",
      addressLine1: "20 South Street", suburb: "Adelaide", state: "SA", postcode: "5000", country: "Australia",
      timezone: "Australia/Adelaide", status: "ACTIVE",
    });
    const southLabel = await registerSiteQr({ sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: south.siteId });
    for (let index = 0; index < 4; index += 1) {
      const stored = await submitPublicReport({
        token: label.token, reportType: "CLEANING_ATTENTION", description: `Report ${index}`, clientAddress: address,
      });
      assert.equal(stored.outcome, "received");
    }
    assert.equal((await submitPublicReport({
      token: label.token, reportType: "CLEANING_ATTENTION", description: "Fifth report", clientAddress: address,
    })).error, "limit");
    assert.equal((await submitPublicReport({
      token: label.token, reportType: "CLEANING_ATTENTION", description: "Sixth report", clientAddress: address,
    })).error, "limit");
    assert.equal(Number(adminValue(`SELECT count(*) FROM "PublicReport" WHERE "businessId" = '${owner.businessId}'`)), 4);
    assert.equal(Number(adminValue(`SELECT count(*) FROM "PublicReport" WHERE description IN ('Fifth report', 'Sixth report')`)), 0);
    assert.equal((await submitPublicReport({
      token: southLabel.token, reportType: "CLEANING_ATTENTION", description: "Same address", clientAddress: address,
    })).error, "limit");
    assert.equal((await submitPublicReport({
      token: southLabel.token, reportType: "CLEANING_ATTENTION", description: "Other address", clientAddress: "203.0.113.20",
    })).outcome, "received");

    resetPublicReportRateLimit();
    const start = new Date("2026-12-13T00:00:00.000Z");
    for (let index = 0; index < 4; index += 1) {
      assert.equal((await submitPublicReport({
        token: label.token, reportType: "CLEANING_ATTENTION", description: `Window ${index}`, clientAddress: address, now: start,
      })).outcome, "received");
    }
    assert.equal((await submitPublicReport({
      token: label.token, reportType: "CLEANING_ATTENTION", description: "Inside the hour", clientAddress: address, now: start,
    })).error, "limit");
    assert.equal((await submitPublicReport({
      token: label.token, reportType: "CLEANING_ATTENTION", description: "After the hour", clientAddress: address,
      now: new Date(start.getTime() + PUBLIC_REPORT_WINDOW_MS),
    })).outcome, "received");
    for (let index = 0; index < 5; index += 1) {
      assert.equal((await submitPublicReport({
        token: label.token, reportType: "CLEANING_ATTENTION", description: " ", clientAddress: "203.0.113.30",
      })).error, "report");
    }
    assert.equal((await submitPublicReport({
      token: label.token, reportType: "CLEANING_ATTENTION", description: "After blanks", clientAddress: "203.0.113.30",
    })).outcome, "received");

    const reportsBeforeUpload = Number(adminValue(`SELECT count(*) FROM "PublicReport"`));
    const attachmentsBeforeUpload = Number(adminValue(`SELECT count(*) FROM "Attachment"`));
    for (let index = 0; index < 4; index += 1) {
      assert.equal(attemptPublicReportUpload({ token: label.token, clientAddress: address }).outcome, "allowed");
    }
    assert.equal(attemptPublicReportUpload({ token: label.token, clientAddress: address }).error, "limit");
    assert.equal(attemptPublicReportUpload({ token: " " }).error, "label");
    assert.equal(Number(adminValue(`SELECT count(*) FROM "PublicReport"`)), reportsBeforeUpload);
    assert.equal(Number(adminValue(`SELECT count(*) FROM "Attachment"`)), attachmentsBeforeUpload);

    resetPublicReportRateLimit();
    const app = await buildApp();
    for (let index = 0; index < 4; index += 1) {
      const posted = await app.inject({
        method: "POST", url: "/public/reports", headers: { "content-type": "application/json" },
        payload: { token: label.token, reportType: "CLEANING_ATTENTION", description: `Page ${index}` },
      });
      assert.equal(posted.statusCode, 200);
    }
    const blocked = await app.inject({
      method: "POST", url: "/public/reports", headers: { "content-type": "application/json" },
      payload: { token: label.token, reportType: "CLEANING_ATTENTION", description: "Page fifth" },
    });
    assert.equal(blocked.statusCode, 429);
    assert.equal(blocked.json().error, "limit");
    assert.equal(Number(adminValue(`SELECT count(*) FROM "PublicReport" WHERE description = 'Page fifth'`)), 0);
    const upload = await app.inject({
      method: "POST", url: "/public/uploads", headers: { "content-type": "application/json" },
      payload: { token: label.token },
    });
    assert.equal(upload.statusCode, 200);
    assert.equal(upload.json().outcome, "allowed");
    await app.close();
  });
});

async function openBusiness(label) {
  const email = `pub005-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({
    plan: "BASIC", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd",
    businessEmail: `office-${email}`, timezone: "Australia/Adelaide",
  })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) =>
    tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  assert.equal(signedIn.outcome, "signed-in");
  return { sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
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
  execFileSync("docker", ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1", "-c",
    `DO $$ DECLARE ids uuid[]; businesses uuid[]; BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'pub005-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "PublicReport" WHERE "businessId" = ANY(businesses);
    DELETE FROM "QRReplacement" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "QRLabel" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Invitation" WHERE "businessId" = ANY(businesses);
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
END $$;`], { stdio: "pipe" });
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
