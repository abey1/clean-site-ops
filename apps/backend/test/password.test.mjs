import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashPassword, verifyPassword } from "../dist/password.js";

describe("password hash", () => {
  it("matches the original password and rejects a different one", () => {
    const stored = hashPassword("correct-horse");
    assert.equal(stored.includes("correct-horse"), false);
    assert.equal(verifyPassword("correct-horse", stored), true);
    assert.equal(verifyPassword("wrong-horse", stored), false);
    assert.equal(verifyPassword("correct-horse", null), false);
    assert.equal(verifyPassword("correct-horse", "plain-text"), false);
  });
});
