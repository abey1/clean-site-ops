import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fileValues = readEnvFile(
  resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"),
);
const saved = new Map(
  ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD"].map((key) => [
    key,
    process.env[key],
  ]),
);
const rolePassword = {
  app_api: fileValues.POSTGRES_API_PASSWORD || "",
  app_worker: fileValues.POSTGRES_WORKER_PASSWORD || "",
  app_reporting: fileValues.POSTGRES_REPORTING_PASSWORD || "",
};
useRole("app_api");

const { closePrismaClients, getPrismaClient, verifiedBusinessId, withBusinessContext } =
  await import("@cleaning-platform/database");

const createdUsers = [];
const createdBusinesses = [];
const writers = ["app_api", "app_worker"];

after(async () => {
  useRole("app_api");
  await cleanup();
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("cross-tenant isolation", { timeout: 30000 }, () => {
  it("returns no rows and rejects writes when the business context is missing, blank, or nil", async () => {
    const north = await createBusiness("North office");
    const south = await createBusiness("South office");

    for (const role of writers) {
      useRole(role);
      const hidden = await getPrismaClient(role).$transaction(async (tx) => {
        return tx.business.findMany({
          where: { id: { in: [north, south] } },
          select: { id: true },
        });
      });
      assert.deepEqual(hidden, []);

      await assert.rejects(() => insertBusiness(role, null));
      await assert.rejects(() => renameBusiness(role, north, null));
      await assert.rejects(() => insertBusiness(role, ""));
      await assert.rejects(() => insertBusiness(role, "00000000-0000-0000-0000-000000000000"));

      for (const setting of ["", "00000000-0000-0000-0000-000000000000"]) {
        const blanked = await getPrismaClient(role).$transaction(async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.business_id', ${setting}, true)`;
          return tx.business.findMany({
            where: { id: { in: [north, south] } },
            select: { id: true },
          });
        });
        assert.deepEqual(blanked, []);
      }
    }

    useRole("app_reporting");
    const reported = await getPrismaClient("app_reporting").$transaction(async (tx) => {
      return tx.business.findMany({
        where: { id: { in: [north, south] } },
        select: { id: true },
      });
    });
    assert.deepEqual(reported, []);

    useRole("app_api");
    assert.equal(await legalName(north), "North office");
    assert.equal(await legalName(south), "South office");
  });

  it("hides the other business and rejects a write that would store it", async () => {
    const user = await createUser();
    const north = await createBusiness("North office");
    const south = await createBusiness("South office");
    const membershipId = await addRole(user.id, north, "CLEANER");

    for (const role of writers) {
      useRole(role);
      const visible = await withBusinessContext(verifiedBusinessId(north), async (tx) => {
        const own = await tx.business.findUnique({
          where: { id: north },
          select: { id: true },
        });
        const other = await tx.business.findUnique({
          where: { id: south },
          select: { id: true },
        });
        const renamed = await tx.business.updateMany({
          where: { id: south },
          data: { legalName: "Hijacked office" },
        });
        return { own, other, renamed: renamed.count };
      });
      assert.equal(visible.own?.id, north);
      assert.equal(visible.other, null);
      assert.equal(visible.renamed, 0);

      await assert.rejects(() =>
        withBusinessContext(verifiedBusinessId(north), async (tx) => {
          await tx.userRole.create({
            data: { userId: user.id, businessId: south, role: "SUPERVISOR" },
          });
        }),
      );
      await assert.rejects(() =>
        withBusinessContext(verifiedBusinessId(north), async (tx) => {
          await tx.userRole.update({
            where: { id: membershipId },
            data: { businessId: south },
          });
        }),
      );
    }

    useRole("app_reporting");
    const reported = await withBusinessContext(verifiedBusinessId(north), async (tx) => {
      const own = await tx.business.findUnique({ where: { id: north }, select: { id: true } });
      const other = await tx.business.findUnique({ where: { id: south }, select: { id: true } });
      return { own, other };
    });
    assert.equal(reported.own?.id, north);
    assert.equal(reported.other, null);

    useRole("app_api");
    const stayed = await withBusinessContext(verifiedBusinessId(north), async (tx) => {
      return tx.userRole.findUnique({
        where: { id: membershipId },
        select: { businessId: true },
      });
    });
    const copied = await withBusinessContext(verifiedBusinessId(south), async (tx) => {
      return tx.userRole.findMany({ where: { userId: user.id }, select: { id: true } });
    });
    assert.equal(stayed?.businessId, north);
    assert.deepEqual(copied, []);
    assert.equal(await legalName(south), "South office");
  });
});

async function insertBusiness(role, setting) {
  const id = randomUUID();
  await getPrismaClient(role).$transaction(async (tx) => {
    if (setting !== null) {
      await tx.$executeRaw`SELECT set_config('app.business_id', ${setting}, true)`;
    }
    await tx.business.create({
      data: {
        id,
        legalName: "Intruder office",
        businessEmail: `sec003-intruder-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
  });
}

async function renameBusiness(role, businessId, setting) {
  await getPrismaClient(role).$transaction(async (tx) => {
    if (setting !== null) {
      await tx.$executeRaw`SELECT set_config('app.business_id', ${setting}, true)`;
    }
    await tx.business.update({
      where: { id: businessId },
      data: { legalName: "Hijacked office" },
    });
  });
}

async function legalName(businessId) {
  const business = await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    return tx.business.findUnique({
      where: { id: businessId },
      select: { legalName: true },
    });
  });
  return business?.legalName ?? null;
}

async function createUser() {
  const id = randomUUID();
  await getPrismaClient("app_api").user.create({
    data: {
      id,
      name: "Isolation test",
      email: `sec003-${id}@example.test`,
      accountStatus: "ACTIVE",
    },
  });
  createdUsers.push(id);
  return { id };
}

async function createBusiness(legalNameValue) {
  const id = randomUUID();
  await withBusinessContext(verifiedBusinessId(id), async (tx) => {
    await tx.business.create({
      data: {
        id,
        legalName: legalNameValue,
        businessEmail: `sec003-${id}@example.test`,
        timezone: "Australia/Adelaide",
        status: "ACTIVE",
      },
    });
  });
  createdBusinesses.push(id);
  return id;
}

async function addRole(userId, businessId, role) {
  return withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
    const created = await tx.userRole.create({
      data: { userId, businessId, role },
      select: { id: true },
    });
    return created.id;
  });
}

async function cleanup() {
  const prisma = getPrismaClient("app_api");
  for (const businessId of createdBusinesses) {
    try {
      await withBusinessContext(verifiedBusinessId(businessId), async (tx) => {
        await tx.userRole.deleteMany({ where: { businessId } });
        await tx.business.delete({ where: { id: businessId } });
      });
    } catch {
      execFileSync(
        "docker",
        [
          "exec",
          "cleaning-platform-postgres",
          "psql",
          "-U",
          "cleaning_platform_admin",
          "-d",
          "cleaning_platform",
          "-v",
          "ON_ERROR_STOP=1",
          "-c",
          `DELETE FROM "UserRole" WHERE "businessId" = '${businessId}'; DELETE FROM "Business" WHERE id = '${businessId}';`,
        ],
        { stdio: "pipe" },
      );
    }
  }
  if (createdUsers.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
  }
  const remainingUsers = await prisma.user.count({
    where: { email: { startsWith: "sec003-" } },
  });
  if (remainingUsers !== 0) {
    throw new Error(`Expected no sec003 users, found ${remainingUsers}.`);
  }
}

function useRole(role) {
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
  process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
  process.env.DB_USER = role;
  process.env.DB_PASSWORD = rolePassword[role];
  delete process.env.DATABASE_URL;
}

function readEnvFile(path) {
  let text = "";
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return {};
  }
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}
