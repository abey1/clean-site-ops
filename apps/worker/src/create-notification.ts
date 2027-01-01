import type { Prisma } from "@cleaning-platform/database";
import { evaluateSubscriptionEntitlement } from "@cleaning-platform/backend/entitlement";
import { ensureNotificationCatalogue } from "@cleaning-platform/backend/notifications";
import { processOutboxJob } from "./process-outbox-job.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const catalogueEvent: Record<string, string> = {
  SUPPLY_REQUEST_SUBMITTED: "SUPPLY_REQUEST_SUBMITTED",
  SUPPLY_REQUEST_DECIDED: "SUPPLY_REQUEST_DECIDED",
  EQUIPMENT_FAULT_REPORTED: "EQUIPMENT_FAULT_REPORTED",
  EQUIPMENT_FAULT_COMPLETED: "EQUIPMENT_FAULT_COMPLETED",
  INSPECTION_RESPONSE_SUBMITTED: "INSPECTION_RESPONSE_SUBMITTED",
  PUBLIC_REPORT_RECEIVED: "PUBLIC_REPORT_RECEIVED",
  ATTENDANCE_CHECKOUT_REMINDER: "ATTENDANCE_CHECKOUT_REMINDER",
  MESSAGE_SENT: "MESSAGE_RECEIVED",
  MESSAGE_RECEIVED: "MESSAGE_RECEIVED",
};

export type CreatedNotifications = { created: number };

/** Create one notification per eligible recipient after the event has committed. */
export async function createEventNotifications(job: {
  eventId: string;
  businessId: string;
}): Promise<{ outcome: string; created: number }> {
  const processed = await processOutboxJob(job, "create-notification", async (tx) => {
    const event = await tx.outboxEvent.findUnique({
      where: { id: job.eventId },
      select: { eventType: true, entityType: true, entityId: true, payload: true },
    });
    if (event === null) return { created: 0 };
    const code = catalogueEvent[event.eventType];
    if (code === undefined) return { created: 0 };
    await ensureNotificationCatalogue(tx);
    const type = await tx.notificationType.findUnique({
      where: { code },
      select: { id: true, classification: true, titleTemplate: true, messageTemplate: true, isActive: true },
    });
    if (type === null || !type.isActive) return { created: 0 };
    const subscription = await tx.subscription.findUnique({
      where: { businessId: job.businessId },
      select: { status: true, plan: true },
    });
    const entitlement = subscription === null
      ? { operationalAccess: false, notificationCentre: false, push: false }
      : evaluateSubscriptionEntitlement(subscription);
    if (!entitlement.operationalAccess) return { created: 0 };
    const people = await resolveRecipients(tx, event);
    let created = 0;
    for (const userId of people) {
      const membership = await tx.userRole.findFirst({
        where: { userId, businessId: job.businessId, deactivatedAt: null },
        select: { id: true },
      });
      if (membership === null) continue;
      const preference = await tx.notificationPreference.findUnique({
        where: { userId_businessId_notificationTypeId: { userId, businessId: job.businessId, notificationTypeId: type.id } },
        select: { inAppEnabled: true, pushEnabled: true },
      });
      const inApp = type.classification === "REQUIRED" || (entitlement.notificationCentre && preference?.inAppEnabled === true);
      const push = entitlement.push && preference?.pushEnabled === true;
      if (!inApp && !push) continue;
      const notification = await tx.notification.create({
        data: {
          businessId: job.businessId,
          notificationTypeId: type.id,
          recipientUserId: userId,
          title: type.titleTemplate,
          message: type.messageTemplate,
          relatedEntityType: event.entityType,
          relatedEntityId: event.entityId,
        },
        select: { id: true },
      });
      if (inApp) {
        await tx.notificationDelivery.create({
          data: { notificationId: notification.id, channel: "IN_APP", deliveryStatus: "ACCEPTED", sentAt: new Date() },
        });
      }
      if (push) {
        await tx.notificationDelivery.create({
          data: { notificationId: notification.id, channel: "PUSH", deliveryStatus: "PENDING" },
        });
      }
      created += 1;
    }
    return { created };
  });
  return { outcome: processed.outcome, created: processed.outcome === "processed" ? processed.value.created : 0 };
}

async function resolveRecipients(
  tx: Prisma.TransactionClient,
  event: { eventType: string; entityId: string; payload: Prisma.JsonValue | null },
): Promise<string[]> {
  const listed = listedRecipients(event.payload);
  if (listed !== null) return listed;
  const payload = record(event.payload);
  if (event.eventType === "ATTENDANCE_CHECKOUT_REMINDER" && typeof payload.cleanerUserId === "string" && uuidPattern.test(payload.cleanerUserId)) {
    return [payload.cleanerUserId];
  }
  if (event.eventType === "MESSAGE_SENT") {
    const message = await tx.message.findUnique({
      where: { id: event.entityId },
      select: { senderUserId: true, conversation: { select: { participants: { select: { userId: true } } } } },
    });
    if (message === null) return [];
    return message.conversation.participants
      .map((participant) => participant.userId)
      .filter((userId) => userId !== message.senderUserId);
  }
  if (event.eventType === "SUPPLY_REQUEST_DECIDED") {
    const request = await tx.supplyRequest.findUnique({
      where: { id: event.entityId },
      select: { requestedByUserId: true, status: true, businessId: true },
    });
    if (request === null) return [];
    const recipients = [request.requestedByUserId];
    if (request.status === "APPROVED") {
      const receptionists = await tx.userRole.findMany({
        where: { businessId: request.businessId, role: "RECEPTIONIST", deactivatedAt: null },
        select: { userId: true },
      });
      for (const receptionist of receptionists) {
        if (!recipients.includes(receptionist.userId)) recipients.push(receptionist.userId);
      }
    }
    return recipients;
  }
  return [];
}

function listedRecipients(payload: Prisma.JsonValue | null): string[] | null {
  const recordValue = record(payload);
  if (!Array.isArray(recordValue.recipientUserIds)) return null;
  return [...new Set(recordValue.recipientUserIds.filter((item): item is string => typeof item === "string" && uuidPattern.test(item)))];
}

function record(payload: Prisma.JsonValue | null): Record<string, unknown> {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return {};
  return payload;
}
