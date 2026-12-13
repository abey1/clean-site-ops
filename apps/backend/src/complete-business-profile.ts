import { randomUUID } from "node:crypto";
import { verifiedBusinessId, withBusinessContext, type Prisma } from "@cleaning-platform/database";
import { openBlobStore } from "./blob-store.js";
import { enqueueOutboxEvent } from "./outbox-event.js";
import { openInviteMembership } from "./open-invite-membership.js";

const ownerRoles = ["BUSINESS_OWNER"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const fields = {
  tradingName: 200,
  businessPhone: 30,
  addressLine1: 200,
  addressLine2: 200,
  suburb: 100,
  state: 100,
  postcode: 20,
  country: 100,
} as const;

type FieldName = keyof typeof fields;

export type BusinessProfileDetails = {
  tradingName: string | null;
  businessEmail: string;
  businessPhone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  suburb: string | null;
  state: string | null;
  postcode: string | null;
  country: string | null;
  logo: "none" | "pending" | "ready";
};

export type ReadBusinessProfile =
  | { outcome: "listed"; profile: BusinessProfileDetails }
  | { error: "session" | "forbidden" | "business" };

export type SavedBusinessProfile =
  | { outcome: "saved"; profile: BusinessProfileDetails }
  | { error: "session" | "forbidden" | "business" | "profile" };

export type AuthorisedLogo =
  | { outcome: "authorised"; attachmentId: string; uploadUrl: string; expiresAt: string }
  | { error: "session" | "forbidden" | "business" | "logo" | "storage" };

/** Optional profile details after registration. Billing does not have to be active. */
export async function readBusinessProfile(input: {
  sessionId: unknown;
  membershipId: unknown;
  now?: Date;
}): Promise<ReadBusinessProfile> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), ownerRoles);
  if ("error" in opened) return opened;
  const profile = await withBusinessContext(verifiedBusinessId(opened.businessId), (tx) => loadProfile(tx, opened.businessId));
  if (profile === null) return { error: "business" };
  return { outcome: "listed", profile };
}

/** Save the optional profile. Legal name, email, and time zone stay as registered. */
export async function saveBusinessProfile(input: {
  sessionId: unknown;
  membershipId: unknown;
  tradingName: unknown;
  businessPhone: unknown;
  addressLine1: unknown;
  addressLine2: unknown;
  suburb: unknown;
  state: unknown;
  postcode: unknown;
  country: unknown;
  now?: Date;
}): Promise<SavedBusinessProfile> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), ownerRoles);
  if ("error" in opened) return opened;
  const parsed = parseProfile(input);
  if (parsed === null) return { error: "profile" };
  const profile = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const business = await tx.business.findUnique({ where: { id: opened.businessId }, select: { id: true, status: true } });
    if (business === null || business.status !== "ACTIVE") return null;
    await tx.business.update({ where: { id: opened.businessId }, data: parsed });
    return loadProfile(tx, opened.businessId);
  });
  if (profile === null) return { error: "business" };
  return { outcome: "saved", profile };
}

/** One optional logo. A pending upload can be authorised again. A finished logo is not replaced here. */
export async function authoriseBusinessLogo(input: {
  sessionId: unknown;
  membershipId: unknown;
  attachmentId?: unknown;
  now?: Date;
}): Promise<AuthorisedLogo> {
  const now = input.now ?? new Date();
  const opened = await openInviteMembership(input.sessionId, input.membershipId, now, ownerRoles);
  if ("error" in opened) return opened;
  const retryId = input.attachmentId === undefined || input.attachmentId === null || input.attachmentId === "" ? null : input.attachmentId;
  if (retryId !== null && (typeof retryId !== "string" || !uuidPattern.test(retryId))) return { error: "logo" };
  let reserved: { attachmentId: string; storageKey: string } | { error: "business" | "logo" };
  try {
    reserved = await withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
      const business = await tx.business.findUnique({
        where: { id: opened.businessId },
        select: { id: true, status: true, logoFileId: true },
      });
      if (business === null || business.status !== "ACTIVE") return { error: "business" as const };
      if (business.logoFileId !== null) {
        const existing = await tx.attachment.findFirst({
          where: { id: business.logoFileId, businessId: opened.businessId, entityType: "Business", entityId: opened.businessId, deletedAt: null },
          select: { id: true, storageKey: true, status: true },
        });
        if (existing === null) return { error: "logo" as const };
        if (retryId !== null && retryId !== existing.id) return { error: "logo" as const };
        if (existing.status === "AVAILABLE") return { error: "logo" as const };
        if (existing.status !== "PENDING_UPLOAD" && existing.status !== "PROCESSING" && existing.status !== "FAILED") return { error: "logo" as const };
        await tx.attachment.update({ where: { id: existing.id }, data: { status: "PENDING_UPLOAD" } });
        return { attachmentId: existing.id, storageKey: existing.storageKey };
      }
      if (retryId !== null) return { error: "logo" as const };
      const attachmentId = randomUUID();
      const storageKey = `businesses/${opened.businessId}/attachments/${attachmentId}/original`;
      await tx.attachment.create({
        data: {
          id: attachmentId,
          businessId: opened.businessId,
          entityType: "Business",
          entityId: opened.businessId,
          storageKey,
          mimeType: "application/octet-stream",
          status: "PENDING_UPLOAD",
          uploadedByUserId: opened.userId,
        },
      });
      await tx.business.update({ where: { id: opened.businessId }, data: { logoFileId: attachmentId } });
      return { attachmentId, storageKey };
    });
  } catch {
    return { error: "logo" };
  }
  if ("error" in reserved) return reserved;
  try {
    const expiresAt = new Date(now.getTime() + uploadAuthorisationSeconds() * 1000);
    const store = openBlobStore();
    await store.ensureContainer();
    return {
      outcome: "authorised",
      attachmentId: reserved.attachmentId,
      uploadUrl: store.uploadUrl(reserved.storageKey, expiresAt),
      expiresAt: expiresAt.toISOString(),
    };
  } catch {
    return { error: "storage" };
  }
}

/** Queue validation after the logo bytes are stored. */
export async function markBusinessLogoReady(input: {
  sessionId: unknown;
  membershipId: unknown;
  attachmentId: unknown;
  now?: Date;
}): Promise<{ outcome: "queued" } | { error: "session" | "forbidden" | "business" | "logo" }> {
  const opened = await openInviteMembership(input.sessionId, input.membershipId, input.now ?? new Date(), ownerRoles);
  if ("error" in opened) return opened;
  if (typeof input.attachmentId !== "string" || !uuidPattern.test(input.attachmentId)) return { error: "logo" };
  const attachmentId = input.attachmentId;
  return withBusinessContext(verifiedBusinessId(opened.businessId), async (tx) => {
    const business = await tx.business.findUnique({
      where: { id: opened.businessId },
      select: { status: true, logoFileId: true },
    });
    if (business === null || business.status !== "ACTIVE") return { error: "business" as const };
    if (business.logoFileId !== attachmentId) return { error: "logo" as const };
    const attachment = await tx.attachment.findFirst({
      where: {
        id: attachmentId,
        businessId: opened.businessId,
        entityType: "Business",
        entityId: opened.businessId,
        deletedAt: null,
        status: { in: ["PENDING_UPLOAD", "FAILED"] },
      },
      select: { id: true },
    });
    if (attachment === null) return { error: "logo" as const };
    await tx.attachment.update({ where: { id: attachment.id }, data: { status: "PROCESSING" } });
    await enqueueOutboxEvent(tx, {
      businessId: opened.businessId,
      eventType: "ATTACHMENT_UPLOADED",
      entityType: "Attachment",
      entityId: attachment.id,
      deduplicationKey: `attachment-finalise:${attachment.id}`,
    });
    return { outcome: "queued" as const };
  });
}

async function loadProfile(tx: Prisma.TransactionClient, businessId: string): Promise<BusinessProfileDetails | null> {
  const business = await tx.business.findUnique({
    where: { id: businessId },
    select: {
      status: true,
      tradingName: true,
      businessEmail: true,
      businessPhone: true,
      addressLine1: true,
      addressLine2: true,
      suburb: true,
      state: true,
      postcode: true,
      country: true,
      logoFile: { select: { status: true, deletedAt: true } },
    },
  });
  if (business === null || business.status !== "ACTIVE") return null;
  const logo = business.logoFile === null || business.logoFile.deletedAt !== null
    ? "none"
    : business.logoFile.status === "AVAILABLE"
      ? "ready"
      : "pending";
  return {
    tradingName: business.tradingName,
    businessEmail: business.businessEmail,
    businessPhone: business.businessPhone,
    addressLine1: business.addressLine1,
    addressLine2: business.addressLine2,
    suburb: business.suburb,
    state: business.state,
    postcode: business.postcode,
    country: business.country,
    logo,
  };
}

function parseProfile(input: Record<FieldName, unknown>): Record<FieldName, string | null> | null {
  const parsed = {} as Record<FieldName, string | null>;
  for (const name of Object.keys(fields) as FieldName[]) {
    const value = optionalText(input[name], fields[name]);
    if (value === "invalid") return null;
    parsed[name] = value;
  }
  return parsed;
}

function optionalText(value: unknown, limit: number): string | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return "invalid";
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.length > limit) return "invalid";
  return trimmed;
}

function uploadAuthorisationSeconds(): number {
  const raw = process.env.UPLOAD_AUTHORISATION_SECONDS?.trim() ?? "600";
  const parsed = Number(raw);
  return /^[1-9][0-9]*$/.test(raw) && Number.isSafeInteger(parsed) ? parsed : 600;
}
