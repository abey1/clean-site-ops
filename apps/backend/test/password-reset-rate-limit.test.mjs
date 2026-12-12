import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PASSWORD_RESET_ADDRESS_LIMIT,
  PASSWORD_RESET_EMAIL_LIMIT,
  PASSWORD_RESET_WINDOW_MS,
  allowPasswordResetAttempt,
  resetPasswordResetRateLimit,
} from "../dist/password-reset-rate-limit.js";

const start = new Date("2026-12-12T00:00:00.000Z");

describe("password reset rate limit", () => {
  it("allows five requests for one email and twenty for one address in an hour", () => {
    resetPasswordResetRateLimit();
    for (let attempt = 0; attempt < PASSWORD_RESET_EMAIL_LIMIT; attempt += 1) {
      assert.equal(allowPasswordResetAttempt("person@example.test", `10.0.0.${attempt}`, start), true);
    }
    assert.equal(
      allowPasswordResetAttempt("person@example.test", "10.0.0.50", start),
      false,
    );

    resetPasswordResetRateLimit();
    for (let attempt = 0; attempt < PASSWORD_RESET_ADDRESS_LIMIT; attempt += 1) {
      assert.equal(
        allowPasswordResetAttempt(`person-${attempt}@example.test`, "10.1.0.1", start),
        true,
      );
    }
    assert.equal(allowPasswordResetAttempt("another@example.test", "10.1.0.1", start), false);

    const openAgain = new Date(start.getTime() + PASSWORD_RESET_WINDOW_MS);
    assert.equal(allowPasswordResetAttempt("another@example.test", "10.1.0.1", openAgain), true);
    resetPasswordResetRateLimit();
  });
});
