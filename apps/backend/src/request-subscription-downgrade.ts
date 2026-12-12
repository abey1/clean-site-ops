import {
  createStripeClient,
  isHigherPlan,
  isPlanCode,
  priceIdForPlan,
  readBillingConfig,
  upgradeStripeSubscription,
  type PlanCode,
  type UpgradeStripeSubscriptionInput,
} from "@cleaning-platform/billing";
import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { openOwnerBusiness } from "./confirm-subscription-plan.js";

export type SubscriptionDowngradeResult =
  | { outcome: "requested" }
  | { error: "session" | "forbidden" | "plan" | "subscription" };

/**
 * Ask Stripe to move the existing subscription to a lower plan.
 * The stored plan, and the channels read from it, stay unchanged until a
 * verified webhook confirms that price.
 */
export async function requestSubscriptionDowngrade(
  input: {
    sessionId: unknown;
    membershipId: unknown;
    plan: unknown;
    now?: Date;
  },
  downgrade: (input: UpgradeStripeSubscriptionInput) => Promise<void> = downgradeLiveSubscription,
): Promise<SubscriptionDowngradeResult> {
  const opened = await openOwnerBusiness(input);
  if ("error" in opened) {
    return opened;
  }
  const nextPlan = typeof input.plan === "string" && isPlanCode(input.plan) ? input.plan : null;
  if (nextPlan === null) {
    return { error: "plan" };
  }
  const current = await withBusinessContext(verifiedBusinessId(opened.businessId), (tx) =>
    tx.subscription.findUnique({
      where: { businessId: opened.businessId },
      select: { plan: true, status: true, stripeSubscriptionId: true },
    }),
  );
  const stripeSubscriptionId = current?.stripeSubscriptionId ?? null;
  if (
    current === null ||
    !isPlanCode(current.plan) ||
    current.status === "canceled" ||
    stripeSubscriptionId === null ||
    !stripeSubscriptionId.startsWith("sub_")
  ) {
    return { error: "subscription" };
  }
  if (!isHigherPlan(nextPlan, current.plan)) {
    return { error: "plan" };
  }
  const billing = readBillingConfig();
  await downgrade({
    subscriptionId: stripeSubscriptionId,
    currentPriceId: priceIdForPlan(billing.plans, current.plan),
    nextPriceId: priceIdForPlan(billing.plans, nextPlan),
    idempotencyKey: downgradeKey(opened.businessId, nextPlan),
  });
  return { outcome: "requested" };
}

function downgradeKey(businessId: string, plan: PlanCode): string {
  return `downgrade-${businessId.toLowerCase()}-${plan}`;
}

async function downgradeLiveSubscription(input: UpgradeStripeSubscriptionInput): Promise<void> {
  const billing = readBillingConfig();
  await upgradeStripeSubscription(createStripeClient(billing.secretKey), input);
}
