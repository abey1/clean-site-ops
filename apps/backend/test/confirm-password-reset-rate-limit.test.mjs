import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PASSWORD_RESET_CONFIRM_ADDRESS_LIMIT,
  PASSWORD_RESET_CONFIRM_TOKEN_LIMIT,
  PASSWORD_RESET_CONFIRM_WINDOW_MS,
  allowPasswordResetConfirm,
  resetPasswordResetConfirmLimit,
} from "../dist/confirm-password-reset-rate-limit.js";

const start = new Date("2026-12-12T00:00:00.000Z");

describe("password reset confirm rate limit", () => {
  it("allows five attempts for one token and twenty for one address in an hour", () => {
    resetPasswordResetConfirmLimit();
    for (let attempt = 0; attempt < PASSWORD_RESET_CONFIRM_TOKEN_LIMIT; attempt += 1) {
      assert.equal(allowPasswordResetConfirm("hash-one", `10.9.0.${attempt}`, start), true);
    }
    assert.equal(allowPasswordResetConfirm("hash-one", "10.9.0.50", start), false);

    resetPasswordResetConfirmLimit();
    for (let attempt = 0; attempt < PASSWORD_RESET_CONFIRM_ADDRESS_LIMIT; attempt += 1) {
      assert.equal(allowPasswordResetConfirm(`hash-${attempt}`, "10.9.1.1", start), true);
    }
    assert.equal(allowPasswordResetConfirm("hash-fresh", "10.9.1.1", start), false);

    const openAgain = new Date(start.getTime() + PASSWORD_RESET_CONFIRM_WINDOW_MS);
    assert.equal(allowPasswordResetConfirm("hash-fresh", "10.9.1.1", openAgain), true);
    resetPasswordResetConfirmLimit();
  });
});
