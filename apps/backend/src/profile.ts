import { getPrismaClient, type Prisma } from "@cleaning-platform/database";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAME_LIMIT = 160;
const PHONE_LIMIT = 30;

export type ProfileDetails = {
  name: string;
  phone: string | null;
};

export type ProfileReadResult = ProfileDetails | { error: "session" };

export type ProfileUpdateResult =
  | ({ outcome: "saved" } & ProfileDetails)
  | { error: "session" | "profile" };

/**
 * Read the signed-in user's own name and phone.
 * Role profiles and the business are not read.
 */
export async function readProfile(input: {
  sessionId: unknown;
  now?: Date;
}): Promise<ProfileReadResult> {
  const now = input.now ?? new Date();
  return getPrismaClient("app_api").$transaction(async (tx) => {
    const userId = await openStaffUser(tx, input.sessionId, now);
    if (userId === null) {
      return { error: "session" };
    }
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { name: true, phone: true },
    });
    if (user === null) {
      return { error: "session" };
    }
    return { name: user.name, phone: user.phone };
  });
}

/**
 * Update the signed-in user's own name and phone.
 * A rejected request leaves both columns as they are.
 * The name and phone are not logged.
 */
export async function updateProfile(input: {
  sessionId: unknown;
  name: unknown;
  phone: unknown;
  now?: Date;
}): Promise<ProfileUpdateResult> {
  const now = input.now ?? new Date();
  return getPrismaClient("app_api").$transaction(async (tx) => {
    const userId = await openStaffUser(tx, input.sessionId, now);
    if (userId === null) {
      return { error: "session" };
    }
    const fields = profileFields(input.name, input.phone);
    if (fields === null) {
      return { error: "profile" };
    }
    await tx.user.update({
      where: { id: userId },
      data: { name: fields.name, phone: fields.phone },
    });
    return { outcome: "saved", name: fields.name, phone: fields.phone };
  });
}

async function openStaffUser(
  tx: Prisma.TransactionClient,
  sessionId: unknown,
  now: Date,
): Promise<string | null> {
  if (typeof sessionId !== "string" || !uuidPattern.test(sessionId)) {
    return null;
  }
  const presented = await tx.authSession.findUnique({ where: { id: sessionId } });
  if (presented === null || !sessionIsOpen(presented, now)) {
    return null;
  }
  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "User" WHERE id = ${presented.userId}::uuid FOR UPDATE
  `;
  const current = await tx.authSession.findUnique({ where: { userId: presented.userId } });
  if (current === null || current.id !== sessionId || !sessionIsOpen(current, now)) {
    return null;
  }
  const user = await tx.user.findUnique({
    where: { id: presented.userId },
    select: { accountStatus: true },
  });
  if (user === null || user.accountStatus !== "ACTIVE") {
    return null;
  }
  return presented.userId;
}

function profileFields(
  name: unknown,
  phone: unknown,
): { name: string; phone: string | null } | null {
  if (typeof name !== "string") {
    return null;
  }
  const trimmedName = name.trim();
  if (trimmedName === "" || trimmedName.length > NAME_LIMIT) {
    return null;
  }
  if (phone === null) {
    return { name: trimmedName, phone: null };
  }
  if (typeof phone !== "string") {
    return null;
  }
  const trimmedPhone = phone.trim();
  if (trimmedPhone.length > PHONE_LIMIT) {
    return null;
  }
  return { name: trimmedName, phone: trimmedPhone === "" ? null : trimmedPhone };
}

function sessionIsOpen(
  session: { revokedAt: Date | null; expiresAt: Date },
  now: Date,
): boolean {
  return session.revokedAt === null && session.expiresAt.getTime() > now.getTime();
}
