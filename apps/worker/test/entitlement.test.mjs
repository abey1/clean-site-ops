import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateSubscriptionEntitlement } from "@cleaning-platform/backend/entitlement";

describe("worker entitlement import", () => {
  it("uses the same evaluation as the API", () => {
    assert.deepEqual(
      evaluateSubscriptionEntitlement({ status: "active", plan: "PROFESSIONAL" }),
      { operationalAccess: true, notificationCentre: true, push: true },
    );
    assert.deepEqual(
      evaluateSubscriptionEntitlement({ status: "unpaid", plan: "PROFESSIONAL" }),
      { operationalAccess: false, notificationCentre: false, push: false },
    );
  });
});
