import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const fileValues = readEnvFile(
  resolve(dirname(fileURLToPath(import.meta.url)), "../../..", ".env"),
);

const saved = new Map(
  ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD"].map((key) => [
    key,
    process.env[key],
  ]),
);

process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = fileValues.POSTGRES_HOST_PORT || "5432";
process.env.DB_NAME = fileValues.POSTGRES_DB || "cleaning_platform";
process.env.DB_USER = "app_api";
process.env.DB_PASSWORD = fileValues.POSTGRES_API_PASSWORD || "";
delete process.env.DATABASE_URL;

const { closePrismaClients, getPrismaClient } = await import(
  "@cleaning-platform/database"
);
const { consumeAccountToken, hashAccountToken, issueAccountToken } = await import(
  "../dist/account-token.js"
);

after(async () => {
  await closePrismaClients();
  for (const [key, value] of saved) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe("account token rows", { timeout: 20000 }, () => {
  it("issues, replaces, and consumes a token without keeping the raw value", async () => {
    const prisma = getPrismaClient("app_api");
    const userId = randomUUID();
    const email = `auth013-${userId}@example.test`;
    let failure = null;
    try {
      await prisma.$transaction(async (tx) => {
        try {
          await tx.user.create({
            data: {
              id: userId,
              name: "Account token test",
              email,
              accountStatus: "ACTIVE",
            },
          });
          const issuedAt = new Date("2026-12-09T00:00:00.000Z");
          const issued = await issueAccountToken(
            {
              userId,
              purpose: "EMAIL_VERIFICATION",
              lifetimeSeconds: 86400,
              issuedAt,
            },
            tx,
          );
          const live = await tx.accountToken.findMany({
            where: { userId, purpose: "EMAIL_VERIFICATION", usedAt: null, revokedAt: null },
          });
          assert.equal(live.length, 1);
          assert.equal(live[0].tokenHash, hashAccountToken(issued.token));
          assert.equal(live[0].tokenHash.includes(issued.token), false);
          assert.equal(live[0].expiresAt.toISOString(), "2026-12-10T00:00:00.000Z");
          assert.equal(
            await tx.invitation.count({ where: { invitedEmail: email } }),
            0,
          );

          const replacement = await issueAccountToken(
            {
              userId,
              purpose: "EMAIL_VERIFICATION",
              lifetimeSeconds: 3600,
              issuedAt: new Date("2026-12-09T02:00:00.000Z"),
            },
            tx,
          );
          const rows = await tx.accountToken.findMany({
            where: { userId, purpose: "EMAIL_VERIFICATION" },
            orderBy: { createdAt: "asc" },
          });
          assert.equal(rows.length, 2);
          assert.equal(rows[0].revokedAt?.toISOString(), "2026-12-09T02:00:00.000Z");
          assert.equal(rows[0].expiresAt.toISOString(), "2026-12-10T00:00:00.000Z");
          assert.equal(rows[1].tokenHash, hashAccountToken(replacement.token));
          assert.equal(rows[1].usedAt, null);
          assert.equal(rows[1].revokedAt, null);

          const reset = await issueAccountToken(
            {
              userId,
              purpose: "PASSWORD_RESET",
              lifetimeSeconds: 3600,
              issuedAt,
            },
            tx,
          );
          const verificationStillLive = await tx.accountToken.count({
            where: {
              userId,
              purpose: "EMAIL_VERIFICATION",
              tokenHash: hashAccountToken(replacement.token),
              usedAt: null,
              revokedAt: null,
            },
          });
          assert.equal(verificationStillLive, 1);

          assert.equal(
            await consumeAccountToken(
              {
                token: issued.token,
                purpose: "EMAIL_VERIFICATION",
                consumedAt: new Date("2026-12-09T03:00:00.000Z"),
              },
              tx,
            ),
            null,
          );
          assert.equal(
            await consumeAccountToken(
              {
                token: replacement.token,
                purpose: "PASSWORD_RESET",
                consumedAt: new Date("2026-12-09T03:00:00.000Z"),
              },
              tx,
            ),
            null,
          );
          const consumed = await consumeAccountToken(
            {
              token: replacement.token,
              purpose: "EMAIL_VERIFICATION",
              consumedAt: new Date("2026-12-09T02:30:00.000Z"),
            },
            tx,
          );
          assert.deepEqual(consumed, { userId });
          assert.equal(
            await consumeAccountToken(
              {
                token: replacement.token,
                purpose: "EMAIL_VERIFICATION",
                consumedAt: new Date("2026-12-09T02:31:00.000Z"),
              },
              tx,
            ),
            null,
          );

          const expired = await consumeAccountToken(
            {
              token: reset.token,
              purpose: "PASSWORD_RESET",
              consumedAt: new Date("2026-12-09T01:00:00.000Z"),
            },
            tx,
          );
          assert.equal(expired, null);
          const resetStillUnused = await tx.accountToken.count({
            where: { tokenHash: hashAccountToken(reset.token), usedAt: null, revokedAt: null },
          });
          assert.equal(resetStillUnused, 1);
          const usedReset = await consumeAccountToken(
            {
              token: reset.token,
              purpose: "PASSWORD_RESET",
              consumedAt: new Date("2026-12-09T00:59:59.000Z"),
            },
            tx,
          );
          assert.deepEqual(usedReset, { userId });

          await assert.rejects(
            () => tx.accountToken.deleteMany({ where: { userId } }),
            (error) => {
              assert.equal(error instanceof Error, true);
              assert.equal(error.message.includes(issued.token), false);
              assert.equal(error.message.includes(replacement.token), false);
              assert.equal(error.message.includes(reset.token), false);
              return true;
            },
          );
        } catch (error) {
          failure = error;
        }
        throw new Error("rollback");
      });
    } catch (error) {
      if (!(error instanceof Error) || error.message !== "rollback") {
        throw error;
      }
    }
    if (failure) {
      throw failure;
    }
    assert.equal(await prisma.user.findUnique({ where: { id: userId } }), null);
  });

  it("keeps one live token when two issues run together", async () => {
    const prisma = getPrismaClient("app_api");
    const userId = randomUUID();
    const email = `auth013-race-${userId}@example.test`;
    await prisma.user.create({
      data: {
        id: userId,
        name: "Account token race",
        email,
        accountStatus: "ACTIVE",
      },
    });
    try {
      const results = await Promise.allSettled([
        issueAccountToken({
          userId,
          purpose: "EMAIL_VERIFICATION",
          lifetimeSeconds: 86400,
        }),
        issueAccountToken({
          userId,
          purpose: "EMAIL_VERIFICATION",
          lifetimeSeconds: 86400,
        }),
      ]);
      for (const result of results) {
        if (result.status === "rejected") {
          assert.equal(result.reason instanceof Error, true);
          assert.equal(result.reason.message, "The account token could not be issued.");
        }
      }
      const live = await prisma.accountToken.findMany({
        where: { userId, purpose: "EMAIL_VERIFICATION", usedAt: null, revokedAt: null },
      });
      assert.equal(live.length, 1);
      const fulfilled = results.filter((result) => result.status === "fulfilled");
      assert.equal(fulfilled.length >= 1, true);
      const liveHashes = new Set(live.map((row) => row.tokenHash));
      assert.equal(
        fulfilled.some((result) => liveHashes.has(hashAccountToken(result.value.token))),
        true,
      );
    } finally {
      deleteTokenFixture(userId);
    }
    assert.equal(await prisma.user.findUnique({ where: { id: userId } }), null);
  });
});

function deleteTokenFixture(userId) {
  if (!uuidPattern.test(userId)) {
    throw new Error("Refusing to clean up an account-token fixture without a UUID.");
  }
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
      `DELETE FROM "AccountToken" WHERE "userId" = '${userId}'; DELETE FROM "User" WHERE id = '${userId}';`,
    ],
    { stdio: "pipe" },
  );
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
    if (trimmed === "" || trimmed.startsWith("#")) {
      continue;
    }
    const separator = trimmed.indexOf("=");
    if (separator === -1) {
      continue;
    }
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
