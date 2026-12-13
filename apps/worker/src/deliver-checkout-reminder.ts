import { openTrustedBusiness } from "./trusted-business.js";
import { assertProcessLogin } from "./process-login.js";
import { createEventNotifications } from "./create-notification.js";
import { publishCommittedOutbox } from "./outbox-publisher.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Turn a committed checkout reminder into the required in-app alert. No email is sent. */
export async function deliverCheckoutReminders(input: { businessId: string }): Promise<{ delivered: number }> {
  assertProcessLogin("app_worker");
  if (!uuidPattern.test(input.businessId)) {
    throw new Error("The reminder business is not valid.");
  }
  const pending = await openTrustedBusiness(input.businessId, (tx) =>
    tx.outboxEvent.findMany({
      where: {
        businessId: input.businessId,
        eventType: "ATTENDANCE_CHECKOUT_REMINDER",
        status: { in: ["PENDING", "PUBLISHED"] },
      },
      select: { id: true, status: true },
    }),
  );
  let delivered = 0;
  for (const event of pending) {
    if (event.status === "PENDING") {
      const published = await publishCommittedOutbox({ eventId: event.id, businessId: input.businessId });
      if (published.outcome === "unpublished") continue;
    }
    const created = await createEventNotifications({ eventId: event.id, businessId: input.businessId });
    delivered += created.created;
  }
  return { delivered };
}
