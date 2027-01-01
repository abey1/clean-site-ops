import { closePrismaClients, getPrismaClient } from "@cleaning-platform/database";

import { loadRootEnv } from "./config.js";
import { BUSINESSES } from "./fixtures/businesses.js";
import { fixtureId } from "./ids.js";
import { assertSafeDevelopmentTarget } from "./safety.js";
import { withSeedBusinessContext } from "./context.js";

loadRootEnv();
await assertSafeDevelopmentTarget();
const prisma = getPrismaClient("app_api");
const totals: Record<string, number> = {
  User: await prisma.user.count(),
  AccountToken: await prisma.accountToken.count(),
  AuthSession: await prisma.authSession.count(),
  NotificationType: await prisma.notificationType.count(),
  PushSubscription: await prisma.pushSubscription.count(),
  ProcessedEvent: await prisma.processedEvent.count(),
};

for (const fixture of BUSINESSES) {
  const businessId = fixtureId(`business:${fixture.key}`);
  const counts = await withSeedBusinessContext(businessId, async (tx) => ({
    Business: await tx.business.count({ where: { id: businessId } }),
    UserRole: await tx.userRole.count({ where: { businessId } }),
    BusinessOwnerProfile: await tx.businessOwnerProfile.count({ where: { businessId } }),
    SupervisorProfile: await tx.supervisorProfile.count({ where: { businessId } }),
    ReceptionistProfile: await tx.receptionistProfile.count({ where: { businessId } }),
    CleanerProfile: await tx.cleanerProfile.count({ where: { businessId } }),
    Subscription: await tx.subscription.count({ where: { businessId } }),
    Site: await tx.site.count({ where: { businessId } }),
    ShiftSchedule: await tx.shiftSchedule.count({ where: { site: { businessId } } }),
    SiteAssignment: await tx.siteAssignment.count({ where: { shiftSchedule: { site: { businessId } } } }),
    Attendance: await tx.attendance.count({ where: { site: { businessId } } }),
    QRLabel: await tx.qRLabel.count({ where: { site: { businessId } } }),
    QRReplacement: await tx.qRReplacement.count({ where: { site: { businessId } } }),
    Equipment: await tx.equipment.count({ where: { businessId } }),
    EquipmentQRLabel: await tx.equipmentQRLabel.count({ where: { equipment: { businessId } } }),
    EquipmentFault: await tx.equipmentFault.count({ where: { site: { businessId } } }),
    SupplyItem: await tx.supplyItem.count({ where: { businessId } }),
    SupplyRequest: await tx.supplyRequest.count({ where: { businessId } }),
    SupplyRequestLine: await tx.supplyRequestLine.count({ where: { supplyRequest: { businessId } } }),
    InspectionTemplate: await tx.inspectionTemplate.count({ where: { site: { businessId } } }),
    InspectionTemplateItem: await tx.inspectionTemplateItem.count({ where: { template: { site: { businessId } } } }),
    Inspection: await tx.inspection.count({ where: { site: { businessId } } }),
    InspectionItemResult: await tx.inspectionItemResult.count({ where: { inspection: { site: { businessId } } } }),
    InspectionResponse: await tx.inspectionResponse.count({ where: { item: { inspection: { site: { businessId } } } } }),
    PublicReport: await tx.publicReport.count({ where: { businessId } }),
    Attachment: await tx.attachment.count({ where: { businessId } }),
    AuditEvent: await tx.auditEvent.count({ where: { businessId } }),
    Invitation: await tx.invitation.count({ where: { businessId } }),
    Conversation: await tx.conversation.count({ where: { businessId } }),
    ConversationParticipant: await tx.conversationParticipant.count({ where: { conversation: { businessId } } }),
    Message: await tx.message.count({ where: { conversation: { businessId } } }),
    MessageRead: await tx.messageRead.count({ where: { message: { conversation: { businessId } } } }),
    Notification: await tx.notification.count({ where: { businessId } }),
    NotificationPreference: await tx.notificationPreference.count({ where: { businessId } }),
    NotificationDelivery: await tx.notificationDelivery.count({ where: { notification: { businessId } } }),
    OutboxEvent: await tx.outboxEvent.count({ where: { businessId } }),
  }));
  for (const [name, count] of Object.entries(counts)) {
    totals[name] = (totals[name] ?? 0) + count;
  }
}

console.log(JSON.stringify(totals, null, 2));
await closePrismaClients();
