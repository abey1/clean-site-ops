import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
for (const key of ["APP_ENV", "EMAIL_VERIFICATION_LIFETIME_SECONDS", "INVITATION_LIFETIME_SECONDS", "PASSWORD_RESET_LIFETIME_SECONDS", "STRIPE_SECRET_KEY", "STRIPE_PRICE_BASIC", "STRIPE_PRICE_BUSINESS", "STRIPE_PRICE_PROFESSIONAL", "STRIPE_PORTAL_CONFIGURATION_ID"]) {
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
const { listSupplyItems } = await import("../dist/list-supply-items.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { registerSupplyItem } = await import("../dist/register-supply-item.js");
const { signIn } = await import("../dist/sign-in.js");
const { updateSupplyItem } = await import("../dist/update-supply-item.js");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'sup123-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("update a catalogue item", { concurrency: 1, timeout: 120000 }, () => {
  it("edits or deactivates an item and keeps the request line", async () => {
    const owner = await openBusiness("owner");
    const away = await openBusiness("away");
    const ria = await addStaff(owner.businessId, "RECEPTIONIST", "Ria Receptionist");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const soap = await registerSupplyItem({
      sessionId: owner.sessionId, membershipId: owner.membershipId, itemName: "Hand soap", unitOfMeasure: "bottle", itemCode: "SOAP",
    });
    const liner = await registerSupplyItem({
      sessionId: owner.sessionId, membershipId: owner.membershipId, itemName: "Bin liners", unitOfMeasure: "pack", itemCode: "LINER",
    });
    assert.equal(soap.outcome, "registered");
    const lineId = await addRequestLine(owner.businessId, owner.userId, soap.itemId);
    assert.equal((await updateSupplyItem({
      sessionId: sam.sessionId, membershipId: sam.membershipId, itemId: soap.itemId, itemName: "Hand soap", unitOfMeasure: "bottle", isActive: true,
    })).error, "forbidden");
    assert.equal((await updateSupplyItem({
      sessionId: away.sessionId, membershipId: away.membershipId, itemId: soap.itemId, itemName: "Hand soap", unitOfMeasure: "bottle", isActive: false,
    })).error, "missing");
    assert.equal((await updateSupplyItem({
      sessionId: owner.sessionId, membershipId: owner.membershipId, itemId: soap.itemId, itemName: "Liquid soap", unitOfMeasure: "bottle", itemCode: "LINER", isActive: true,
    })).error, "code");
    const renamed = await updateSupplyItem({
      sessionId: owner.sessionId, membershipId: owner.membershipId, itemId: soap.itemId, itemName: "Liquid soap", unitOfMeasure: "bottle", itemCode: "SOAP", isActive: true,
    });
    assert.equal(renamed.outcome, "updated");
    assert.equal(renamed.itemId, soap.itemId);
    const deactivated = await updateSupplyItem({
      sessionId: ria.sessionId, membershipId: ria.membershipId, itemId: soap.itemId, itemName: "Liquid soap", unitOfMeasure: "bottle", itemCode: "SOAP", isActive: false,
    });
    assert.equal(deactivated.outcome, "updated");
    assert.equal(adminValue(`SELECT "itemName" || '|' || "isActive" FROM "SupplyItem" WHERE id = '${soap.itemId}'`), "Liquid soap|false");
    assert.equal(adminValue(`SELECT "supplyItemId" FROM "SupplyRequestLine" WHERE id = '${lineId}'`), soap.itemId);
    assert.equal(adminValue(`SELECT count(*) FROM "AuditEvent" WHERE "entityId" = '${soap.itemId}' AND action = 'SUPPLY_ITEM_UPDATED'`), "2");
    const staff = await listSupplyItems({ sessionId: owner.sessionId, membershipId: owner.membershipId });
    assert.deepEqual(staff.items.map((item) => item.itemName), ["Bin liners"]);
    const editor = await listSupplyItems({ sessionId: ria.sessionId, membershipId: ria.membershipId, includeInactive: true });
    assert.equal(editor.items.find((item) => item.id === soap.itemId)?.isActive, false);
    assert.equal(liner.outcome, "registered");
  });
});

async function addRequestLine(businessId, userId, itemId) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const site = await tx.site.create({
      data: {
        businessId, siteCode: "ND123", siteName: "North Depot", addressLine1: "10 North Street", suburb: "Adelaide", state: "SA",
        postcode: "5000", country: "Australia", timezone: "Australia/Adelaide", status: "ACTIVE", createdByUserId: userId,
      },
      select: { id: true },
    });
    const request = await tx.supplyRequest.create({
      data: { businessId, siteId: site.id, requestedByUserId: userId, status: "SUBMITTED" },
      select: { id: true },
    });
    const line = await tx.supplyRequestLine.create({
      data: { supplyRequestId: request.id, supplyItemId: itemId, requestedQuantity: "2.00", unitOfMeasureSnapshot: "bottle" },
      select: { id: true },
    });
    return line.id;
  });
}
async function openBusiness(label) {
  const email = `sup123-${label}-${randomUUID()}@example.test`;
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
  const email = `sup123-${role.toLowerCase()}-${randomUUID()}@example.test`;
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
  return { sessionId: opened.sessionId, membershipId };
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'sup123-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "SupplyRequestLine" WHERE "supplyRequestId" IN (SELECT id FROM "SupplyRequest" WHERE "businessId" = ANY(businesses));
    DELETE FROM "SupplyRequest" WHERE "businessId" = ANY(businesses);
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
    DELETE FROM "SupplyItem" WHERE "businessId" = ANY(businesses);
    DELETE FROM "Site" WHERE "businessId" = ANY(businesses);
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
