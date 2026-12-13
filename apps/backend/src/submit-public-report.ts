import { getPrismaClient } from "@cleaning-platform/database";
import { hashAccountToken } from "./account-token.js";

const reportTypes = ["CLEANING_ATTENTION", "CLEANING_RELATED_HAZARD"] as const;

type ReportType = (typeof reportTypes)[number];

export type SubmitPublicReportResult =
  | { outcome: "received"; reportId: string }
  | { error: "label" | "report" };

/**
 * Store one public cleaning report as RECEIVED at the server time.
 * Contact is optional. The database function takes the business from the active site code.
 * The caller cannot choose a business, a site, or a timestamp.
 */
export async function submitPublicReport(input: {
  token: unknown;
  reportType: unknown;
  description: unknown;
  locationDetail?: unknown;
  reporterName?: unknown;
  reporterEmail?: unknown;
  reporterPhone?: unknown;
}): Promise<SubmitPublicReportResult> {
  if (typeof input.token !== "string" || input.token.trim() === "") {
    return { error: "label" };
  }
  if (typeof input.reportType !== "string" || !reportTypes.includes(input.reportType as ReportType)) {
    return { error: "report" };
  }
  const description = text(input.description, 4000);
  if (description === null) return { error: "report" };
  const locationDetail = optional(input.locationDetail, 200);
  const reporterName = optional(input.reporterName, 160);
  const reporterEmail = optional(input.reporterEmail, 254);
  const reporterPhone = optional(input.reporterPhone, 30);
  if (locationDetail === "invalid" || reporterName === "invalid" || reporterEmail === "invalid" || reporterPhone === "invalid") {
    return { error: "report" };
  }
  if (reporterEmail !== null && !reporterEmail.includes("@")) return { error: "report" };
  const tokenHash = hashAccountToken(input.token.trim());
  const db = getPrismaClient("app_public_report");
  try {
    const rows = await db.$queryRaw<Array<{ id: string }>>`
      SELECT public.submit_public_report(
        ${tokenHash},
        ${input.reportType},
        ${description},
        ${locationDetail},
        ${reporterName},
        ${reporterEmail},
        ${reporterPhone}
      )::text AS id
    `;
    const reportId = rows[0]?.id;
    if (typeof reportId !== "string" || reportId === "") return { error: "label" };
    return { outcome: "received", reportId };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("not an active site label") || message.includes("token and description are required")) {
      return { error: "label" };
    }
    throw error;
  }
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > max) return null;
  return trimmed;
}

function optional(value: unknown, max: number): string | null | "invalid" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return "invalid";
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.length > max) return "invalid";
  return trimmed;
}
