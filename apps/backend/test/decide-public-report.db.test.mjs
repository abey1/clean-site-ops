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

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { buildApp } = await import("../dist/app.js");
const { decidePublicReport } = await import("../dist/decide-public-report.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { registerSiteQr } = await import("../dist/register-site-qr.js");
const { resetPublicReportRateLimit } = await import("../dist/public-report-rate-limit.js");
const { signIn } = await import("../dist/sign-in.js");
const { submitPublicReport } = await import("../dist/submit-public-report.js");

const prisma = getPrismaClient("app_api");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'pub010-%@example.test'`));
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("close public report", { concurrency: 1, timeout: 120000 }, () => {
  it("resolves or dismisses a report and keeps the row", async () => {
    resetPublicReportRateLimit();
    const owner = await openBusiness("owner");
    const away = await openBusiness("away");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const pat = await addStaff(owner.businessId, "SUPERVISOR", "Pat Supervisor");
    const rita = await addStaff(owner.businessId, "RECEPTIONIST", "Rita Reception");
    const north = await addSite(owner.businessId, owner.userId, "North Depot", "ND-1", sam.userId);
    const south = await addSite(owner.businessId, owner.userId, "South Depot", "SD-1", pat.userId);
    const elsewhere = await addSite(away.businessId, away.userId, "Other Depot", "OD-1", null);
    const lobby = await fileReport(owner, north.id, "pub010 lobby", "203.0.113.91");
    const wet = await fileReport(owner, south.id, "pub010 wet floor", "203.0.113.92");
    const foreign = await fileReport(away, elsewhere.id, "pub010 foreign", "203.0.113.93");
    const before = new Date();

    assert.equal((await decidePublicReport({
      sessionId: pat.sessionId, membershipId: pat.membershipId, reportId: wet, decision: "dismiss", dismissalReason: "  ",
    })).error, "reason");
    assert.equal(reportState(wet), "RECEIVED|");
    assert.equal(auditCount(wet), 0);

    const dismissed = await decidePublicReport({
      sessionId: pat.sessionId, membershipId: pat.membershipId, reportId: wet, decision: "dismiss", dismissalReason: "Not a cleaning issue",
    });
    assert.equal(dismissed.outcome, "dismissed");
    assert.equal(reportState(wet), "DISMISSED_INVALID|Not a cleaning issue");
    assert.equal(auditRow(wet), `PUBLIC_REPORT_DISMISSED|Not a cleaning issue|${pat.userId}`);
    assert.equal((await decidePublicReport({
      sessionId: pat.sessionId, membershipId: pat.membershipId, reportId: wet, decision: "resolve",
    })).error, "closed");
    assert.equal(auditCount(wet), 1);

    const resolved = await decidePublicReport({
      sessionId: owner.sessionId, membershipId: owner.membershipId, reportId: lobby, decision: "resolve",
      resolvedAt: "2000-01-01T00:00:00.000Z",
    });
    assert.equal(resolved.outcome, "resolved");
    const resolvedRow = adminValue(`SELECT status || '|' || "resolvedByUserId"::text || '|' || "resolvedAt"::text FROM "PublicReport" WHERE id = '${lobby}'`);
    const [status, resolver, resolvedAt] = resolvedRow.split("|");
    assert.equal(status, "RESOLVED");
    assert.equal(resolver, owner.userId);
    assert.equal(new Date(resolvedAt).getTime() >= before.getTime() - 5000, true);
    assert.equal(auditRow(lobby), `PUBLIC_REPORT_RESOLVED||${owner.userId}`);
    assert.equal((await decidePublicReport({
      sessionId: owner.sessionId, membershipId: owner.membershipId, reportId: lobby, decision: "dismiss", dismissalReason: "Changed my mind",
    })).error, "closed");
    assert.equal(Number(adminValue(`SELECT count(*) FROM "PublicReport" WHERE id IN ('${lobby}', '${wet}')`)), 2);
    assert.equal((await decidePublicReport({
      sessionId: rita.sessionId, membershipId: rita.membershipId, reportId: lobby, decision: "resolve",
    })).error, "forbidden");
    assert.equal((await decidePublicReport({
      sessionId: pat.sessionId, membershipId: pat.membershipId, reportId: lobby, decision: "resolve",
    })).error, "report");
    assert.equal((await decidePublicReport({
      sessionId: owner.sessionId, membershipId: owner.membershipId, reportId: foreign, decision: "resolve",
    })).error, "report");

    const app = await buildApp();
    const missingReason = await app.inject({
      method: "POST", url: "/reports/decide", headers: { "content-type": "application/json" },
      payload: { sessionId: owner.sessionId, membershipId: owner.membershipId, reportId: wet, decision: "dismiss", dismissalReason: " " },
    });
    assert.equal(missingReason.statusCode, 400);
    assert.equal(missingReason.json().error, "reason");
    await app.close();
  });
});

function reportState(reportId) {
  return adminValue(`SELECT status || '|' || COALESCE("dismissalReason", '') FROM "PublicReport" WHERE id = '${reportId}'`);
}
function auditCount(reportId) {
  return Number(adminValue(`SELECT count(*) FROM "AuditEvent" WHERE "entityId" = '${reportId}'`));
}
function auditRow(reportId) {
  return adminValue(`SELECT action || '|' || COALESCE(reason, '') || '|' || "actorUserId"::text FROM "AuditEvent" WHERE "entityId" = '${reportId}'`);
}
async function fileReport(actor, siteId, description, clientAddress) {
  const label = await registerSiteQr({ sessionId: actor.sessionId, membershipId: actor.membershipId, siteId });
  assert.equal(label.outcome, "registered");
  const storedReport = await submitPublicReport({
    token: label.token, reportType: "CLEANING_ATTENTION", description, clientAddress,
  });
  assert.equal(storedReport.outcome, "received");
  return storedReport.reportId;
}
function addSite(businessId, createdByUserId, siteName, siteCode, supervisorId) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) => tx.site.create({
    data: { businessId, siteCode, siteName, addressLine1: "10 North Street", suburb: "Adelaide", state: "SA", postcode: "5000", country: "Australia", timezone: "Australia/Adelaide", status: "ACTIVE", supervisorId, createdByUserId },
    select: { id: true },
  }));
}
async function openBusiness(label) {
  const email = `pub010-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({
    plan: "BASIC", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd",
    businessEmail: `office-${email}`, timezone: "Australia/Adelaide",
  })).outcome, "registered");
  await signIn({ email, password });
  const storedSubscription = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(storedSubscription.businessId), (tx) => tx.subscription.update({ where: { id: storedSubscription.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  assert.equal(signedIn.outcome, "signed-in");
  const user = await prisma.user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: storedSubscription.businessId };
}
async function addStaff(businessId, role, name) {
  const email = `pub010-${role.toLowerCase()}-${randomUUID()}@example.test`;
  const user = await prisma.user.create({ data: { name, email, passwordHash: hashPassword(password), accountStatus: "ACTIVE", emailVerifiedAt: new Date() }, select: { id: true } });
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'pub010-%@example.test';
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
    DELETE FROM "CleanerProfile" WHERE "businessId" = ANY(businesses);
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
