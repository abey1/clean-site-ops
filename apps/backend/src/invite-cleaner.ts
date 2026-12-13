import { getPrismaClient, verifiedBusinessId, withBusinessContext } from "@cleaning-platform/database";
import { createAccountToken, hashAccountToken } from "./account-token.js";
import { appendAuditEvent } from "./audit-event.js";
import { evaluateSubscriptionEntitlement } from "./entitlement.js";
import {
  deliverInvitationMail,
  invitationLink,
  invitationPublicOrigin,
} from "./invitation-mail.js";
import { enqueueOutboxEvent } from "./outbox-event.js";
import { readWholeNumber } from "./settings.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const inviteRoles = ["BUSINESS_OWNER", "SUPERVISOR", "RECEPTIONIST"] as const;

export type InviteCleanerResult =
  | { outcome: "invited" }
  | { outcome: "invited"; mail: "unsent" }
  | { error: "session" | "forbidden" | "business" | "subscription" | "email" | "invitation" };

/**
 * Invite a cleaner for the signed-in membership's business.
 * The invitation, audit row, and outbox row commit together.
 * The link is handed off only after that commit, and only its hash is stored.
 */
export async function inviteCleaner(input: {
  sessionId: unknown;
  membershipId: unknown;
  email: unknown;
  now?: Date;
}): Promise<InviteCleanerResult> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now);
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
  let blocked: InviteCleanerResult | null = null;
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
        invitedRole: "CLEANER",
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
        invitedRole: "CLEANER",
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
      action: "CLEANER_INVITED",
      afterData: {
        invitedEmail: email,
        invitedRole: "CLEANER",
        status: "PENDING",
        expiresAt: expiresAt.toISOString(),
      },
    });
    const job = await enqueueOutboxEvent(tx, {
      businessId: opened.businessId,
      eventType: "invitation.created",
      entityType: "Invitation",
      entityId: created.id,
      deduplicationKey: `cleaner-invitation-${created.id}`,
      payload: { invitedRole: "CLEANER" },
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
    deliverInvitationMail({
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

async function openInviteMembership(
  sessionId: unknown,
  membershipId: unknown,
  now: Date,
): Promise<{ businessId: string; userId: string } | { error: "session" | "forbidden" }> {
  if (
    typeof sessionId !== "string" ||
    !uuidPattern.test(sessionId) ||
    typeof membershipId !== "string" ||
    !uuidPattern.test(membershipId)
  ) {
    return { error: "session" };
  }
  const prisma = getPrismaClient("app_api");
  return prisma.$transaction(async (tx) => {
    const presented = await tx.authSession.findUnique({ where: { id: sessionId } });
    if (presented === null || presented.revokedAt !== null || presented.expiresAt.getTime() <= now.getTime()) {
      return { error: "session" as const };
    }
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "User" WHERE id = ${presented.userId}::uuid FOR UPDATE
    `;
    const current = await tx.authSession.findUnique({ where: { userId: presented.userId } });
    if (
      current === null ||
      current.id !== sessionId ||
      current.revokedAt !== null ||
      current.expiresAt.getTime() <= now.getTime()
    ) {
      return { error: "session" as const };
    }
    const user = await tx.user.findUnique({
      where: { id: presented.userId },
      select: { accountStatus: true },
    });
    if (user === null || user.accountStatus !== "ACTIVE") {
      return { error: "session" as const };
    }
    await tx.$executeRaw`SELECT set_config('app.sign_in_user_id', ${presented.userId}, true)`;
    const role = await tx.userRole.findUnique({
      where: { id: membershipId },
      select: { userId: true, businessId: true, role: true, deactivatedAt: true },
    });
    if (role === null || role.userId !== presented.userId || role.deactivatedAt !== null) {
      return { error: "session" as const };
    }
    if (!(inviteRoles as readonly string[]).includes(role.role)) {
      return { error: "forbidden" as const };
    }
    return { businessId: role.businessId, userId: presented.userId };
  });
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
