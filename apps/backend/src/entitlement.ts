import {
  LOCAL_SUBSCRIPTION_STATUSES,
  isPlanCode,
  type PlanCode,
} from "@cleaning-platform/billing";
import {
  withBusinessContext,
  type VerifiedBusinessId,
} from "@cleaning-platform/database";

/**
 * Release 1 channel rules. Required on-screen alerts are not a plan channel:
 * every plan keeps them. The PWA does not enforce these rules.
 * The API calls this as app_api. The worker imports the same module and calls
 * it as app_worker after taking the business id from the trusted job.
 */
export const SUBSCRIPTION_PLAN_CHANNELS: Record<PlanCode, NotificationChannels> = {
  BASIC: { notificationCentre: false, push: false },
  BUSINESS: { notificationCentre: true, push: false },
  PROFESSIONAL: { notificationCentre: true, push: true },
};

export type NotificationChannels = {
  notificationCentre: boolean;
  push: boolean;
};

export type SubscriptionStatusValidation = {
  known: boolean;
  operationalAccess: boolean;
};

export type SubscriptionEntitlement = NotificationChannels & {
  operationalAccess: boolean;
};

const deniedChannels: NotificationChannels = {
  notificationCentre: false,
  push: false,
};

/** Only the stored status `active` allows operational access. There is no grace period. */
export function validateSubscriptionStatus(status: string): SubscriptionStatusValidation {
  const known = (LOCAL_SUBSCRIPTION_STATUSES as readonly string[]).includes(status);
  return {
    known,
    operationalAccess: status === "active",
  };
}

/** Plan channel configuration. An unknown plan receives neither channel. */
export function subscriptionPlanChannels(plan: string): NotificationChannels {
  if (!isPlanCode(plan)) {
    return { ...deniedChannels };
  }
  const channels = SUBSCRIPTION_PLAN_CHANNELS[plan];
  return {
    notificationCentre: channels.notificationCentre,
    push: channels.push,
  };
}

/**
 * A channel is allowed only when the status is operational and the plan includes it.
 */
export function evaluateSubscriptionEntitlement(input: {
  status: string;
  plan: string;
}): SubscriptionEntitlement {
  const { operationalAccess } = validateSubscriptionStatus(input.status);
  if (!operationalAccess) {
    return { operationalAccess: false, ...deniedChannels };
  }
  return {
    operationalAccess: true,
    ...subscriptionPlanChannels(input.plan),
  };
}

/**
 * Read this business's subscription after membership has been checked.
 * The caller passes a verified business id. This sets that business context
 * and does not check a role itself.
 */
export async function enforceSubscription(
  businessId: VerifiedBusinessId,
): Promise<SubscriptionEntitlement> {
  return withBusinessContext(businessId, async (tx) => {
    const subscription = await tx.subscription.findUnique({
      where: { businessId },
      select: { status: true, plan: true },
    });
    if (subscription === null) {
      return { operationalAccess: false, ...deniedChannels };
    }
    return evaluateSubscriptionEntitlement({
      status: subscription.status,
      plan: subscription.plan,
    });
  });
}
