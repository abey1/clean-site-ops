import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  accountTokenExpiresAt,
  accountTokenLifetimeSeconds,
  createAccountToken,
  hashAccountToken,
} from "../dist/account-token.js";

describe("account token values", () => {
  it("creates a random token and stores only its hash", () => {
    const first = createAccountToken();
    const second = createAccountToken();
    assert.notEqual(first, second);
    assert.equal(first.length > 40, true);
    const hash = hashAccountToken(first);
    assert.equal(hash, hashAccountToken(first));
    assert.equal(hash.length, 64);
    assert.match(hash, /^[0-9a-f]{64}$/);
    assert.equal(hash.includes(first), false);
    assert.notEqual(hash, first);
  });

  it("fixes expiresAt from the lifetime at issue time", () => {
    const issuedAt = new Date("2026-12-09T00:00:00.000Z");
    assert.equal(
      accountTokenExpiresAt(86400, issuedAt).toISOString(),
      "2026-12-10T00:00:00.000Z",
    );
    assert.equal(
      accountTokenExpiresAt(3600, issuedAt).toISOString(),
      "2026-12-09T01:00:00.000Z",
    );
    assert.throws(
      () => accountTokenExpiresAt(0, issuedAt),
      /positive whole number of seconds/,
    );
    assert.throws(
      () => accountTokenExpiresAt(1.5, issuedAt),
      /positive whole number of seconds/,
    );
  });

  it("uses the verification and reset lifetimes and not the invitation lifetime", () => {
    const lifetimes = {
      emailVerificationLifetimeSeconds: 86400,
      passwordResetLifetimeSeconds: 3600,
      invitationLifetimeSeconds: 604800,
    };
    assert.equal(accountTokenLifetimeSeconds("EMAIL_VERIFICATION", lifetimes), 86400);
    assert.equal(accountTokenLifetimeSeconds("PASSWORD_RESET", lifetimes), 3600);
  });
});
