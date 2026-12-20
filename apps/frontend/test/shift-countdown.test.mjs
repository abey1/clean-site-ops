import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { shiftCountdown } from "../src/features/attendance/shift-countdown.ts";
import { siteTokenFromScan } from "../src/features/attendance/site-token.ts";

describe("shift countdown", () => {
  it("recalculates remaining time from the stored timestamps", () => {
    const checkedInAt = "2026-12-20T03:38:00.000Z";
    const expectedFinishAt = "2026-12-20T06:38:00.000Z";
    const nowMs = Date.parse("2026-12-20T04:55:42.000Z");
    const result = shiftCountdown({
      checkedInAt,
      expectedFinishAt,
      expectedDurationMinutes: 180,
      nowMs,
    });
    assert.equal(result.label, "01:42:18 remaining");
    assert.equal(result.progressPercent, 43);
    assert.equal(result.completed, false);
  });

  it("keeps the cleaner checked in after the expected finish", () => {
    const result = shiftCountdown({
      checkedInAt: "2026-12-20T03:38:00.000Z",
      expectedFinishAt: "2026-12-20T06:38:00.000Z",
      expectedDurationMinutes: 180,
      nowMs: Date.parse("2026-12-20T06:50:35.000Z"),
    });
    assert.equal(result.completed, true);
    assert.equal(result.label, "Shift time completed");
    assert.equal(result.overtimeLabel, "Overtime: 00:12:35");
    assert.equal(result.progressPercent, 100);
  });
});

describe("site QR payload", () => {
  it("reads the token from the printed report URL and from a typed code", () => {
    assert.equal(siteTokenFromScan("http://192.168.1.68:5173/report/site-token-1"), "site-token-1");
    assert.equal(siteTokenFromScan("site-token-1"), "site-token-1");
    assert.equal(siteTokenFromScan("https://example.test/other"), null);
  });
});
