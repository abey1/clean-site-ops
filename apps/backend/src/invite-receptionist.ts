import { verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { createAccountToken, hashAccountToken } from "./account-token.js";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import {
  deliverInvitationMail,
  invitationLink,
  invitationPublicOrigin,
} from "./invitation-mail.js";
import { openInviteMembership } from "./open-invite-membership.js";
import { enqueueOutboxEvent } from "./outbox-event.js";
import { readWholeNumber } from "./settings.js";

const receptionistInviteRoles = ["BUSINESS_OWNER"] as const;

export type InviteReceptionistResult =
  | { outcome: "invited" }
  | { outcome: "invited"; mail: "unsent" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "email" | "invitation" };

/**
 * Invite a receptionist for the signed-in owner's business.
 * A supervisor, receptionist, or cleaner cannot send this invitation.
 * The invitation, audit row, and outbox row commit together.
 * The link is handed off only after that commit, and only its hash is stored.
 * The invitation expires seven days after it is created.
 */
export async function inviteReceptionist(input: {
  sessionId: unknown;
  membershipId: unknown;
  email: unknown;
  now?: Date;
}): Promise<InviteReceptionistResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, receptionistInviteRoles);
  if ("error" in opened) {
    return opened;
  }
  const email = emailAddress(input.email);
  if (email === null) {
    return { error: "email" };
  }
  const lifetimeSeconds = readWholeNumber(
    process.env["INVITATION_LIFETIME_SECONDS"],
    "INVITATION_LIFETIME_SECONDS",
  );
  const token = createAccountToken();
  const tokenHash = hashAccountToken(token);
  const expiresAt = new Date(now.getTime() + lifetimeSeconds * 1000);
  let blocked: InviteReceptionistResult | null = null;
  const invitationId = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Business" WHERE id = ${opened.businessId}::uuid FOR UPDATE
    `;
    const business = await tx.business.findUnique({
      where: { id: opened.businessId },
      select: { status: true },
    });
    if (business === null || business.status !== "ACTIVE") {
      blocked = { error: "business" };
      return null;
    }
    const subscription = await tx.subscription.findUnique({
      where: { businessId: opened.businessId },
      select: { status: true, plan: true },
    });
    const entitlement = subscription === null
      ? { operationalAccess: false }
      : evaluateSubscriptionEntitlement(subscription);
    if (!entitlement.operationalAccess) {
      blocked = { error: "subscription" };
      return null;
    }
    const pending = await tx.invitation.findFirst({
      where: {
        businessId: opened.businessId,
        invitedEmail: email,
        invitedRole: "RECEPTIONIST",
        status: "PENDING",
        expiresAt: { gt: now },
      },
      select: { id: true },
    });
    if (pending !== null) {
      blocked = { error: "invitation" };
      return null;
    }
    const created = await tx.invitation.create({
      data: {
        businessId: opened.businessId,
        invitedEmail: email,
        invitedRole: "RECEPTIONIST",
        invitedByUserId: opened.userId,
        tokenHash,
        status: "PENDING",
        expiresAt,
      },
      select: { id: true },
    });
    await appendAuditEvent(tx, {
      businessId: opened.businessId,
      actorUserId: opened.userId,
      entityType: "Invitation",
      entityId: created.id,
      action: "RECEPTIONIST_INVITED",
      afterData: {
        invitedEmail: email,
        invitedRole: "RECEPTIONIST",
        status: "PENDING",
        expiresAt: expiresAt.toISOString(),
      },
    });
    const job = await enqueueOutboxEvent(tx, {
      businessId: opened.businessId,
      eventType: "invitation.created",
      entityType: "Invitation",
      entityId: created.id,
      deduplicationKey: `receptionist-invitation-${created.id}`,
      payload: { invitedRole: "RECEPTIONIST" },
    });
    if (!job.queued) {
      throw new Error("The invitation could not be queued.");
    }
    return created.id;
  });
  if (invitationId === null) {
    return blocked ?? { error: "business" };
  }
  try {
    await deliverInvitationMail({
      to: email,
      link: invitationLink(invitationPublicOrigin(), token),
    });
  } catch {
    return { outcome: "invited", mail: "unsent" };
  }
  try {
    const marked = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
      return tx.invitation.updateMany({
        where: { id: invitationId, businessId: opened.businessId, emailSentAt: null },
        data: { emailSentAt: new Date() },
      });
    });
    if (marked.count !== 1) {
      return { outcome: "invited", mail: "unsent" };
    }
  } catch {
    return { outcome: "invited", mail: "unsent" };
  }
  return { outcome: "invited" };
}

function emailAddress(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const email = value.trim().toLowerCase();
  if (email === "" || email.length > 254 || !email.includes("@") || email.includes(" ")) {
    return null;
  }
  return email;
}
