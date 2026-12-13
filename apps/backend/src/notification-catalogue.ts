import type { Prisma } from "@cleaning-platform/database";

export const notificationCatalogue = [
  {
    code: "SUPPLY_REQUEST_SUBMITTED",
    name: "Supply request submitted",
    classification: "OPTIONAL",
    titleTemplate: "A supply request was submitted",
    messageTemplate: "A supply request is waiting for review.",
    defaultInAppEnabled: true,
    defaultPushEnabled: false,
    defaultEmailEnabled: false,
  },
  {
    code: "SUPPLY_REQUEST_DECIDED",
    name: "Supply request decided",
    classification: "OPTIONAL",
    titleTemplate: "A supply request was decided",
    messageTemplate: "A supply request has a decision.",
    defaultInAppEnabled: true,
    defaultPushEnabled: false,
    defaultEmailEnabled: false,
  },
  {
    code: "EQUIPMENT_FAULT_REPORTED",
    name: "Equipment fault reported",
    classification: "OPTIONAL",
    titleTemplate: "An equipment fault was reported",
    messageTemplate: "An equipment fault was reported.",
    defaultInAppEnabled: true,
    defaultPushEnabled: false,
    defaultEmailEnabled: false,
  },
  {
    code: "EQUIPMENT_FAULT_COMPLETED",
    name: "Equipment fault completed",
    classification: "OPTIONAL",
    titleTemplate: "An equipment fault was completed",
    messageTemplate: "An equipment fault was completed.",
    defaultInAppEnabled: true,
    defaultPushEnabled: false,
    defaultEmailEnabled: false,
  },
  {
    code: "INSPECTION_RESPONSE_SUBMITTED",
    name: "Inspection response submitted",
    classification: "OPTIONAL",
    titleTemplate: "An inspection response was submitted",
    messageTemplate: "An inspection response is waiting for review.",
    defaultInAppEnabled: true,
    defaultPushEnabled: false,
    defaultEmailEnabled: false,
  },
  {
    code: "PUBLIC_REPORT_RECEIVED",
    name: "Public report received",
    classification: "REQUIRED",
    titleTemplate: "A public report was received",
    messageTemplate: "A public report was received.",
    defaultInAppEnabled: true,
    defaultPushEnabled: false,
    defaultEmailEnabled: false,
  },
  {
    code: "ATTENDANCE_CHECKOUT_REMINDER",
    name: "Attendance checkout reminder",
    classification: "REQUIRED",
    titleTemplate: "Checkout reminder",
    messageTemplate: "The expected finish time has passed.",
    defaultInAppEnabled: true,
    defaultPushEnabled: false,
    defaultEmailEnabled: false,
  },
  {
    code: "MESSAGE_RECEIVED",
    name: "Message received",
    classification: "OPTIONAL",
    titleTemplate: "A message was received",
    messageTemplate: "A new message is waiting.",
    defaultInAppEnabled: true,
    defaultPushEnabled: false,
    defaultEmailEnabled: false,
  },
] as const;

const catalogueCodes = notificationCatalogue.map((type) => type.code);

/** Keep the approved eight types available. Email stays off for every type. */
export async function ensureNotificationCatalogue(tx: Prisma.TransactionClient): Promise<void> {
  for (const type of notificationCatalogue) {
    await tx.notificationType.upsert({
      where: { code: type.code },
      create: { ...type, isActive: true },
      update: { ...type, isActive: true },
    });
  }
}

/** One preference per active catalogue type. Required alerts start enabled. */
export async function createDefaultNotificationPreferences(
  tx: Prisma.TransactionClient,
  userId: string,
  businessId: string,
): Promise<number> {
  await ensureNotificationCatalogue(tx);
  const types = await tx.notificationType.findMany({
    where: { isActive: true, code: { in: [...catalogueCodes] } },
    select: { id: true, classification: true, defaultInAppEnabled: true, defaultPushEnabled: true },
  });
  const created = await tx.notificationPreference.createMany({
    data: types.map((type) => ({
      userId,
      businessId,
      notificationTypeId: type.id,
      inAppEnabled: type.classification === "REQUIRED" ? true : type.defaultInAppEnabled,
      pushEnabled: type.defaultPushEnabled,
      emailEnabled: false,
    })),
    skipDuplicates: true,
  });
  return created.count;
}
