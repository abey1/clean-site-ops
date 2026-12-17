import { readBillingConfig, type BillingConfig } from "@cleaning-platform/billing";
import { readAccessTokenSigningKey } from "./access-token.js";
import {
  PHOTOGRAPH_FORMATS,
  readAppEnvironment,
  readEmailDeliverySettings,
  readSharedLimits,
  readStorageSettings,
  readWholeNumber,
  rejectProductionEmulator,
  type AppEnvironment,
  type EmailProviderName,
  type SharedLimits,
  type StorageSettings,
} from "./settings.js";

export type ApiSettings = SharedLimits & {
  appEnv: AppEnvironment;
  invitationLifetimeSeconds: number;
  emailVerificationLifetimeSeconds: number;
  passwordResetLifetimeSeconds: number;
  photoMaxAttachments: number;
  imageOutputMaxEdgePx: number;
  imageOutputWebpQualityPercent: number;
  imageOutputWebpRetryQualityPercent: number;
  uploadAuthorisationSeconds: number;
  downloadAuthorisationSeconds: number;
  uploadTokenSigningKey: string | null;
  accessTokenSigningKey: string | null;
  storage: StorageSettings | null;
  billing: BillingConfig;
  emailProvider: EmailProviderName;
};

export type ClientVisibleLimits = {
  attachmentMaxBytes: number;
  photoMaxAttachments: number;
  imageOutputMaxEdgePx: number;
  imageOutputWebpQualityPercent: number;
  imageOutputWebpRetryQualityPercent: number;
  photographFormats: typeof PHOTOGRAPH_FORMATS;
};

/**
 * Read the API process configuration.
 * Stripe values are read by the billing package. This does not parse them again.
 * The upload signing key may be absent until public photograph upload.
 */
export function readApiSettings(
  env: NodeJS.ProcessEnv = process.env,
  appEnv: AppEnvironment = readAppEnvironment(env),
): ApiSettings {
  rejectProductionEmulator(appEnv, env);
  const email = readEmailDeliverySettings(env, appEnv);
  const imageOutputWebpQualityPercent = readWholeNumber(
    env["IMAGE_OUTPUT_WEBP_QUALITY_PERCENT"],
    "IMAGE_OUTPUT_WEBP_QUALITY_PERCENT",
    1,
    100,
  );
  const imageOutputWebpRetryQualityPercent = readWholeNumber(
    env["IMAGE_OUTPUT_WEBP_RETRY_QUALITY_PERCENT"],
    "IMAGE_OUTPUT_WEBP_RETRY_QUALITY_PERCENT",
    1,
    100,
  );
  if (imageOutputWebpRetryQualityPercent > imageOutputWebpQualityPercent) {
    throw new Error(
      "IMAGE_OUTPUT_WEBP_RETRY_QUALITY_PERCENT must not be higher than IMAGE_OUTPUT_WEBP_QUALITY_PERCENT.",
    );
  }
  return {
    appEnv,
    ...readSharedLimits(env),
    invitationLifetimeSeconds: readWholeNumber(
      env["INVITATION_LIFETIME_SECONDS"],
      "INVITATION_LIFETIME_SECONDS",
    ),
    emailVerificationLifetimeSeconds: readWholeNumber(
      env["EMAIL_VERIFICATION_LIFETIME_SECONDS"],
      "EMAIL_VERIFICATION_LIFETIME_SECONDS",
    ),
    passwordResetLifetimeSeconds: readWholeNumber(
      env["PASSWORD_RESET_LIFETIME_SECONDS"],
      "PASSWORD_RESET_LIFETIME_SECONDS",
    ),
    photoMaxAttachments: readWholeNumber(
      env["PHOTO_MAX_ATTACHMENTS"],
      "PHOTO_MAX_ATTACHMENTS",
      1,
      3,
    ),
    imageOutputMaxEdgePx: readWholeNumber(
      env["IMAGE_OUTPUT_MAX_EDGE_PX"],
      "IMAGE_OUTPUT_MAX_EDGE_PX",
    ),
    imageOutputWebpQualityPercent,
    imageOutputWebpRetryQualityPercent,
    uploadAuthorisationSeconds: readWholeNumber(
      env["UPLOAD_AUTHORISATION_SECONDS"],
      "UPLOAD_AUTHORISATION_SECONDS",
    ),
    downloadAuthorisationSeconds: readWholeNumber(
      env["DOWNLOAD_AUTHORISATION_SECONDS"],
      "DOWNLOAD_AUTHORISATION_SECONDS",
    ),
    uploadTokenSigningKey: readUploadTokenSigningKey(env["UPLOAD_TOKEN_SIGNING_KEY"]),
    accessTokenSigningKey: readAccessTokenSigningKey(env["ACCESS_TOKEN_SIGNING_KEY"]),
    storage: readStorageSettings(env),
    billing: readBillingConfig(env, appEnv),
    emailProvider: email.provider,
  };
}

/** Numbers the PWA may receive later. Secrets and database URLs are omitted. */
export function clientVisibleLimits(settings: ApiSettings): ClientVisibleLimits {
  return {
    attachmentMaxBytes: settings.attachmentMaxBytes,
    photoMaxAttachments: settings.photoMaxAttachments,
    imageOutputMaxEdgePx: settings.imageOutputMaxEdgePx,
    imageOutputWebpQualityPercent: settings.imageOutputWebpQualityPercent,
    imageOutputWebpRetryQualityPercent: settings.imageOutputWebpRetryQualityPercent,
    photographFormats: PHOTOGRAPH_FORMATS,
  };
}

export function requireUploadTokenSigningKey(settings: ApiSettings): string {
  if (settings.uploadTokenSigningKey === null) {
    throw new Error(
      "UPLOAD_TOKEN_SIGNING_KEY is required before public photograph upload.",
    );
  }
  return settings.uploadTokenSigningKey;
}

function readUploadTokenSigningKey(value: string | undefined): string | null {
  if (value === undefined || value.trim() === "") {
    return null;
  }
  if (/\s/.test(value)) {
    throw new Error("UPLOAD_TOKEN_SIGNING_KEY must be a single token.");
  }
  return value;
}
