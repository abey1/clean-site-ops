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
const { createInspectionTemplate } = await import("../dist/create-inspection-template.js");
const { issueInspectionTemplate } = await import("../dist/issue-inspection-template.js");
const { registerSiteQr } = await import("../dist/register-site-qr.js");
const { startInspection } = await import("../dist/start-inspection.js");
const { listOpenInspections, recordInspection } = await import("../dist/record-inspection.js");
const { hashPassword } = await import("../dist/password.js");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");
const password = "correct-horse";

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'qlt130-%@example.test'`));
  await closePrismaClients();
  assert.equal(remaining, 0);
});

describe("record an inspection", { concurrency: 1, timeout: 120000 }, () => {
  it("saves the started template version once and refuses a later change", async () => {
    const owner = await openBusiness("owner");
    const sam = await addStaff(owner.businessId, "SUPERVISOR", "Sam Supervisor");
    const pat = await addStaff(owner.businessId, "SUPERVISOR", "Pat Supervisor");
    const north = await addSite(owner.businessId, owner.userId, sam.userId, "North Depot", "ND130");
    const first = await createInspectionTemplate({
      sessionId: owner.sessionId,
      membershipId: owner.membershipId,
      siteId: north.id,
      templateName: "Daily clean",
      items: [
        { itemLabel: "Floors are dry" },
        { itemLabel: "Bins are empty" },
        { itemLabel: "Desks are clear" },
      ],
    });
    assert.equal(first.outcome, "created");
    const registered = await registerSiteQr({ sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: north.id });
    assert.equal(registered.outcome, "registered");
    const started = await startInspection({ sessionId: sam.sessionId, membershipId: sam.membershipId, token: registered.token });
    assert.equal(started.outcome, "started");
    const issued = await issueInspectionTemplate({
      sessionId: owner.sessionId, membershipId: owner.membershipId, siteId: north.id, templateName: "Evening clean", items: [{ itemLabel: "Lights are off" }],
    });
    assert.equal(issued.outcome, "issued");
    const open = await listOpenInspections({ sessionId: sam.sessionId, membershipId: sam.membershipId });
    assert.equal(open.outcome, "listed");
    assert.equal(open.inspections.length, 1);
    assert.equal(open.inspections[0].versionNumber, 1);
    assert.equal(open.inspections[0].items.map((item) => item.itemLabel).join(","), "Floors are dry,Bins are empty,Desks are clear");
    const [floors, bins, desks] = open.inspections[0].items;
    assert.equal((await recordInspection({
      sessionId: owner.sessionId, membershipId: owner.membershipId, inspectionId: started.inspectionId,
      results: [{ templateItemId: floors.templateItemId, outcome: "PASS" }],
    })).error, "forbidden");
    assert.equal((await recordInspection({
      sessionId: pat.sessionId, membershipId: pat.membershipId, inspectionId: started.inspectionId,
      results: fullResults(floors, bins, desks),
    })).error, "missing");
    assert.equal((await recordInspection({
      sessionId: sam.sessionId, membershipId: sam.membershipId, inspectionId: started.inspectionId,
      results: [{ templateItemId: floors.templateItemId, outcome: "PASS" }],
    })).error, "result");
    assert.equal((await recordInspection({
      sessionId: sam.sessionId, membershipId: sam.membershipId, inspectionId: started.inspectionId,
      results: [...fullResults(floors, bins, desks), { templateItemId: randomUUID(), outcome: "PASS" }],
    })).error, "result");
    const recorded = await recordInspection({
      sessionId: sam.sessionId, membershipId: sam.membershipId, inspectionId: started.inspectionId, results: fullResults(floors, bins, desks),
    });
    assert.equal(recorded.outcome, "recorded");
    assert.equal(adminValue(`SELECT status || '|' || "templateId" FROM "Inspection" WHERE id = '${started.inspectionId}'`), `SUBMITTED|${first.templateId}`);
    assert.equal(adminValue(`SELECT string_agg(r.outcome || ':' || coalesce(r."issueNotes", ''), ',' ORDER BY i."sortOrder") FROM "InspectionItemResult" r JOIN "InspectionTemplateItem" i ON i.id = r."templateItemId" WHERE r."inspectionId" = '${started.inspectionId}'`), "PASS:,NEEDS_ATTENTION:Standing water,NOT_APPLICABLE:");
    assert.equal((await recordInspection({
      sessionId: sam.sessionId, membershipId: sam.membershipId, inspectionId: started.inspectionId, results: fullResults(floors, bins, desks).map((result) => ({ ...result, outcome: "PASS", issueNotes: "Changed" })),
    })).error, "closed");
    assert.equal(adminValue(`SELECT string_agg(r.outcome || ':' || coalesce(r."issueNotes", ''), ',' ORDER BY i."sortOrder") FROM "InspectionItemResult" r JOIN "InspectionTemplateItem" i ON i.id = r."templateItemId" WHERE r."inspectionId" = '${started.inspectionId}'`), "PASS:,NEEDS_ATTENTION:Standing water,NOT_APPLICABLE:");
    assert.equal((await listOpenInspections({ sessionId: sam.sessionId, membershipId: sam.membershipId })).inspections.length, 0);
  });
});

function fullResults(floors, bins, desks) {
  return [
    { templateItemId: floors.templateItemId, outcome: "PASS" },
    { templateItemId: bins.templateItemId, outcome: "NEEDS_ATTENTION", issueNotes: "Standing water" },
    { templateItemId: desks.templateItemId, outcome: "NOT_APPLICABLE" },
  ];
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
  const email = `qlt130-${label}-${randomUUID()}@example.test`;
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
  const email = `qlt130-${role.toLowerCase()}-${randomUUID()}@example.test`;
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
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'qlt130-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "InspectionItemResult" WHERE "inspectionId" IN (SELECT id FROM "Inspection" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "Inspection" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "InspectionTemplateItem" WHERE "templateId" IN (SELECT id FROM "InspectionTemplate" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses)));
    DELETE FROM "InspectionTemplate" WHERE "siteId" IN (SELECT id FROM "Site" WHERE "businessId" = ANY(businesses));
    DELETE FROM "AuditEvent" WHERE "businessId" = ANY(businesses);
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
