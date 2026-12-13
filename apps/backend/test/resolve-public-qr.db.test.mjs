import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"));
const savedKeys = [
  "DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD",
  "PUBLIC_REPORT_DB_PASSWORD", "EMAIL_VERIFICATION_LIFETIME_SECONDS", "INVITATION_LIFETIME_SECONDS",
  "APP_ENV", "APP_PUBLIC_ORIGIN",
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

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");
const { registerOwner } = await import("../dist/register-owner.js");
const { signIn } = await import("../dist/sign-in.js");

const password = "correct-horse";
const publicDb = getPrismaClient("app_public_report");

after(async () => {
  adminCleanup();
  const remaining = Number(adminValue(`SELECT count(*) FROM "User" WHERE email ILIKE 'pub004-%@example.test'`));
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(remaining, 0);
});

describe("public QR resolution", { concurrency: 1, timeout: 120000 }, () => {
  it("resolves one active site code and rejects every other status", async () => {
    const signature = adminValue(
      `SELECT pg_catalog.pg_get_function_identity_arguments(p.oid) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'submit_public_report'`,
    );
    assert.equal(
      signature,
      "p_token_hash text, p_report_type text, p_description text, p_location_detail text, p_reporter_name text, p_reporter_email text, p_reporter_phone text",
    );
    assert.equal(signature.includes("business"), false);
    const comment = adminValue(
      `SELECT pg_catalog.obj_description(p.oid, 'pg_proc') FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'submit_public_report'`,
    );
    assert.equal(
      comment,
      "Anonymous public report. One ACTIVE logical site QRLabel resolves the business. The caller cannot pass a business id.",
    );

    const owner = await openBusiness("owner");
    const away = await openBusiness("away");
    const north = await addSite(owner.businessId, owner.userId, "ND-1", "North Depot");
    const south = await addSite(owner.businessId, owner.userId, "SD-1", "South Depot");
    const activeHash = digest("pub004-active");
    const pendingHash = digest("pub004-pending");
    const retiredHash = digest("pub004-retired");
    const damagedHash = digest("pub004-damaged");
    const southHash = digest("pub004-south");
    await addLabel(north.id, 1, "ACTIVE", activeHash);
    await addLabel(north.id, 2, "PENDING", pendingHash);
    await addLabel(south.id, 1, "RETIRED", retiredHash);
    await addLabel(south.id, 2, "DAMAGED", damagedHash);
    await addLabel(south.id, 3, "ACTIVE", southHash);

    const reportId = await submit(activeHash, "The lobby needs attention");
    const stored = reportText(reportId);
    assert.equal(stored, `${owner.businessId}|${north.id}|CLEANING_ATTENTION|The lobby needs attention`);
    assert.equal(stored.includes(away.businessId), false);

    const southReportId = await submit(southHash, "The kitchen needs attention");
    assert.equal(
      reportText(southReportId),
      `${owner.businessId}|${south.id}|CLEANING_ATTENTION|The kitchen needs attention`,
    );

    for (const hash of [pendingHash, retiredHash, damagedHash, digest("pub004-missing")]) {
      await assert.rejects(
        () => submit(hash, "This must not be stored"),
        /public report token is not an active site label/,
      );
    }
    await assert.rejects(
      () => submit("   ", "This must not be stored"),
      /public report token and description are required/,
    );
    assert.equal(reportCount("This must not be stored"), 0);

    await assert.rejects(
      () => publicDb.$queryRaw`SELECT id FROM "QRLabel" LIMIT 1`,
      /permission denied|row-level security/i,
    );
    await assert.rejects(
      () =>
        publicDb.$queryRaw`
          INSERT INTO "PublicReport" ("businessId", "siteId", "reportType", description)
          VALUES (${away.businessId}::uuid, ${north.id}::uuid, 'CLEANING_ATTENTION', 'Caller chose a business')
        `,
      /row-level security|permission denied/i,
    );
    await assert.rejects(
      () =>
        withBusinessContext(verifiedBusinessId(owner.businessId), (tx) =>
          tx.$queryRaw`
            SELECT public.submit_public_report(
              ${activeHash},
              'CLEANING_ATTENTION',
              'Staff cannot call this',
              NULL,
              NULL,
              NULL,
              NULL
            )
          `,
        ),
      /permission denied/i,
    );
    assert.equal(reportCount("Staff cannot call this"), 0);
    assert.equal(reportCount("Caller chose a business"), 0);
  });
});

async function submit(tokenHash, description) {
  const rows = await publicDb.$queryRaw`
    SELECT public.submit_public_report(
      ${tokenHash},
      'CLEANING_ATTENTION',
      ${description},
      'Entrance',
      NULL,
      NULL,
      NULL
    )::text AS id
  `;
  return rows[0].id;
}

function addLabel(siteId, labelNumber, labelStatus, tokenHash) {
  return withBusinessContext(verifiedBusinessId(siteBusiness(siteId)), (tx) =>
    tx.qRLabel.create({
      data: {
        siteId,
        labelNumber,
        locationDescription: "Depot",
        labelStatus,
        tokenHash,
        keyVersion: 1,
        ...(labelStatus === "ACTIVE" ? { activatedAt: new Date("2026-12-13T00:00:00.000Z") } : {}),
        ...(labelStatus === "RETIRED" ? { retiredAt: new Date("2026-12-13T00:00:00.000Z") } : {}),
      },
      select: { id: true },
    }),
  );
}

function siteBusiness(siteId) {
  return adminValue(`SELECT "businessId"::text FROM "Site" WHERE id = '${siteId}'`);
}

function addSite(businessId, createdByUserId, siteCode, siteName) {
  return withBusinessContext(verifiedBusinessId(businessId), (tx) =>
    tx.site.create({
      data: {
        businessId,
        siteCode,
        siteName,
        addressLine1: "10 North Street",
        suburb: "Adelaide",
        state: "SA",
        postcode: "5000",
        country: "Australia",
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
        createdByUserId,
      },
      select: { id: true },
    }),
  );
}

async function openBusiness(label) {
  const email = `pub004-${label}-${randomUUID()}@example.test`;
  const created = await registerOwner({
    plan: "BASIC",
    name: "Ada Owner",
    email,
    password,
    legalName: "Ada Cleaning Pty Ltd",
    businessEmail: `office-${email}`,
    timezone: "Australia/Adelaide",
  });
  assert.equal(created.outcome, "registered");
  const stored = subscriptionFor(email);
  await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) =>
    tx.subscription.update({ where: { id: stored.id }, data: { status: "active" } }),
  );
  const signedIn = await signIn({ email, password });
  assert.equal(signedIn.outcome, "signed-in");
  const owner = await withBusinessContext(verifiedBusinessId(stored.businessId), (tx) =>
    tx.user.findFirst({ where: { email }, select: { id: true } }),
  );
  return { userId: owner.id, businessId: stored.businessId };
}

function reportText(reportId) {
  return adminValue(
    `SELECT "businessId"::text || '|' || "siteId"::text || '|' || "reportType"::text || '|' || description FROM "PublicReport" WHERE id = '${reportId}'`,
  );
}

function reportCount(description) {
  return Number(adminValue(`SELECT count(*) FROM "PublicReport" WHERE description = '${description.replaceAll("'", "''")}'`));
}

function digest(token) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function subscriptionFor(email) {
  const output = adminValue(
    `SELECT s.id || '|' || b.id FROM "Subscription" s JOIN "Business" b ON b.id = s."businessId" JOIN "UserRole" r ON r."businessId" = b.id JOIN "User" u ON u.id = r."userId" AND r.role = 'BUSINESS_OWNER' WHERE lower(u.email) = lower('${email}')`,
  );
  const [id, businessId] = output.split("|");
  return { id, businessId };
}

function adminValue(sql) {
  return execFileSync(
    "docker",
    ["exec", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-tA", "-c", sql],
    { encoding: "utf8" },
  ).trim();
}

function adminCleanup() {
  const sql = `DO $$
DECLARE ids uuid[]; businesses uuid[];
BEGIN
  SELECT array_agg(id) INTO ids FROM "User" WHERE email ILIKE 'pub004-%@example.test';
  IF ids IS NULL THEN RETURN; END IF;
  SELECT array_agg(DISTINCT "businessId") INTO businesses FROM "UserRole" WHERE "userId" = ANY(ids);
  IF businesses IS NOT NULL THEN
    DELETE FROM "PublicReport" WHERE "businessId" = ANY(businesses);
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
END $$;`;
  execFileSync(
    "docker",
    ["exec", "-i", "cleaning-platform-postgres", "psql", "-U", "cleaning_platform_admin", "-d", "cleaning_platform", "-v", "ON_ERROR_STOP=1"],
    { input: sql, stdio: ["pipe", "pipe", "pipe"] },
  );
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
