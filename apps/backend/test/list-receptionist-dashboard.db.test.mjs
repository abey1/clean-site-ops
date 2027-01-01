import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
process.env.APP_ENV = "development";
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
delete process.env.DATABASE_URL;

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } = await import("@cleaning-platform/database");
const { hashPassword } = await import("../dist/password.js");
const { decideSupplyRequest } = await import("../dist/review-supply-request.js");
const { listApprovedSupplyRequests } = await import("../dist/list-approved-supply-requests.js");
const { listReceptionistDashboard } = await import("../dist/list-receptionist-dashboard.js");
const { listStaffInvitations } = await import("../dist/list-staff-invitations.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { registerSupplyItem } = await import("../dist/register-supply-item.js");
const { requestSupplies } = await import("../dist/request-supplies.js");
const { signIn } = await import("../dist/sign-in.js");
const password = "correct-horse";
const started = new Date("2020-01-01T00:00:00.000Z");

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'recdash-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("receptionist dashboard", { concurrency: 1, timeout: 120000 }, () => {
  it("returns approved-only counts and hides the dashboard from other roles", async () => {
    const owner = await openBusiness("owner");
    const ria = await addStaff(owner.businessId, "RECEPTIONIST", "Ria Receptionist");
    const kim = await addStaff(owner.businessId, "CLEANER", "Kim Cleaner");
    const site = await addSite(owner.businessId, owner.userId, "North Depot", "NDRD");
    await addAssignment(owner.businessId, site.id, kim.userId, owner.userId);
    const liner = await registerSupplyItem({ sessionId: owner.sessionId, membershipId: owner.membershipId, itemName: "Bin liners", unitOfMeasure: "pack" });
    const soap = await registerSupplyItem({ sessionId: owner.sessionId, membershipId: owner.membershipId, itemName: "Hand soap", unitOfMeasure: "bottle" });
    assert.equal(liner.outcome, "registered");
    assert.equal(soap.outcome, "registered");
    const pending = await requestSupplies({ sessionId: kim.sessionId, membershipId: kim.membershipId, siteId: site.id, lines: [{ supplyItemId: soap.itemId, quantity: "1" }] });
    const approved = await requestSupplies({ sessionId: kim.sessionId, membershipId: kim.membershipId, siteId: site.id, lines: [{ supplyItemId: liner.itemId, quantity: "2" }] });
    assert.equal(pending.outcome, "submitted");
    assert.equal(approved.outcome, "submitted");
    assert.equal((await decideSupplyRequest({ sessionId: owner.sessionId, membershipId: owner.membershipId, requestId: approved.requestId, action: "approve" })).outcome, "decided");

    assert.equal((await listReceptionistDashboard({ sessionId: owner.sessionId, membershipId: owner.membershipId })).error, "forbidden");
    assert.equal((await listReceptionistDashboard({ sessionId: kim.sessionId, membershipId: kim.membershipId })).error, "forbidden");
    assert.equal((await listStaffInvitations({ sessionId: kim.sessionId, membershipId: kim.membershipId })).error, "forbidden");

    const listed = await listApprovedSupplyRequests({ sessionId: ria.sessionId, membershipId: ria.membershipId });
    assert.equal(listed.outcome, "listed");
    assert.equal(listed.requests.length, 1);
    assert.equal(listed.requests[0].status, "APPROVED");
    assert.equal(listed.requests[0].lines[0].requestedQuantity, "2");

    const dashboard = await listReceptionistDashboard({ sessionId: ria.sessionId, membershipId: ria.membershipId });
    assert.equal(dashboard.outcome, "listed");
    assert.equal(dashboard.approvedToday, 1);
    assert.equal(dashboard.activeItems, 2);
    assert.equal(dashboard.approvedRequests.length, 1);
    assert.equal(dashboard.approvedRequests[0].siteName, "North Depot");
    assert.equal(dashboard.approvedRequests.some((request) => request.lines.some((line) => line.itemName === "Hand soap")), false);
  });
});

async function addSite(businessId, createdByUserId, siteName, siteCode) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) => tx.site.create({
    data: {
      businessId, siteCode, siteName, addressLine1: "10 North Street", suburb: "Adelaide", state: "SA",
      postcode: "5000", country: "Australia", timezone: "Australia/Adelaide", status: "ACTIVE", createdByUserId,
    },
    select: { id: true },
  }));
}
function addAssignment(businessId, siteId, cleanerUserId, createdByUserId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const shift = await tx.shiftSchedule.create({
      data: { siteId, shiftName: "Morning", expectedDurationMinutes: 480, effectiveFrom: started, status: "ACTIVE", createdByUserId },
      select: { id: true },
    });
    await tx.siteAssignment.create({
      data: { shiftScheduleId: shift.id, cleanerUserId, startDate: started, assignmentStatus: "ACTIVE", createdByUserId },
    });
  });
}
async function openBusiness(label) {
  const email = `recdash-${label}-${randomUUID()}@example.test`;
  assert.equal((await registerOwner({ plan: "BASIC", name: "Ada Owner", email, password, legalName: "Ada Cleaning Pty Ltd", businessEmail: `office-${email}`, timezone: "Australia/Adelaide" })).outcome, "registered");
  await signIn({ email, password });
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) => tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }));
  const signedIn = await signIn({ email, password });
  const user = await getPrismaClient("app_api").user.findFirst({ where: { email }, select: { id: true } });
  return { userId: user.id, sessionId: signedIn.sessionId, membershipId: signedIn.membershipId, businessId: stored.businessId };
}
async function addStaff(businessId, role, name) {
  const email = `recdash-${role.toLowerCase()}-${randomUUID()}@example.test`;
  const user = await getPrismaClient("app_api").user.create({
    data: { name, email, passwordHash: hashPassword(password), accountStatus: "ACTIVE", emailVerifiedAt: new Date() },
    select: { id: true },
  });
  const membershipId = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({ data: { userId: user.id, businessId, role }, select: { id: true } });
    if (role === "CLEANER") await tx.cleanerProfile.create({ data: { businessId, userId: user.id, employmentStatus: "ACTIVE" } });
    if (role === "RECEPTIONIST") await tx.receptionistProfile.create({ data: { businessId, userId: user.id } });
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'recdash-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "OutboxEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SupplyRequestLine" WHERE "supplyRequestId" IN (SELECT id FROM "SupplyRequest" WHERE "businessId" = ANY(businesses));
    DELETE FROM "SupplyRequest" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SupplyItem" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SiteAssignment" WHERE "shiftScheduleId" IN (SELECT id FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "ShiftSchedule" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
    DELETE FROM "CleanerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "ReceptionistProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "UserRole" WHERE "businessId" = ANY(businesses);
    DELETE FROM "BusinessOwnerProfile" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Subscription" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationDelivery" WHERE "notificationId" IN (SELECT id FROM "Notification" WHERE "businessId" = ANY(businesses));
    DELETE FROM "Notification" WHERE "businessId" = ANY(businesses);
    DELETE FROM "NotificationPreference" WHERE "businessId" = ANY(businesses);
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
