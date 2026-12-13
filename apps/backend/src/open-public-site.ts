import { getPrismaClient } from "@cleaning-platform/database";
import { hashAccountToken } from "./account-token.js";

export type OpenPublicSiteResult =
  | { outcome: "open"; siteName: string }
  | { error: "label" };

/**
 * Open the public page for one active site code.
 * The token is resolved in the database. The caller cannot pass a business id.
 * Opening the page does not create a report.
 */
export async function openPublicSite(input: { token: unknown }): Promise<OpenPublicSiteResult> {
  if (typeof input.token !== "string" || input.token.trim() === "") {
    return { error: "label" };
  }
  const tokenHash = hashAccountToken(input.token.trim());
  const db = getPrismaClient("app_public_report");
  try {
    const rows = await db.$queryRaw<Array<{ site_name: string | null }>>`
      SELECT public.open_public_site(${tokenHash}) AS site_name
    `;
    const siteName = rows[0]?.site_name;
    if (typeof siteName !== "string" || siteName.trim() === "") {
      return { error: "label" };
    }
    return { outcome: "open", siteName };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("public site token")) {
      return { error: "label" };
    }
    throw error;
  }
}
