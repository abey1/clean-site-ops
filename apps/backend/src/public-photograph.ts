import { getPrismaClient } from "@cleaning-platform/database";
import { readApiSettings } from "./api-settings.js";
import { openBlobStore } from "./blob-store.js";
import { allowPublicReportAttempt } from "./public-report-rate-limit.js";
import { readPublicUploadToken, signPublicUploadToken } from "./public-upload-token.js";

export type PublicPhotographUpload =
  | { outcome: "authorised"; attachmentId: string; uploadUrl: string; expiresAt: string; uploadToken: string }
  | { error: "token" | "limit" | "storage" };

/**
 * Authorise one anonymous photograph for a report.
 * The signed token supplies the report and the business. A site code cannot.
 * A failed upload retries the same attachment. A fourth anonymous photograph is rejected.
 */
export async function authorisePublicPhotograph(input: {
  uploadToken: unknown;
  clientAddress?: unknown;
  now?: Date;
}): Promise<PublicPhotographUpload> {
  const now = input.now ?? new Date();
  const claims = readPublicUploadToken(input.uploadToken, now);
  if (claims === null) return { error: "token" };
  const address = typeof input.clientAddress === "string" && input.clientAddress.trim() !== ""
    ? input.clientAddress.trim()
    : "unknown";
  if (!allowPublicReportAttempt("upload", claims.tokenHash, address, now)) {
    return { error: "limit" };
  }
  const db = getPrismaClient("app_public_report");
  let reserved: { id: string; storageKey: string };
  try {
    const rows = await db.$queryRaw<Array<{ attachment_id: string; storage_key: string }>>`
      SELECT attachment_id::text, storage_key
      FROM public.authorise_public_report_upload(${claims.reportId}::uuid, ${claims.businessId}::uuid)
    `;
    const row = rows[0];
    if (row === undefined || row.attachment_id === "" || row.storage_key === "") return { error: "token" };
    reserved = { id: row.attachment_id, storageKey: row.storage_key };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("at most three photographs")) return { error: "limit" };
    if (message.includes("not authorised")) return { error: "token" };
    throw error;
  }
  try {
    const settings = readApiSettings();
    const cap = new Date(now.getTime() + settings.uploadAuthorisationSeconds * 1000);
    const tokenExpiry = new Date(claims.exp * 1000);
    const expiresAt = tokenExpiry.getTime() < cap.getTime() ? tokenExpiry : cap;
    const store = openBlobStore();
    await store.ensureContainer();
    const uploadToken = signPublicUploadToken(claims, now);
    if (uploadToken === null) return { error: "storage" };
    return {
      outcome: "authorised",
      attachmentId: reserved.id,
      uploadUrl: store.uploadUrl(reserved.storageKey, expiresAt),
      expiresAt: expiresAt.toISOString(),
      uploadToken,
    };
  } catch {
    return { error: "storage" };
  }
}

export async function signUploadTokenForReport(
  reportId: string,
  tokenHash: string,
  now: Date,
): Promise<string | null> {
  const db = getPrismaClient("app_public_report");
  try {
    const rows = await db.$queryRaw<Array<{ id: string }>>`
      SELECT public.public_report_business(${reportId}::uuid, ${tokenHash})::text AS id
    `;
    const businessId = rows[0]?.id;
    if (typeof businessId !== "string" || businessId === "") return null;
    return signPublicUploadToken({ reportId, businessId, tokenHash }, now);
  } catch {
    return null;
  }
}
