import { finaliseAttachment, type FinalisedAttachment } from "@cleaning-platform/backend/photographs";
import { assertProcessLogin } from "./process-login.js";

/**
 * Worker entry for one photograph.
 * The API can queue the job. It cannot mark the photograph available.
 */
export async function finaliseUploadedAttachment(input: {
  businessId: string;
  attachmentId: string;
}): Promise<FinalisedAttachment> {
  assertProcessLogin("app_worker");
  return finaliseAttachment(input);
}
