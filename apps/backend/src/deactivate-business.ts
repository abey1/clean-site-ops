import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { appendAuditEvent } from "./audit-event.js";
import { openOwnerBusiness } from "./confirm-subscription-plan.js";
import {
  attemptSubscriptionCancellation,
  cancelLiveSubscription,
  queueSubscriptionCancellation,
  type CancelSubscriptionRequest,
} from "./request-subscription-cancellation.js";

export type DeactivateBusinessResult =
  | { outcome: "deactivated" }
  | { error: "session" | "forbidden" };

/**
 * Mark the business inactive, then ask Stripe to cancel when a subscription id exists.
 * The status change commits before the provider call. Rows stay in place.
 */
export async function deactivateBusiness(
  input: {
    sessionId: unknown;
    membershipId: unknown;
    now?: Date;
  },
  cancel: (input: CancelSubscriptionRequest) => Promise<void> = cancelLiveSubscription,
): Promise<DeactivateBusinessResult> {
  const opened = await openOwnerBusiness(input);
  if ("error" in opened) {
    return opened;
  }
  const prepared = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const business = await tx.business.findUnique({
      where: { id: opened.businessId },
      select: { id: true, status: true },
    });
    if (business === null) {
      throw new Error("The business was not found.");
    }
    if (business.status !== "INACTIVE") {
      await tx.business.update({
        where: { id: business.id },
        data: { status: "INACTIVE" },
      });
      await appendAuditEvent(tx, {
        businessId: opened.businessId,
        actorUserId: opened.userId,
        entityType: "Business",
        entityId: business.id,
        action: "BUSINESS_DEACTIVATED",
        beforeData: { status: business.status },
        afterData: { status: "INACTIVE" },
      });
    }
    return queueSubscriptionCancellation(tx, opened);
  });
  if (prepared.outcome === "ready") {
    await attemptSubscriptionCancellation(prepared.job, cancel);
  }
  return { outcome: "deactivated" };
}
