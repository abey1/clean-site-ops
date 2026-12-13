import { enqueueOutboxEvent } from "@cleaning-platform/backend/outbox";
import { assertProcessLogin } from "./process-login.js";
import { openTrustedBusiness } from "./trusted-business.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CheckoutReminderResult = {
  reminded: number;
};

/**
 * Record one checkout reminder when the snapshotted finish time has passed.
 * The cleaner stays checked in. No checkout time is written.
 * A second run does not send the reminder again.
 */
export async function remindCheckout(input: {
  businessId: string;
  now?: Date;
}): Promise<CheckoutReminderResult> {
  assertProcessLogin("app_worker");
  if (!uuidPattern.test(input.businessId)) {
    throw new Error("The reminder business is not valid.");
  }
  const now = input.now ?? new Date();
  return openTrustedBusiness(input.businessId, async (tx) => {
    const session = await tx.$queryRaw<Array<{ role: string }>>`
      SELECT current_user AS role
    `;
    if (session[0]?.role !== "app_worker") {
      throw new Error("DB_USER must be app_worker");
    }
    const due = await tx.attendance.findMany({
      where: {
        attendanceStatus: "CHECKED_IN",
        reminderSentAt: null,
        expectedFinishAt: { lte: now },
        site: { businessId: input.businessId },
      },
      select: {
        id: true,
        cleanerUserId: true,
        siteId: true,
        expectedFinishAt: true,
      },
    });
    let reminded = 0;
    for (const row of due) {
      const saved = await tx.attendance.updateMany({
        where: { id: row.id, attendanceStatus: "CHECKED_IN", reminderSentAt: null },
        data: { reminderSentAt: now },
      });
      if (saved.count !== 1) continue;
      await enqueueOutboxEvent(tx, {
        businessId: input.businessId,
        eventType: "ATTENDANCE_CHECKOUT_REMINDER",
        entityType: "Attendance",
        entityId: row.id,
        deduplicationKey: `attendance-checkout-reminder:${row.id}`,
        payload: {
          cleanerUserId: row.cleanerUserId,
          siteId: row.siteId,
          expectedFinishAt: row.expectedFinishAt.toISOString(),
        },
      });
      reminded += 1;
    }
    return { reminded };
  });
}
