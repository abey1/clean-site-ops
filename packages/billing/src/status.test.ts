import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mapStripeSubscriptionStatus } from "./status.js";

describe("mapStripeSubscriptionStatus", () => {
  it("keeps the five operational statuses", () => {
    assert.equal(mapStripeSubscriptionStatus("active"), "active");
    assert.equal(mapStripeSubscriptionStatus("past_due"), "past_due");
    assert.equal(mapStripeSubscriptionStatus("canceled"), "canceled");
    assert.equal(mapStripeSubscriptionStatus("unpaid"), "unpaid");
    assert.equal(mapStripeSubscriptionStatus("incomplete"), "incomplete");
  });

  it("does not treat a trial, pause, or unknown status as active", () => {
    assert.equal(mapStripeSubscriptionStatus("trialing"), "incomplete");
    assert.equal(mapStripeSubscriptionStatus("paused"), "incomplete");
    assert.equal(mapStripeSubscriptionStatus("incomplete_expired"), "incomplete");
    assert.equal(mapStripeSubscriptionStatus("something_new"), "incomplete");
  });
});
