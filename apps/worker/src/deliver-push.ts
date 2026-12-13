import { evaluateSubscriptionEntitlement } from "@cleaning-platform/backend/entitlement";
import { assertProcessLogin } from "./process-login.js";
import { recordDeliveryRetry } from "./record-job-retry.js";
import { retryDelayMs } from "./retry-schedule.js";
import { openTrustedBusiness } from "./trusted-business.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PushMessage = {
  endpoint: string;
  title: string;
  message: string;
};

/** The provider accepted the alert, or the attempt can be tried again. Seeing the alert is separate. */
export type PushSender = (message: PushMessage) => Promise<"accepted" | "retry">;

let sendPush: PushSender = async () => "accepted";

/** Tests replace the provider. The endpoint is not logged. */
export function setPushSender(next: PushSender): void {
  sendPush = next;
}

export function resetPushSender(): void {
  sendPush = async () => "accepted";
}

type PendingPush = {
  id: string;
  attemptCount: number;
  updatedAt: Date;
  notification: {
    title: string;
    message: string;
    recipientUserId: string;
    notificationTypeId: string;
  };
};

function retryDue(attemptCount: number, updatedAt: Date, now: Date): boolean {
  if (attemptCount <= 0) return true;
  return updatedAt.getTime() + retryDelayMs(attemptCount, () => 0) <= now.getTime();
}

/** Send pending push alerts on Professional when that person enabled push. Email is never sent. */
export async function deliverPushNotifications(input: { businessId: string; now?: Date }): Promise<{ delivered: number }> {
  assertProcessLogin("app_worker");
  if (!uuidPattern.test(input.businessId)) throw new Error("The push business is not valid.");
  const now = input.now ?? new Date();
  const pending = await openTrustedBusiness(input.businessId, async (tx) => {
    const subscription = await tx.subscription.findUnique({
      where: { businessId: input.businessId },
      select: { status: true, plan: true },
    });
    const entitlement = subscription === null
      ? { operationalAccess: false, push: false }
      : evaluateSubscriptionEntitlement(subscription);
    if (!entitlement.operationalAccess || !entitlement.push) return [];
    return tx.notificationDelivery.findMany({
      where: { channel: "PUSH", deliveryStatus: "PENDING", notification: { businessId: input.businessId } },
      select: {
        id: true,
        attemptCount: true,
        updatedAt: true,
        notification: { select: { title: true, message: true, recipientUserId: true, notificationTypeId: true } },
      },
    });
  });
  let delivered = 0;
  for (const row of pending) {
    if (!retryDue(row.attemptCount, row.updatedAt, now)) continue;
    delivered += await deliverOne(input.businessId, row, now);
  }
  return { delivered };
}

async function deliverOne(businessId: string, row: PendingPush, now: Date): Promise<number> {
  const devices = await openTrustedBusiness(businessId, async (tx) => {
    const preference = await tx.notificationPreference.findUnique({
      where: {
        userId_businessId_notificationTypeId: {
          userId: row.notification.recipientUserId,
          businessId,
          notificationTypeId: row.notification.notificationTypeId,
        },
      },
      select: { pushEnabled: true },
    });
    if (preference?.pushEnabled !== true) return [];
    return tx.pushSubscription.findMany({
      where: { userId: row.notification.recipientUserId, revokedAt: null },
      select: { id: true, endpoint: true },
    });
  });
  if (devices.length === 0) return 0;
  let acceptedDevice: string | null = null;
  for (const device of devices) {
    const result = await sendPush({
      endpoint: device.endpoint,
      title: row.notification.title,
      message: row.notification.message,
    }).catch(() => "retry" as const);
    if (result === "accepted") {
      acceptedDevice = device.id;
      break;
    }
  }
  if (acceptedDevice === null) {
    await recordDeliveryRetry({ businessId, deliveryId: row.id });
    return 0;
  }
  const saved = await openTrustedBusiness(businessId, async (tx) => {
    const updated = await tx.notificationDelivery.updateMany({
      where: {
        id: row.id,
        channel: "PUSH",
        deliveryStatus: "PENDING",
        notification: { businessId },
      },
      data: { deliveryStatus: "ACCEPTED", sentAt: now, pushSubscriptionId: acceptedDevice, lastError: null },
    });
    if (updated.count !== 1) return 0;
    await tx.pushSubscription.updateMany({
      where: { id: acceptedDevice, revokedAt: null },
      data: { lastUsedAt: now },
    });
    return 1;
  });
  return saved;
}
