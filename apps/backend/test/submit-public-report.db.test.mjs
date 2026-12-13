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
const { submitPublicReport } = await import("../dist/submit-public-report.js");

const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'pub002-%@example.test'`));
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("public report submission", { concurrency: 1, timeout: 120000 }, () => {
  it("stores an anonymous report as received at the server time", async () => {
    const owner = await openBusiness("owner");
    const away = await openBusiness("away");
    const site = await createSite({
      sessionId: owner.sessionId, membershipId: owner.membershipId, siteCode: "ND-1", siteName: "North Depot",
      addressLine1: "10 North Street", suburb: "Adelaide", state: "SA", postcode: "5000", country: "Australia",
      timezone: "Australia/Adelaide", status: "ACTIVE",
    });
    const label = await registerSiteQr({ sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: site.siteId });
    const before = new Date();
    const anonymous = await submitPublicReport({
      token: label.token,
      reportType: "CLEANING_ATTENTION",
      description: "The lobby needs attention",
      businessId: away.businessId,
      submittedAt: "2000-01-01T00:00:00.000Z",
      status: "RESOLVED",
    });
    assert.equal(anonymous.outcome, "received");
    const stored = adminValue(
      `SELECT "businessId"::text || '|' || status || '|' || "reportType" || '|' || description || '|' || COALESCE("reporterName", '') || '|' || COALESCE("reporterEmail", '') || '|' || "submittedAt"::text FROM "PublicReport" WHERE id = '${anonymous.reportId}'`,
    );
    const [businessId, status, reportType, description, name, email, submittedAt] = stored.split("|");
    assert.equal(businessId, owner.businessId);
    assert.equal(status, "RECEIVED");
    assert.equal(reportType, "CLEANING_ATTENTION");
    assert.equal(description, "The lobby needs attention");
    assert.equal(name, "");
    assert.equal(email, "");
    assert.equal(new Date(submittedAt).getTime() >= before.getTime() - 5000, true);
    assert.equal(JSON.stringify(anonymous).includes(owner.businessId), false);
    assert.equal(JSON.stringify(anonymous).includes(label.token), false);

    const named = await submitPublicReport({
      token: label.token,
      reportType: "CLEANING_RELATED_HAZARD",
      description: "Wet floor by the door",
      locationDetail: "Entrance",
      reporterName: "Pat Visitor",
      reporterEmail: "pat@example.test",
      reporterPhone: "0400000000",
    });
    assert.equal(named.outcome, "received");
    assert.equal(
      adminValue(`SELECT "reporterName" || '|' || "reporterEmail" || '|' || "locationDetail" FROM "PublicReport" WHERE id = '${named.reportId}'`),
      "Pat Visitor|pat@example.test|Entrance",
    );
    assert.equal((await submitPublicReport({ token: label.token, reportType: "OTHER", description: "Nope" })).error, "report");
    assert.equal((await submitPublicReport({ token: label.token, reportType: "CLEANING_ATTENTION", description: "  " })).error, "report");
    assert.equal((await submitPublicReport({ token: "not-a-code", reportType: "CLEANING_ATTENTION", description: "Missing" })).error, "label");
    assert.equal(Number(adminValue(`SELECT count(*) FROM "PublicReport" WHERE description IN ('Nope', 'Missing')`)), 0);

    const app = await buildApp();
    const posted = await app.inject({
      method: "POST", url: "/public/reports", headers: { "content-type": "application/json" },
      payload: { token: label.token, reportType: "CLEANING_ATTENTION", description: "From the page", businessId: away.businessId },
    });
    assert.equal(posted.statusCode, 200);
    assert.equal(posted.json().outcome, "received");
    assert.equal(posted.body.includes(away.businessId), false);
    await app.close();
  });
});

async function openBusiness(label) {
  const email = `pub002-${label}-${randomUUID()}@example.test`;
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'pub002-%@example.test';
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
