import Fastify, { type FastifyInstance } from "fastify";
import {
  createStripeClient,
  readBillingConfig,
  requireWebhookSecret,
  verifyStripeEvent,
  type SubscriptionPlanQuote,
} from "@cleaning-platform/billing";
import { acceptInvitation, readInvitation } from "./accept-invitation.js";
import { readAccessTokenSigningKey } from "./access-token.js";
import { authorizeOperationalAccess } from "./authorize-operation.js";
import { authorizeStaffAction, parseAction, readBearerToken } from "./authorize-staff-action.js";
import { changePassword } from "./change-password.js";
import { confirmEmailVerification } from "./confirm-email-verification.js";
import { confirmPasswordReset } from "./confirm-password-reset.js";
import { confirmSubscriptionPlan, readOwnerSubscription } from "./confirm-subscription-plan.js";
import { deactivateBusiness } from "./deactivate-business.js";
import { authoriseBusinessLogo, markBusinessLogoReady, readBusinessProfile, saveBusinessProfile } from "./complete-business-profile.js";
import { updateBusinessDetails } from "./update-business-details.js";
import { listAssignedDashboard, listBusinessDashboard } from "./list-business-dashboard.js";
import { listReceptionistDashboard } from "./list-receptionist-dashboard.js";
import { listOwnerDashboard } from "./list-owner-dashboard.js";
import { listCleanerWork } from "./list-cleaner-work.js";
import { listAuditHistory } from "./list-audit-history.js";
import { requestSubscriptionCancellation } from "./request-subscription-cancellation.js";
import { requestSubscriptionDowngrade } from "./request-subscription-downgrade.js";
import { requestSubscriptionUpgrade } from "./request-subscription-upgrade.js";
import { startBillingPortal } from "./start-billing-portal.js";
import { startSubscriptionCheckout } from "./start-subscription-checkout.js";
import { inviteCleaner } from "./invite-cleaner.js";
import { inviteReceptionist } from "./invite-receptionist.js";
import { inviteSupervisor } from "./invite-supervisor.js";
import { changeEmployeeRole } from "./change-employee-role.js";
import { createSite } from "./create-site.js";
import { listSites } from "./list-sites.js";
import { updateSite } from "./update-site.js";
import { deactivateSite } from "./deactivate-site.js";
import { reactivateSite } from "./reactivate-site.js";
import { assignSiteSupervisor, listSiteSupervisors } from "./assign-site-supervisor.js";
import { createShiftSchedule } from "./create-shift-schedule.js";
import { listSiteShifts } from "./list-site-shifts.js";
import { updateShiftSchedule } from "./update-shift-schedule.js";
import { activateShiftSchedule } from "./activate-shift-schedule.js";
import { cancelShiftSchedule } from "./cancel-shift-schedule.js";
import { assignCleanerToShift, listShiftCleaners } from "./assign-cleaner-to-shift.js";
import { listAssignedShifts } from "./list-assigned-shifts.js";
import { checkInAttendance } from "./check-in-attendance.js";
import { acceptDecodedImage } from "./photograph-preparation.js";
import {
  authoriseReportPhotograph,
  authoriseReportPhotographDownload,
  markReportPhotographReady,
} from "./private-attachment.js";
import { openPublicSite } from "./open-public-site.js";
import { authorisePublicPhotograph } from "./public-photograph.js";
import { attemptPublicReportUpload, submitPublicReport } from "./submit-public-report.js";
import { checkOutAttendance } from "./check-out-attendance.js";
import { listAttendanceHistory } from "./list-attendance-history.js";
import { clientVisibleLimits, readApiSettings } from "./api-settings.js";
import { assignPublicReport } from "./assign-public-report.js";
import { decidePublicReport } from "./decide-public-report.js";
import { listAssignedReports, startAssignedReport } from "./progress-public-report.js";
import { listEquipment } from "./list-equipment.js";
import { registerEquipment } from "./register-equipment.js";
import { completeEquipmentFault, listEquipmentFaults } from "./complete-equipment-fault.js";
import { reprintEquipment } from "./reprint-equipment.js";
import { retireEquipment } from "./retire-equipment.js";
import { transferEquipment } from "./transfer-equipment.js";
import { listSupplyItems } from "./list-supply-items.js";
import { updateSupplyItem } from "./update-supply-item.js";
import { registerSupplyItem } from "./register-supply-item.js";
import { listRequestSites, requestSupplies } from "./request-supplies.js";
import { decideSupplyRequest, listSupplyRequests } from "./review-supply-request.js";
import { listApprovedSupplyRequests } from "./list-approved-supply-requests.js";
import { createInspectionTemplate } from "./create-inspection-template.js";
import { issueInspectionTemplate } from "./issue-inspection-template.js";
import { startInspection } from "./start-inspection.js";
import { listOpenInspections, recordInspection } from "./record-inspection.js";
import { authoriseInspectionPhotograph, listSavedInspections, markInspectionPhotographReady } from "./inspection-photograph.js";
import { assignCorrectiveCleaner, listCorrectiveWork } from "./assign-corrective-cleaner.js";
import { authoriseResponsePhotograph, listAssignedInspectionItems, markResponsePhotographReady, submitInspectionResponse } from "./submit-inspection-response.js";
import { listPendingInspectionResponses, reviewInspectionResponse } from "./review-inspection-response.js";
import { listInspectionHistory } from "./inspection-history.js";
import { listConversationColleagues, openDirectConversation } from "./direct-conversation.js";
import { openGroupConversation } from "./group-conversation.js";
import { listOpenConversations, sendMessage } from "./send-message.js";
import { editMessage } from "./edit-message.js";
import { deleteMessage } from "./delete-message.js";
import { hideConversation } from "./hide-conversation.js";
import { searchMessages } from "./search-messages.js";
import { listNotifications } from "./list-notifications.js";
import { markNotificationRead } from "./mark-notification-read.js";
import { markVisibleNotificationsRead } from "./mark-visible-notifications-read.js";
import { listNotificationPreferences, updateNotificationPreference } from "./notification-preferences.js";
import { listMessageHistory } from "./message-history.js";
import { markConversationRead } from "./mark-messages-read.js";
import {
  authoriseFaultPhotograph,
  listReportableEquipment,
  markFaultPhotographReady,
  reportEquipmentFault,
} from "./report-equipment-fault.js";
import { updateEquipment } from "./update-equipment.js";
import { listPublicReports } from "./list-public-reports.js";
import { reviewAttendance } from "./review-attendance.js";
import { endShiftAssignment } from "./end-shift-assignment.js";
import { updateShiftAssignmentStatus } from "./update-shift-assignment-status.js";
import { listSiteQrLabels, registerSiteQr } from "./register-site-qr.js";
import {
  cancelSiteQrReplacement,
  confirmSiteQrReplacement,
  listSiteQrReplacements,
  startSiteQrReplacement,
} from "./replace-site-qr.js";
import { deactivateEmployeeRole } from "./deactivate-employee-role.js";
import { restoreEmployeeRole } from "./restore-employee-role.js";
import { updateCleanerEmergencyContact } from "./update-cleaner-emergency-contact.js";
import { listEmployees } from "./list-employees.js";
import {
  listPendingCleanerInvitations,
  resendCleanerInvitation,
  resendSupervisorInvitation,
  revokeCleanerInvitation,
  revokeSupervisorInvitation,
} from "./manage-invitation.js";
import { listStaffInvitations } from "./list-staff-invitations.js";
import { logOut } from "./log-out.js";
import { requestPasswordReset } from "./password-reset.js";
import { listPublishedPlans, publishPlanQuote } from "./plans.js";
import { readProfile, updateProfile } from "./profile.js";
import { registerOwner } from "./register-owner.js";
import { resendEmailVerification } from "./resend-email-verification.js";
import {
  clearRefreshCookie,
  readRefreshSessionId,
  refreshCookie,
  refreshCookieIsSecure,
} from "./refresh-cookie.js";
import { refreshSession } from "./refresh-session.js";
import { signIn, listSessionMemberships, switchMembership } from "./sign-in.js";
import { applyVerifiedStripeEvent } from "./stripe-webhook.js";
import { readVerifiedBusinessId } from "./verified-business.js";

export type HealthReport = {
  status: "ok" | "unavailable";
  service: "backend";
  database: "ok" | "unavailable";
};

const allowedOrigins = new Set([
  "http://127.0.0.1:5173",
  "http://localhost:5173",
  "https://127.0.0.1:5173",
  "https://localhost:5173",
]);

function originAllowed(origin: string): boolean {
  if (allowedOrigins.has(origin)) return true;
  if (process.env["APP_ENV"]?.trim() === "production") return false;
  try {
    const url = new URL(origin);
    return (url.protocol === "http:" || url.protocol === "https:") && url.port === "5173";
  } catch {
    return false;
  }
}

export function buildApp(
  probeDatabase: () => Promise<void>,
  listPlans: () => Promise<SubscriptionPlanQuote[]> = listPublishedPlans,
): FastifyInstance {
  const app = Fastify({ logger: true });
  keepJsonBody(app);

  app.addHook("onRequest", async (request, reply) => {
    const origin = request.headers.origin;
    if (typeof origin === "string" && originAllowed(origin)) {
      reply.header("Access-Control-Allow-Origin", origin);
      reply.header("Access-Control-Allow-Credentials", "true");
      reply.header("Vary", "Origin");
      reply.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
      reply.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    }
    if (request.method === "OPTIONS") {
      return reply.code(204).send();
    }
  });

  app.post("/sign-in", async (request, reply) => {
    const body = request.body;
    if (body === null || typeof body !== "object") {
      reply.code(400);
      return { error: "credentials" };
    }
    const record = body as Record<string, unknown>;
    if (typeof record["email"] !== "string" || typeof record["password"] !== "string") {
      reply.code(400);
      return { error: "credentials" };
    }
    const membershipId =
      typeof record["membershipId"] === "string" ? record["membershipId"] : undefined;
    try {
      const result = await signIn({
        email: record["email"],
        password: record["password"],
        ...(membershipId === undefined ? {} : { membershipId }),
      });
      if ("error" in result) {
        reply.code(result.error === "account" ? 403 : result.error === "selection" ? 400 : 401);
      } else if (result.outcome === "signed-in") {
        reply.header("Set-Cookie", refreshCookie(result.sessionId, refreshCookieIsSecure()));
      }
      return result;
    } catch {
      app.log.warn("sign-in failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/session/memberships", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listSessionMemberships({ sessionId: record["sessionId"] });
      if ("error" in result) {
        reply.code(401);
      }
      return result;
    } catch {
      app.log.warn("session membership list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/session/switch", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await switchMembership({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 400);
      }
      return result;
    } catch {
      app.log.warn("session switch failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/log-out", async (request, reply) => {
    reply.header("Set-Cookie", clearRefreshCookie(refreshCookieIsSecure()));
    const body = request.body;
    if (body === null || typeof body !== "object") {
      reply.code(400);
      return { error: "session" };
    }
    const sessionId = (body as Record<string, unknown>)["sessionId"];
    if (typeof sessionId !== "string") {
      reply.code(400);
      return { error: "session" };
    }
    try {
      return await logOut(sessionId);
    } catch {
      app.log.warn("log-out failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/session/refresh", async (request, reply) => {
    let signingKey: string | null;
    try {
      signingKey = readAccessTokenSigningKey(process.env["ACCESS_TOKEN_SIGNING_KEY"]);
    } catch {
      reply.code(503);
      return { error: "unavailable" };
    }
    if (signingKey === null) {
      reply.code(503);
      return { error: "unavailable" };
    }
    const sessionId = readRefreshSessionId(request.headers.cookie);
    try {
      const result = await refreshSession(sessionId, signingKey);
      if ("error" in result) {
        reply.header("Set-Cookie", clearRefreshCookie(refreshCookieIsSecure()));
        reply.code(401);
        return result;
      }
      if (sessionId === null) {
        reply.code(401);
        return { error: "session" };
      }
      reply.header("Set-Cookie", refreshCookie(sessionId, refreshCookieIsSecure()));
      return {
        accessToken: result.token,
        expiresAt: result.expiresAt.toISOString(),
        sessionId,
      };
    } catch {
      app.log.warn("session refresh failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/operations/access", async (request, reply) => {
    let signingKey: string | null;
    try {
      signingKey = readAccessTokenSigningKey(process.env["ACCESS_TOKEN_SIGNING_KEY"]);
    } catch {
      reply.code(503);
      return { error: "unavailable" };
    }
    if (signingKey === null) {
      reply.code(503);
      return { error: "unavailable" };
    }
    const body = request.body;
    if (body === null || typeof body !== "object") {
      reply.code(400);
      return { error: "session" };
    }
    const record = body as Record<string, unknown>;
    const membershipId = typeof record["membershipId"] === "string" ? record["membershipId"] : null;
    const action = typeof record["action"] === "string" ? record["action"] : null;
    if (action !== null && parseAction(action) === null) {
      reply.code(400);
      return { error: "action" };
    }
    if (membershipId === null) {
      reply.code(400);
      return { error: "session" };
    }
    try {
      const accessToken = readBearerToken(request.headers.authorization);
      const result = action === null
        ? await authorizeOperationalAccess({ accessToken, membershipId, signingKey })
        : await authorizeStaffAction({ accessToken, membershipId, action, signingKey });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
        return result;
      }
      const businessId = await readVerifiedBusinessId(result.businessId);
      if (businessId === null) {
        app.log.warn("verified business context was not set");
        reply.code(503);
        return { error: "unavailable" };
      }
      return { ...result, businessId };
    } catch {
      app.log.warn(action === null ? "operational access check failed" : "staff authorisation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/password-reset", async (request, reply) => {
    const body = request.body;
    const email =
      body !== null && typeof body === "object"
        ? (body as Record<string, unknown>)["email"]
        : undefined;
    try {
      const result = await requestPasswordReset({
        email,
        clientAddress: request.ip,
      });
      if ("error" in result) {
        reply.code(result.error === "rate" ? 429 : 400);
      }
      return result;
    } catch {
      app.log.warn("password reset request failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/verify-email", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await confirmEmailVerification({ token: record["token"] });
      if ("error" in result) {
        reply.code(400);
      }
      return result;
    } catch {
      app.log.warn("email verification failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/verify-email/resend", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await resendEmailVerification({
        sessionId: record["sessionId"],
        clientAddress: request.ip,
      });
      if ("error" in result) {
        reply.code(result.error === "rate" ? 429 : 401);
      }
      return result;
    } catch {
      app.log.warn("verification resend failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/password-reset/confirm", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await confirmPasswordReset({
        token: record["token"],
        password: record["password"],
        clientAddress: request.ip,
      });
      if ("error" in result) {
        reply.code(result.error === "rate" ? 429 : 400);
      }
      return result;
    } catch {
      app.log.warn("password reset confirm failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/password-change", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await changePassword({
        sessionId: record["sessionId"],
        currentPassword: record["currentPassword"],
        newPassword: record["newPassword"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 400);
      }
      return result;
    } catch {
      app.log.warn("password change failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.get("/profile", async (request, reply) => {
    const query = request.query;
    const sessionId =
      query !== null && typeof query === "object"
        ? (query as Record<string, unknown>)["sessionId"]
        : undefined;
    try {
      const result = await readProfile({ sessionId });
      if ("error" in result) {
        reply.code(401);
      }
      return result;
    } catch {
      app.log.warn("profile read failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/profile", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await updateProfile({
        sessionId: record["sessionId"],
        name: record["name"],
        phone: record["phone"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 400);
      }
      return result;
    } catch {
      app.log.warn("profile update failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.get("/subscription", async (request, reply) => {
    const query = request.query;
    const record =
      query !== null && typeof query === "object" ? (query as Record<string, unknown>) : {};
    try {
      const result = await readOwnerSubscription({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "forbidden" ? 403 : result.error === "subscription" ? 409 : 401);
      }
      return result;
    } catch {
      app.log.warn("subscription read failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/stripe/webhook", async (request, reply) => {
    let secret: string;
    let billing;
    try {
      billing = readBillingConfig();
      secret = requireWebhookSecret(billing);
    } catch {
      app.log.warn("stripe webhook is not configured");
      reply.code(503);
      return { error: "unavailable" };
    }
    const signature = request.headers["stripe-signature"];
    if (!Buffer.isBuffer(request.body) || typeof signature !== "string" || signature.trim() === "") {
      reply.code(400);
      return { error: "signature" };
    }
    let event;
    try {
      event = verifyStripeEvent(
        createStripeClient(billing.secretKey),
        request.body,
        signature,
        secret,
      );
    } catch {
      app.log.warn("stripe webhook signature rejected");
      reply.code(400);
      return { error: "signature" };
    }
    try {
      const result = await applyVerifiedStripeEvent(event, billing.plans);
      if (result.stripeStatus !== null) {
        app.log.info({ stripeStatus: result.stripeStatus }, "unrecognised stripe subscription status");
      }
      return { outcome: result.outcome };
    } catch {
      app.log.warn("stripe webhook failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/invitation/preview", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await readInvitation({ token: record["token"] });
      if ("error" in result) {
        reply.code(400);
      }
      return result;
    } catch {
      app.log.warn("invitation preview failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/invitation/accept", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await acceptInvitation({
        token: record["token"],
        name: record["name"],
        password: record["password"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "unverified" || result.error === "role"
            ? 409
            : result.error === "account"
              ? 403
              : 400,
        );
      }
      return result;
    } catch {
      app.log.warn("invitation acceptance failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/invitation/receptionist", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await inviteReceptionist({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        email: record["email"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "email"
            ? 400
            : result.error === "invitation"
              ? 409
              : result.error === "session"
                ? 401
                : 403,
        );
      } else if ("mail" in result) {
        app.log.warn("receptionist invitation message failed");
      }
      return result;
    } catch {
      app.log.warn("receptionist invitation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/invitation/supervisor", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await inviteSupervisor({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        email: record["email"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "email"
            ? 400
            : result.error === "invitation"
              ? 409
              : result.error === "session"
                ? 401
                : 403,
        );
      } else if ("mail" in result) {
        app.log.warn("supervisor invitation message failed");
      }
      return result;
    } catch {
      app.log.warn("supervisor invitation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await createSite({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteCode: record["siteCode"],
        siteName: record["siteName"],
        addressLine1: record["addressLine1"],
        addressLine2: record["addressLine2"],
        suburb: record["suburb"],
        state: record["state"],
        postcode: record["postcode"],
        country: record["country"],
        timezone: record["timezone"],
        status: record["status"],
        supervisorUserId: record["supervisorUserId"] ?? record["supervisorId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "site" || result.error === "supervisor"
            ? 400
            : result.error === "code"
              ? 409
              : result.error === "session"
                ? 401
                : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("site creation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/list", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listSites({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("site list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/update", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      if (record["supervisorUserId"] !== undefined || record["supervisorId"] !== undefined) {
        reply.code(403);
        return { error: "forbidden" };
      }
      const result = await updateSite({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
        siteCode: record["siteCode"],
        siteName: record["siteName"],
        clientName: record["clientName"],
        addressLine1: record["addressLine1"],
        addressLine2: record["addressLine2"],
        suburb: record["suburb"],
        state: record["state"],
        postcode: record["postcode"],
        country: record["country"],
        siteContactName: record["siteContactName"],
        siteContactEmail: record["siteContactEmail"],
        phone: record["phone"],
        timezone: record["timezone"],
        accessInstructions: record["accessInstructions"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "details"
            ? 400
            : result.error === "code"
              ? 409
              : result.error === "site"
                ? 404
                : result.error === "session"
                  ? 401
                  : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("site update failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/deactivate", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await deactivateSite({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "inactive"
            ? 409
            : result.error === "site"
              ? 404
              : result.error === "session"
                ? 401
                : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("site deactivation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/reactivate", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await reactivateSite({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "active"
            ? 409
            : result.error === "site"
              ? 404
              : result.error === "session"
                ? 401
                : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("site reactivation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/supervisors", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listSiteSupervisors({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "site" ? 404 : 403);
      }
      return result;
    } catch {
      app.log.warn("site supervisor list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/supervisor", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await assignSiteSupervisor({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
        supervisorUserId: record["supervisorUserId"],
        expectedSupervisorUserId: record["expectedSupervisorUserId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "supervisor"
            ? 400
            : result.error === "conflict"
              ? 409
              : result.error === "site"
                ? 404
                : result.error === "session"
                  ? 401
                  : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("site supervisor assignment failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/shifts/list", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listSiteShifts({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("shift list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/shifts", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await createShiftSchedule({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
        shiftName: record["shiftName"],
        days: record["days"],
        dayOfWeek: record["dayOfWeek"],
        plannedStartTime: record["plannedStartTime"],
        expectedDurationMinutes: record["expectedDurationMinutes"],
        effectiveFrom: record["effectiveFrom"],
        effectiveTo: record["effectiveTo"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "details"
            ? 400
            : result.error === "site"
              ? 404
              : result.error === "session"
                ? 401
                : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("shift creation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/shifts/update", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await updateShiftSchedule({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        scheduleId: record["scheduleId"],
        shiftName: record["shiftName"],
        days: record["days"],
        dayOfWeek: record["dayOfWeek"],
        plannedStartTime: record["plannedStartTime"],
        expectedDurationMinutes: record["expectedDurationMinutes"],
        effectiveFrom: record["effectiveFrom"],
        effectiveTo: record["effectiveTo"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "details"
            ? 400
            : result.error === "cancelled" || result.error === "future"
              ? 409
              : result.error === "schedule"
                ? 404
                : result.error === "session"
                  ? 401
                  : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("shift update failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/shifts/activate", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await activateShiftSchedule({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
        scheduleId: record["scheduleId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "active" || result.error === "ended" || result.error === "inactive"
            ? 409
            : result.error === "schedule"
              ? 404
              : result.error === "session"
                ? 401
                : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("shift activation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/shifts/cancel", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await cancelShiftSchedule({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        scheduleId: record["scheduleId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "cancelled"
            ? 409
            : result.error === "schedule"
              ? 404
              : result.error === "session"
                ? 401
                : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("shift cancellation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/cleaners", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listShiftCleaners({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("shift cleaner list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/shifts/assign", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await assignCleanerToShift({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        scheduleId: record["scheduleId"],
        cleanerUserId: record["cleanerUserId"],
        startDate: record["startDate"],
        endDate: record["endDate"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "assigned" || result.error === "cancelled"
            ? 409
            : result.error === "details" || result.error === "cleaner"
              ? 400
              : result.error === "schedule"
                ? 404
                : result.error === "session"
                  ? 401
                  : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("shift assignment failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/shifts/assigned", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listAssignedShifts({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("assigned shift list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/public/site", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await openPublicSite({ token: record["token"] });
      if ("error" in result) {
        reply.code(404);
      }
      return result;
    } catch {
      app.log.warn("public site open failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/public/reports", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await submitPublicReport({
        token: record["token"],
        reportType: record["reportType"],
        description: record["description"],
        locationDetail: record["locationDetail"],
        reporterName: record["reporterName"],
        reporterEmail: record["reporterEmail"],
        reporterPhone: record["reporterPhone"],
        clientAddress: request.ip,
      });
      if ("error" in result) {
        reply.code(result.error === "label" ? 404 : result.error === "limit" ? 429 : 400);
      }
      return result;
    } catch {
      app.log.warn("public report submit failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/public/uploads", async (request, reply) => {
    const record = requestRecord(request.body);
    if (typeof record["uploadToken"] === "string" && record["uploadToken"] !== "") {
      try {
        const result = await authorisePublicPhotograph({
          uploadToken: record["uploadToken"],
          clientAddress: request.ip,
        });
        if ("error" in result) reply.code(result.error === "limit" ? 429 : 401);
        return result;
      } catch {
        app.log.warn("public photograph upload failed");
        reply.code(503);
        return { error: "unavailable" };
      }
    }
    const result = attemptPublicReportUpload({ token: record["token"], clientAddress: request.ip });
    if ("error" in result) {
      reply.code(result.error === "label" ? 404 : 429);
    }
    return result;
  });

  app.get("/media/preparation", async (_request, reply) => {
    try {
      return clientVisibleLimits(readApiSettings());
    } catch {
      app.log.warn("photograph preparation limits failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/media/decoded-size", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const settings = readApiSettings();
      const result = acceptDecodedImage(
        record["width"],
        record["height"],
        settings.imageMaxDecodedPixels,
      );
      if ("error" in result) reply.code(422);
      return result;
    } catch {
      app.log.warn("decoded photograph check failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/attachments/upload", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await authoriseReportPhotograph({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        reportId: record["reportId"],
      });
      if ("error" in result) reply.code(attachmentStatus(result.error));
      return result;
    } catch {
      app.log.warn("photograph upload authorisation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/attachments/ready", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await markReportPhotographReady({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        reportId: record["reportId"],
        attachmentId: record["attachmentId"],
      });
      if ("error" in result) reply.code(attachmentStatus(result.error));
      return result;
    } catch {
      app.log.warn("photograph upload queue failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/attachments/download", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await authoriseReportPhotographDownload({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        reportId: record["reportId"],
        attachmentId: record["attachmentId"],
      });
      if ("error" in result) reply.code(attachmentStatus(result.error));
      return result;
    } catch {
      app.log.warn("photograph download authorisation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/reports", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listPublicReports({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("public report list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/reports/assign", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await assignPublicReport({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        reportId: record["reportId"],
        cleanerUserId: record["cleanerUserId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "report" ? 404 : result.error === "cleaner" ? 400 : result.error === "closed" ? 409 : 403);
      }
      return result;
    } catch {
      app.log.warn("public report assign failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/reports/decide", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await decidePublicReport({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        reportId: record["reportId"],
        decision: record["decision"],
        dismissalReason: record["dismissalReason"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "report" ? 404 : result.error === "reason" ? 400 : result.error === "closed" ? 409 : 403);
      }
      return result;
    } catch {
      app.log.warn("public report decision failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/reports/assigned", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listAssignedReports({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("assigned report list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/reports/progress", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await startAssignedReport({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        reportId: record["reportId"],
        notes: record["notes"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "report" ? 404 : result.error === "notes" ? 400 : result.error === "closed" ? 409 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("assigned report progress failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/equipment", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await registerEquipment({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
        equipmentName: record["equipmentName"],
        assetTag: record["assetTag"],
        serialNumber: record["serialNumber"],
        brand: record["brand"],
        model: record["model"],
        notes: record["notes"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "site" ? 404 : result.error === "equipment" ? 400 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("equipment registration failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/equipment/list", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listEquipment({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("equipment list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/equipment/update", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await updateEquipment({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        equipmentId: record["equipmentId"],
        equipmentName: record["equipmentName"],
        serialNumber: record["serialNumber"],
        brand: record["brand"],
        model: record["model"],
        notes: record["notes"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "missing" ? 404 : result.error === "equipment" ? 400 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("equipment update failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/equipment/reprint", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await reprintEquipment({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        equipmentId: record["equipmentId"],
        reason: record["reason"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "missing" ? 404 : result.error === "reason" ? 400 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("equipment reprint failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/equipment/retire", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await retireEquipment({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        equipmentId: record["equipmentId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "missing" ? 404 : result.error === "retired" ? 409 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("equipment retirement failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/equipment/transfer", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await transferEquipment({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        equipmentId: record["equipmentId"],
        siteId: record["siteId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "missing" ? 404 : result.error === "site" ? 400 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("equipment transfer failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/supplies", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await registerSupplyItem({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        itemName: record["itemName"],
        unitOfMeasure: record["unitOfMeasure"],
        itemCode: record["itemCode"],
        category: record["category"],
        description: record["description"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "item" ? 400 : result.error === "code" ? 409 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("catalogue registration failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/supplies/list", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listSupplyItems({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        includeInactive: record["includeInactive"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("catalogue list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/supplies/update", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await updateSupplyItem({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        itemId: record["itemId"],
        itemName: record["itemName"],
        unitOfMeasure: record["unitOfMeasure"],
        itemCode: record["itemCode"],
        category: record["category"],
        description: record["description"],
        isActive: record["isActive"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "missing" ? 404 : result.error === "item" ? 400 : result.error === "code" ? 409 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("catalogue update failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/supplies/request-sites", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listRequestSites({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("supply request sites failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/supplies/request", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await requestSupplies({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
        lines: record["lines"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "site" ? 404 : result.error === "item" ? 400 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("supply request failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/supplies/requests", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listSupplyRequests({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("supply request list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/supplies/requests/decide", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await decideSupplyRequest({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        requestId: record["requestId"],
        action: record["action"],
        notes: record["notes"],
        lines: record["lines"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "missing" ? 404 : result.error === "closed" || result.error === "notes" ? 409 : result.error === "item" ? 400 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("supply request decision failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/supplies/approved", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listApprovedSupplyRequests({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        search: record["search"],
        siteName: record["siteName"],
        itemName: record["itemName"],
        approvedFrom: record["approvedFrom"],
        approvedTo: record["approvedTo"],
        limit: record["limit"],
        sort: record["sort"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("approved supply requests failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/templates", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await createInspectionTemplate({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
        templateName: record["templateName"],
        description: record["description"],
        items: record["items"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "site" ? 404 : result.error === "template" ? 400 : result.error === "active" ? 409 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("inspection template creation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/templates/version", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await issueInspectionTemplate({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
        templateName: record["templateName"],
        description: record["description"],
        items: record["items"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "site" || result.error === "missing" ? 404 : result.error === "template" ? 400 : result.error === "active" ? 409 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("inspection template version failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/start", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await startInspection({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        token: record["token"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "label" || result.error === "site" || result.error === "template" ? 404 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("inspection start failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/open", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listOpenInspections({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("open inspections failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/results", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await recordInspection({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        inspectionId: record["inspectionId"],
        results: record["results"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "missing" ? 404 : result.error === "result" ? 400 : result.error === "closed" ? 409 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("inspection result failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/saved", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listSavedInspections({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("saved inspections failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/photograph", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await authoriseInspectionPhotograph({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        inspectionId: record["inspectionId"],
        attachmentId: record["attachmentId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "inspection" ? 404 : result.error === "limit" ? 429 : result.error === "subscription" ? 402 : result.error === "storage" ? 503 : 403);
      }
      return result;
    } catch {
      app.log.warn("inspection photograph authorisation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/photograph/ready", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await markInspectionPhotographReady({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        inspectionId: record["inspectionId"],
        attachmentId: record["attachmentId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "inspection" ? 404 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("inspection photograph queue failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/corrective", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listCorrectiveWork({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("corrective work list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/corrective/assign", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await assignCorrectiveCleaner({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        resultId: record["resultId"],
        cleanerUserId: record["cleanerUserId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "item" || result.error === "cleaner" ? 404 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("corrective cleaner assignment failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/assigned", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listAssignedInspectionItems({ sessionId: record["sessionId"], membershipId: record["membershipId"] });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("assigned inspection items failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/responses", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await submitInspectionResponse({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        resultId: record["resultId"],
        responseText: record["responseText"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "item" ? 404 : result.error === "response" ? 400 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("inspection response failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/responses/photograph", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await authoriseResponsePhotograph({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        responseId: record["responseId"],
        attachmentId: record["attachmentId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "response" ? 404 : result.error === "limit" ? 429 : result.error === "subscription" ? 402 : result.error === "storage" ? 503 : 403);
      }
      return result;
    } catch {
      app.log.warn("inspection response photograph failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/responses/photograph/ready", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await markResponsePhotographReady({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        responseId: record["responseId"],
        attachmentId: record["attachmentId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "response" ? 404 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("inspection response photograph queue failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/responses/pending", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listPendingInspectionResponses({ sessionId: record["sessionId"], membershipId: record["membershipId"] });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("pending inspection responses failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/responses/review", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await reviewInspectionResponse({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        responseId: record["responseId"],
        decision: record["decision"],
        reviewNotes: record["reviewNotes"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "response" ? 404 : result.error === "decision" ? 400 : result.error === "closed" ? 409 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("inspection response review failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/inspections/history", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listInspectionHistory({ sessionId: record["sessionId"], membershipId: record["membershipId"] });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("inspection history failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/conversations/colleagues", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listConversationColleagues({ sessionId: record["sessionId"], membershipId: record["membershipId"] });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("conversation colleagues failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/conversations/direct", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await openDirectConversation({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        colleagueUserId: record["colleagueUserId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "self" ? 400 : result.error === "colleague" ? 404 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("direct conversation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/conversations/group", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await openGroupConversation({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        colleagueUserIds: record["colleagueUserIds"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "self" || result.error === "group" ? 400 : result.error === "colleague" ? 404 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("group conversation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/conversations/open", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listOpenConversations({ sessionId: record["sessionId"], membershipId: record["membershipId"] });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("open conversations failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/conversations/messages", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await sendMessage({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        conversationId: record["conversationId"],
        messageText: record["messageText"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "text" ? 400 : result.error === "conversation" ? 404 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("send message failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/conversations/messages/edit", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await editMessage({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        messageId: record["messageId"],
        messageText: record["messageText"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "text" ? 400 : result.error === "message" ? 404 : result.error === "closed" ? 409 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("edit message failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/conversations/messages/delete", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await deleteMessage({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        messageId: record["messageId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "message" ? 404 : result.error === "closed" ? 409 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("delete message failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/conversations/hide", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await hideConversation({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        conversationId: record["conversationId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "conversation" ? 404 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("hide conversation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/conversations/search", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await searchMessages({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        query: record["query"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "text" ? 400 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("search messages failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/notifications", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listNotifications({ sessionId: record["sessionId"], membershipId: record["membershipId"] });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("list notifications failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/notifications/read", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await markNotificationRead({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        notificationId: record["notificationId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "notification" ? 404 : result.error === "centre" ? 403 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("mark notification read failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/notifications/read-visible", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await markVisibleNotificationsRead({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "centre" ? 403 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("mark visible notifications read failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/notification-preferences", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listNotificationPreferences({ sessionId: record["sessionId"], membershipId: record["membershipId"] });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("list notification preferences failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/notification-preferences/update", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await updateNotificationPreference({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        code: record["code"],
        inAppEnabled: record["inAppEnabled"],
        pushEnabled: record["pushEnabled"],
        emailEnabled: record["emailEnabled"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "preference" || result.error === "email" ? 400 : result.error === "type" ? 404 : result.error === "required" ? 409 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("update notification preference failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/conversations/history", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listMessageHistory({ sessionId: record["sessionId"], membershipId: record["membershipId"] });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("message history failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/conversations/read", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await markConversationRead({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        conversationId: record["conversationId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "conversation" ? 404 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("mark conversation read failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/faults/equipment", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listReportableEquipment({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : 403);
      return result;
    } catch {
      app.log.warn("reportable equipment list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/faults", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await reportEquipmentFault({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        equipmentId: record["equipmentId"],
        faultTitle: record["faultTitle"],
        description: record["description"],
        severity: record["severity"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "equipment" ? 404 : result.error === "fault" ? 400 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("equipment fault report failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/faults/photograph", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await authoriseFaultPhotograph({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        faultId: record["faultId"],
        attachmentId: record["attachmentId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "fault" ? 404 : result.error === "limit" ? 429 : result.error === "subscription" ? 402 : result.error === "storage" ? 503 : 403);
      }
      return result;
    } catch {
      app.log.warn("fault photograph authorisation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/faults/photograph/ready", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await markFaultPhotographReady({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        faultId: record["faultId"],
        attachmentId: record["attachmentId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "fault" ? 404 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("fault photograph queue failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/faults/list", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listEquipmentFaults({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : 403);
      return result;
    } catch {
      app.log.warn("equipment fault list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/faults/complete", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await completeEquipmentFault({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        faultId: record["faultId"],
        notes: record["notes"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "missing" ? 404 : result.error === "notes" || result.error === "closed" ? 409 : result.error === "subscription" ? 402 : 403);
      }
      return result;
    } catch {
      app.log.warn("equipment fault completion failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/attendance/check-in", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await checkInAttendance({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        token: record["token"],
        assignmentId: record["assignmentId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "open" || result.error === "choice"
            ? 409
            : result.error === "label" || result.error === "assignment"
              ? 404
              : result.error === "session"
                ? 401
                : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("attendance check-in failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/attendance/check-out", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await checkOutAttendance({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "none" ? 404 : result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("attendance check-out failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/attendance/history", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listAttendanceHistory({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("attendance history failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/attendance/review", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await reviewAttendance({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("attendance review failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/shifts/assignments/status", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await updateShiftAssignmentStatus({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        assignmentId: record["assignmentId"],
        assignmentStatus: record["assignmentStatus"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "ended"
            ? 409
            : result.error === "details"
              ? 400
              : result.error === "assignment"
                ? 404
                : result.error === "session"
                  ? 401
                  : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("assignment status update failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/shifts/assignments/end", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await endShiftAssignment({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        assignmentId: record["assignmentId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "ended"
            ? 409
            : result.error === "assignment"
              ? 404
              : result.error === "session"
                ? 401
                : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("assignment end failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/qr/list", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listSiteQrLabels({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("site code list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/qr", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await registerSiteQr({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "active"
            ? 409
            : result.error === "site"
              ? 404
              : result.error === "session"
                ? 401
                : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("site code registration failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/qr/replacements", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listSiteQrReplacements({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("site code replacement list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/qr/replace", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await startSiteQrReplacement({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        siteId: record["siteId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "pending"
            ? 409
            : result.error === "label" || result.error === "site"
              ? 404
              : result.error === "session"
                ? 401
                : 403,
        );
        if (result.error === "forbidden") {
          return { error: "forbidden", message: "You do not have permission to replace site QR codes." };
        }
      }
      return result;
    } catch {
      app.log.warn("site code replacement failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/qr/replacements/confirm", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await confirmSiteQrReplacement({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        replacementId: record["replacementId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "confirmed" || result.error === "cancelled"
            ? 409
            : result.error === "replacement"
              ? 404
              : result.error === "session"
                ? 401
                : 403,
        );
        if (result.error === "forbidden") {
          return { error: "forbidden", message: "You do not have permission to replace site QR codes." };
        }
      }
      return result;
    } catch {
      app.log.warn("site code replacement confirmation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/sites/qr/replacements/cancel", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await cancelSiteQrReplacement({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        replacementId: record["replacementId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "confirmed" || result.error === "cancelled"
            ? 409
            : result.error === "replacement"
              ? 404
              : result.error === "session"
                ? 401
                : 403,
        );
        if (result.error === "forbidden") {
          return { error: "forbidden", message: "You do not have permission to replace site QR codes." };
        }
      }
      return result;
    } catch {
      app.log.warn("site code replacement cancellation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/invitation/cleaner", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await inviteCleaner({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        email: record["email"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "email"
            ? 400
            : result.error === "invitation"
              ? 409
              : result.error === "session"
                ? 401
                : 403,
        );
      } else if ("mail" in result) {
        app.log.warn("cleaner invitation message failed");
      }
      return result;
    } catch {
      app.log.warn("cleaner invitation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/invitation/cleaner/pending", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listPendingCleanerInvitations({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("cleaner invitation list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/invitation/cleaner/resend", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await resendCleanerInvitation({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        invitationId: record["invitationId"],
      });
      if ("error" in result) {
        reply.code(invitationStatus(result.error));
      } else if ("mail" in result) {
        app.log.warn("cleaner invitation resend message failed");
      }
      return result;
    } catch {
      app.log.warn("cleaner invitation resend failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/invitation/staff", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listStaffInvitations({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("staff invitation list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/invitation/supervisor/resend", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await resendSupervisorInvitation({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        invitationId: record["invitationId"],
      });
      if ("error" in result) {
        reply.code(invitationStatus(result.error));
      } else if ("mail" in result) {
        app.log.warn("supervisor invitation resend message failed");
      }
      return result;
    } catch {
      app.log.warn("supervisor invitation resend failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/invitation/supervisor/revoke", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await revokeSupervisorInvitation({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        invitationId: record["invitationId"],
      });
      if ("error" in result) {
        reply.code(invitationStatus(result.error));
      }
      return result;
    } catch {
      app.log.warn("supervisor invitation revoke failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/invitation/cleaner/revoke", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await revokeCleanerInvitation({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        invitationId: record["invitationId"],
      });
      if ("error" in result) {
        reply.code(invitationStatus(result.error));
      }
      return result;
    } catch {
      app.log.warn("cleaner invitation revoke failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/employees", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listEmployees({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : 403);
      }
      return result;
    } catch {
      app.log.warn("employee list failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/employees/emergency-contact", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await updateCleanerEmergencyContact({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        roleId: record["roleId"],
        emergencyContactName: record["emergencyContactName"],
        emergencyContactPhone: record["emergencyContactPhone"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "session"
            ? 401
            : result.error === "role"
              ? 404
              : result.error === "contact"
                ? 400
                : 403,
        );
      }
      return result;
    } catch {
      app.log.warn("cleaner emergency contact update failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/employees/change-role", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await changeEmployeeRole({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        roleId: record["roleId"],
        invitedRole: record["invitedRole"],
        deactivateCurrent: record["deactivateCurrent"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "session"
            ? 401
            : result.error === "role"
              ? 404
              : result.error === "invitation"
                ? 409
                : 403,
        );
      } else if ("mail" in result) {
        app.log.warn("role change invitation message failed");
      }
      return result;
    } catch {
      app.log.warn("employee role change failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/employees/deactivate", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await deactivateEmployeeRole({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        roleId: record["roleId"],
      });
      if ("error" in result) {
        reply.code(result.error === "session" ? 401 : result.error === "role" ? 404 : 403);
      }
      return result;
    } catch {
      app.log.warn("employee role deactivation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/employees/restore", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await restoreEmployeeRole({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        roleId: record["roleId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "session"
            ? 401
            : result.error === "role"
              ? 404
              : result.error === "invitation"
                ? 409
                : 403,
        );
      } else if ("mail" in result) {
        app.log.warn("role restoration message failed");
      }
      return result;
    } catch {
      app.log.warn("employee role restoration failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/business/deactivate", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await deactivateBusiness({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(result.error === "forbidden" ? 403 : 401);
      }
      return result;
    } catch {
      app.log.warn("business deactivation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/business/profile", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await readBusinessProfile({ sessionId: record["sessionId"], membershipId: record["membershipId"] });
      if ("error" in result) reply.code(result.error === "session" ? 401 : 403);
      return result;
    } catch {
      app.log.warn("read business profile failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/business/profile/save", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await saveBusinessProfile({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        tradingName: record["tradingName"],
        businessPhone: record["businessPhone"],
        addressLine1: record["addressLine1"],
        addressLine2: record["addressLine2"],
        suburb: record["suburb"],
        state: record["state"],
        postcode: record["postcode"],
        country: record["country"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "profile" ? 400 : 403);
      return result;
    } catch {
      app.log.warn("save business profile failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/business/details", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await updateBusinessDetails({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        businessEmail: record["businessEmail"],
        businessPhone: record["businessPhone"],
        addressLine1: record["addressLine1"],
        addressLine2: record["addressLine2"],
        suburb: record["suburb"],
        state: record["state"],
        postcode: record["postcode"],
        country: record["country"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "details" ? 400 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("update business details failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/dashboard", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listBusinessDashboard({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("list business dashboard failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/dashboard/sites", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listAssignedDashboard({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("list assigned dashboard failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/dashboard/owner", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listOwnerDashboard({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("list owner dashboard failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/dashboard/reception", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listReceptionistDashboard({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("list receptionist dashboard failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/dashboard/work", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listCleanerWork({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("list cleaner work failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/audit", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await listAuditHistory({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "subscription" ? 402 : 403);
      return result;
    } catch {
      app.log.warn("list audit history failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/business/profile/logo", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await authoriseBusinessLogo({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        attachmentId: record["attachmentId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "logo" ? 409 : result.error === "storage" ? 503 : 403);
      return result;
    } catch {
      app.log.warn("authorise business logo failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/business/profile/logo/ready", async (request, reply) => {
    const record = requestRecord(request.body);
    try {
      const result = await markBusinessLogoReady({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        attachmentId: record["attachmentId"],
      });
      if ("error" in result) reply.code(result.error === "session" ? 401 : result.error === "logo" ? 409 : 403);
      return result;
    } catch {
      app.log.warn("mark business logo ready failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/subscription/downgrade", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await requestSubscriptionDowngrade({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        plan: record["plan"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "forbidden" ? 403 : result.error === "session" ? 401 : 409,
        );
      }
      return result;
    } catch {
      app.log.warn("subscription downgrade failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/subscription/upgrade", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await requestSubscriptionUpgrade({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        plan: record["plan"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "forbidden" ? 403 : result.error === "session" ? 401 : 409,
        );
      }
      return result;
    } catch {
      app.log.warn("subscription upgrade failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/subscription/cancel", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await requestSubscriptionCancellation({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "forbidden" ? 403 : result.error === "subscription" ? 409 : 401,
        );
      }
      return result;
    } catch {
      app.log.warn("subscription cancellation failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/subscription/portal", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await startBillingPortal({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "forbidden" ? 403 : result.error === "subscription" ? 409 : 401,
        );
      }
      return result;
    } catch {
      app.log.warn("billing portal failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/subscription/checkout", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await startSubscriptionCheckout({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "forbidden" ? 403 : result.error === "subscription" ? 409 : 401,
        );
      }
      return result;
    } catch {
      app.log.warn("subscription checkout failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/subscription/plan", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await confirmSubscriptionPlan({
        sessionId: record["sessionId"],
        membershipId: record["membershipId"],
        plan: record["plan"],
      });
      if ("error" in result) {
        reply.code(
          result.error === "forbidden" ? 403 : result.error === "plan" ? 400 : result.error === "subscription" ? 409 : 401,
        );
      }
      return result;
    } catch {
      app.log.warn("subscription plan confirm failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.get("/plans", async (_request, reply) => {
    try {
      const plans = (await listPlans()).map(publishPlanQuote);
      return { plans };
    } catch {
      app.log.warn("plan catalogue failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.post("/register", async (request, reply) => {
    const body = request.body;
    const record =
      body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
    try {
      const result = await registerOwner({
        plan: record["plan"],
        name: record["name"],
        email: record["email"],
        password: record["password"],
        legalName: record["legalName"],
        businessEmail: record["businessEmail"],
        timezone: record["timezone"],
      });
      if ("error" in result) {
        reply.code(result.error === "email" ? 409 : 400);
        return result;
      }
      if ("verification" in result) {
        app.log.warn("verification message failed");
      }
      return { outcome: "registered" };
    } catch {
      app.log.warn("owner registration failed");
      reply.code(503);
      return { error: "unavailable" };
    }
  });

  app.get("/health", async (_request, reply): Promise<HealthReport> => {
    try {
      await probeDatabase();
      return { status: "ok", service: "backend", database: "ok" };
    } catch {
      reply.code(503);
      app.log.warn("database health probe failed");
      return { status: "unavailable", service: "backend", database: "unavailable" };
    }
  });

  return app;
}

function attachmentStatus(error: string): number {
  if (error === "session") return 401;
  if (error === "report" || error === "attachment") return 404;
  if (error === "limit" || error === "available" || error === "pending") return 409;
  if (error === "subscription") return 402;
  if (error === "storage") return 503;
  return 403;
}

function requestRecord(body: unknown): Record<string, unknown> {
  return body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

function invitationStatus(error: string): number {
  if (error === "session") return 401;
  if (error === "invitation") return 404;
  return 403;
}

function keepJsonBody(app: FastifyInstance): void {
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (request, body, done) => {
    const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
    const path = request.url.split("?")[0];
    if (path === "/stripe/webhook") {
      done(null, buffer);
      return;
    }
    if (buffer.length === 0) {
      done(null, null);
      return;
    }
    try {
      done(null, JSON.parse(buffer.toString("utf8")) as unknown);
    } catch {
      const invalid = new Error("Body is not valid JSON.") as Error & { statusCode: number };
      invalid.statusCode = 400;
      done(invalid, undefined);
    }
  });
}
