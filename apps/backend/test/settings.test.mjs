import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clientVisibleLimits,
  readApiSettings,
  requireUploadTokenSigningKey,
} from "../dist/api-settings.js";
import { readWorkerSettings } from "../dist/settings.js";

const signingKey = "upload-token-signing-key";

function apiEnv(overrides = {}) {
  return {
    APP_ENV: "development",
    STRIPE_SECRET_KEY: "rk_test_settings_example",
    STRIPE_PRICE_BASIC: "price_basic_example",
    STRIPE_PRICE_BUSINESS: "price_business_example",
    STRIPE_PRICE_PROFESSIONAL: "price_professional_example",
    STRIPE_PORTAL_CONFIGURATION_ID: "bpc_example",
    INVITATION_LIFETIME_SECONDS: "604800",
    EMAIL_VERIFICATION_LIFETIME_SECONDS: "86400",
    PASSWORD_RESET_LIFETIME_SECONDS: "3600",
    ATTACHMENT_MAX_BYTES: "5242880",
    PHOTO_MAX_ATTACHMENTS: "3",
    IMAGE_OUTPUT_MAX_EDGE_PX: "1920",
    IMAGE_OUTPUT_WEBP_QUALITY_PERCENT: "80",
    IMAGE_OUTPUT_WEBP_RETRY_QUALITY_PERCENT: "70",
    IMAGE_MAX_DECODED_PIXELS: "24000000",
    UPLOAD_AUTHORISATION_SECONDS: "600",
    DOWNLOAD_AUTHORISATION_SECONDS: "300",
    ...overrides,
  };
}

function workerEnv(overrides = {}) {
  return {
    APP_ENV: "development",
    ATTACHMENT_MAX_BYTES: "5242880",
    IMAGE_MAX_DECODED_PIXELS: "24000000",
    PENDING_UPLOAD_SECONDS: "86400",
    ORPHAN_BLOB_GRACE_SECONDS: "86400",
    ...overrides,
  };
}

describe("server settings", () => {
  it("starts the API without the upload signing key", () => {
    const settings = readApiSettings(apiEnv());
    assert.equal(settings.uploadTokenSigningKey, null);
    assert.equal(settings.accessTokenSigningKey, null);
    assert.equal(settings.photoMaxAttachments, 3);
    assert.equal(settings.emailProvider, "none");
    assert.throws(
      () => requireUploadTokenSigningKey(settings),
      /required before public photograph upload/,
    );
  });

  it("keeps secrets out of the client-visible limits", () => {
    const settings = readApiSettings(
      apiEnv({
        UPLOAD_TOKEN_SIGNING_KEY: signingKey,
        ACCESS_TOKEN_SIGNING_KEY: "access-token-signing-key",
        DATABASE_URL: "postgresql://app_api:secret@localhost/db",
      }),
    );
    const visible = JSON.stringify(clientVisibleLimits(settings));
    assert.equal(visible.includes(signingKey), false);
    assert.equal(visible.includes("access-token-signing-key"), false);
    assert.equal(visible.includes("rk_test_settings_example"), false);
    assert.equal(visible.includes("DATABASE_URL"), false);
    assert.equal(visible.includes("postgresql"), false);
    assert.match(visible, /jpeg/);
  });

  it("rejects a photograph count outside 1 to 3 and a fractional byte size", () => {
    assert.throws(
      () => readApiSettings(apiEnv({ PHOTO_MAX_ATTACHMENTS: "4" })),
      /PHOTO_MAX_ATTACHMENTS must be a whole number from 1 to 3/,
    );
    assert.throws(
      () => readApiSettings(apiEnv({ ATTACHMENT_MAX_BYTES: "5.5" })),
      /ATTACHMENT_MAX_BYTES must be a positive whole number/,
    );
  });

  it("rejects a higher retry quality and a production Azurite key without repeating the key", () => {
    assert.throws(
      () =>
        readApiSettings(
          apiEnv({
            IMAGE_OUTPUT_WEBP_QUALITY_PERCENT: "70",
            IMAGE_OUTPUT_WEBP_RETRY_QUALITY_PERCENT: "80",
          }),
        ),
      /RETRY_QUALITY_PERCENT must not be higher/,
    );
    assert.throws(
      () =>
        readWorkerSettings(
          workerEnv({ APP_ENV: "production", AZURITE_ACCOUNT_KEY: "emulator-account-key" }),
        ),
      (error) => {
        assert.equal(error instanceof Error, true);
        assert.match(error.message, /must not use the Azurite/);
        assert.equal(error.message.includes("emulator-account-key"), false);
        return true;
      },
    );
  });

  it("does not require Stripe settings for the worker", () => {
    const settings = readWorkerSettings(workerEnv());
    assert.equal(settings.pendingUploadSeconds, 86400);
    assert.equal(settings.emailProvider, "none");
    assert.equal(settings.orphanBlobGraceSeconds, 86400);
  });
});
