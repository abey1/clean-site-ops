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

export type SubscriptionUpgradeResult =
  | { outcome: "requested" }
  | { error: "session" | "forbidden" | "plan" | "subscription" };

/**
 * Ask Stripe to move the existing subscription to a higher plan.
 * The stored plan stays unchanged until a verified webhook confirms that price.
 */
export async function requestSubscriptionUpgrade(
  input: {
    sessionId: unknown;
    membershipId: unknown;
    plan: unknown;
    now?: Date;
  },
  upgrade: (input: UpgradeStripeSubscriptionInput) => Promise<void> = upgradeLiveSubscription,
): Promise<SubscriptionUpgradeResult> {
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
  if (!isHigherPlan(current.plan, nextPlan)) {
    return { error: "plan" };
  }
  const billing = readBillingConfig();
  await upgrade({
    subscriptionId: stripeSubscriptionId,
    currentPriceId: priceIdForPlan(billing.plans, current.plan),
    nextPriceId: priceIdForPlan(billing.plans, nextPlan),
    idempotencyKey: upgradeKey(opened.businessId, nextPlan),
  });
  return { outcome: "requested" };
}

function upgradeKey(businessId: string, plan: PlanCode): string {
  return `upgrade-${businessId.toLowerCase()}-${plan}`;
}

async function upgradeLiveSubscription(input: UpgradeStripeSubscriptionInput): Promise<void> {
  const billing = readBillingConfig();
  await upgradeStripeSubscription(createStripeClient(billing.secretKey), input);
}
