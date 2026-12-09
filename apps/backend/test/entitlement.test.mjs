import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateSubscriptionEntitlement,
  subscriptionPlanChannels,
  validateSubscriptionStatus,
} from "../dist/entitlement.js";

const knownInactive = ["incomplete", "past_due", "canceled", "unpaid"];

describe("subscription entitlements", () => {
  it("allows operational access only for active", () => {
    assert.deepEqual(validateSubscriptionStatus("active"), {
      known: true,
      operationalAccess: true,
    });
    for (const status of knownInactive) {
      assert.deepEqual(validateSubscriptionStatus(status), {
        known: true,
        operationalAccess: false,
      });
    }
    for (const status of ["trialing", "paused", "incomplete_expired", "Active", ""]) {
      assert.deepEqual(validateSubscriptionStatus(status), {
        known: false,
        operationalAccess: false,
      });
    }
  });

  it("configures the notification centre and push by plan", () => {
    assert.deepEqual(subscriptionPlanChannels("BASIC"), {
      notificationCentre: false,
      push: false,
    });
    assert.deepEqual(subscriptionPlanChannels("BUSINESS"), {
      notificationCentre: true,
      push: false,
    });
    assert.deepEqual(subscriptionPlanChannels("PROFESSIONAL"), {
      notificationCentre: true,
      push: true,
    });
    assert.deepEqual(subscriptionPlanChannels("ENTERPRISE"), {
      notificationCentre: false,
      push: false,
    });
    const basic = subscriptionPlanChannels("BASIC");
    basic.push = true;
    assert.equal(subscriptionPlanChannels("BASIC").push, false);
  });

  it("denies both channels when a Professional subscription is not active", () => {
    assert.deepEqual(
      evaluateSubscriptionEntitlement({ status: "past_due", plan: "PROFESSIONAL" }),
      { operationalAccess: false, notificationCentre: false, push: false },
    );
    assert.deepEqual(
      evaluateSubscriptionEntitlement({ status: "trialing", plan: "PROFESSIONAL" }),
      { operationalAccess: false, notificationCentre: false, push: false },
    );
    assert.deepEqual(
      evaluateSubscriptionEntitlement({ status: "active", plan: "BASIC" }),
      { operationalAccess: true, notificationCentre: false, push: false },
    );
    assert.deepEqual(
      evaluateSubscriptionEntitlement({ status: "active", plan: "BUSINESS" }),
      { operationalAccess: true, notificationCentre: true, push: false },
    );
    assert.deepEqual(
      evaluateSubscriptionEntitlement({ status: "active", plan: "PROFESSIONAL" }),
      { operationalAccess: true, notificationCentre: true, push: true },
    );
    assert.deepEqual(
      evaluateSubscriptionEntitlement({ status: "active", plan: "ENTERPRISE" }),
      { operationalAccess: true, notificationCentre: false, push: false },
    );
  });
});
