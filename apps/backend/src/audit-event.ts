import {
  getPrismaClient,
  verifiedBusinessId,
  withBusinessContext,
  type Prisma,
} from "@cleaning-platform/database";
import { verifyAccessToken } from "./access-token.js";
import { authorizeOperationalAccess } from "./authorize-operation.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AuditRecord = {
  entityType: string;
  entityId: string;
  action: string;
  beforeData?: Prisma.InputJsonValue | null;
  afterData?: Prisma.InputJsonValue | null;
  reason?: string | null;
};

export type AuditedChangeResult<T> =
  | { error: "session" | "subscription" | "business" }
  | { outcome: "recorded"; value: T; auditId: string };

/**
 * Insert one audit row on the transaction that made the change.
 * The caller has already checked the membership and opened the business context.
 */
export async function appendAuditEvent(
  tx: Prisma.TransactionClient,
  input: AuditRecord & { businessId: string; actorUserId: string },
): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ id: string | null }>>`
    SELECT public.current_business_id()::text AS id
  `;
  const current = rows[0]?.id ?? null;
  if (current === null || current.toLowerCase() !== input.businessId.toLowerCase()) {
    throw new Error("The audit event business context was not set.");
  }
  const entityType = label(input.entityType);
  const action = label(input.action);
  if (
    entityType === null ||
    action === null ||
    !uuidPattern.test(input.businessId) ||
    !uuidPattern.test(input.actorUserId) ||
    !uuidPattern.test(input.entityId)
  ) {
    throw new Error("The audit event is not valid.");
  }
  const created = await tx.auditEvent.create({
    data: {
      businessId: input.businessId,
      actorUserId: input.actorUserId,
      entityType,
      entityId: input.entityId,
      action,
      reason: blankToNull(input.reason),
      ...(input.beforeData === undefined || input.beforeData === null
        ? {}
        : { beforeData: input.beforeData }),
      ...(input.afterData === undefined || input.afterData === null
        ? {}
        : { afterData: input.afterData }),
    },
    select: { id: true },
  });
  return created.id;
}

/**
 * Check the membership, then run the change and its audit insert together.
 * A rejected session, inactive business, or subscription does not open the business transaction.
 */
export async function recordAuditedChange<T>(input: {
  accessToken: string | null;
  membershipId: string | null;
  signingKey: string;
  now?: Date;
  change: (
    tx: Prisma.TransactionClient,
    scope: { businessId: string; actorUserId: string },
  ) => Promise<{ value: T; audit: AuditRecord }>;
}): Promise<AuditedChangeResult<T>> {
  const now = input.now ?? new Date();
  const access = await authorizeOperationalAccess({
    accessToken: input.accessToken,
    membershipId: input.membershipId,
    signingKey: input.signingKey,
    now,
  });
  if ("error" in access) {
    return access;
  }
  if (input.accessToken === null) {
    return { error: "session" };
  }
  const token = verifyAccessToken(input.accessToken, input.signingKey, now);
  if (token === null) {
    return { error: "session" };
  }
  const session = await getPrismaClient("app_api").authSession.findUnique({
    where: { id: token.sessionId },
    select: { userId: true, revokedAt: true, expiresAt: true },
  });
  if (
    session === null ||
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= now.getTime()
  ) {
    return { error: "session" };
  }
  return withBusinessContext(verifiedBusinessId(access.businessId), async (tx) => {
    const changed = await input.change(tx, {
      businessId: access.businessId,
      actorUserId: session.userId,
    });
    const auditId = await appendAuditEvent(tx, {
      ...changed.audit,
      businessId: access.businessId,
      actorUserId: session.userId,
    });
    return { outcome: "recorded", value: changed.value, auditId };
  });
}

function label(value: string): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > 80) {
    return null;
  }
  return trimmed;
}

function blankToNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
