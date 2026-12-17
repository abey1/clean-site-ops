import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

const savedKeys = [
  "APP_ENV",
  "EMAIL_PROVIDER",
  "EMAIL_SENDER_ADDRESS",
  "MAILPIT_SMTP_HOST",
  "MAILPIT_SMTP_PORT",
  "APP_PUBLIC_ORIGIN",
  "COMMUNICATION_SERVICES_ENDPOINT",
  "COMMUNICATION_SERVICES_ACCESS_KEY",
  "COMMUNICATION_SERVICES_CONNECTION_STRING",
];
const saved = new Map(savedKeys.map((key) => [key, process.env[key]]));

const { readApiSettings } = await import("../dist/api-settings.js");
const { readEmailDeliverySettings, readWorkerSettings } = await import("../dist/settings.js");
const { sendAccountMail } = await import("../dist/account-mail.js");
const { invitationLink, invitationPublicOrigin } = await import("../dist/invitation-mail.js");
const { passwordResetLink, passwordResetPublicOrigin } = await import("../dist/password-reset-mail.js");
const { verificationLink, verificationPublicOrigin } = await import("../dist/verification-mail.js");
const {
  resetMailpitTransportFactory,
  setMailpitTransportFactory,
} = await import("../dist/mailpit-email-provider.js");

const azureKey = "azure-access-key-must-not-leak";

after(() => {
  resetMailpitTransportFactory();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("email provider selection", () => {
  it("ignores Azure credentials in development when Mailpit is not selected and Azure is not selected", () => {
    const settings = readEmailDeliverySettings(
      developmentEnv({
        COMMUNICATION_SERVICES_ENDPOINT: "https://example.communication.azure.com",
        COMMUNICATION_SERVICES_ACCESS_KEY: azureKey,
        EMAIL_SENDER_ADDRESS: "DoNotReply@example.azurecomm.net",
      }),
      "development",
    );
    assert.equal(settings.provider, "none");
    assert.equal(JSON.stringify(settings).includes(azureKey), false);
  });

  it("selects Mailpit in development and does not copy Azure credentials", () => {
    const settings = readEmailDeliverySettings(
      developmentEnv({
        EMAIL_PROVIDER: "mailpit",
        COMMUNICATION_SERVICES_ACCESS_KEY: azureKey,
        COMMUNICATION_SERVICES_CONNECTION_STRING: `endpoint=https://example/;accesskey=${azureKey}`,
      }),
      "development",
    );
    assert.deepEqual(settings, {
      provider: "mailpit",
      host: "127.0.0.1",
      port: 1025,
      senderAddress: "DoNotReply@localhost",
    });
  });

  it("uses the same Mailpit selection for the API and the worker", () => {
    const env = developmentEnv({
      EMAIL_PROVIDER: "mailpit",
      MAILPIT_SMTP_HOST: "mailpit",
      MAILPIT_SMTP_PORT: "1025",
    });
    assert.equal(readApiSettings(env, "development").emailProvider, "mailpit");
    assert.equal(readWorkerSettings(env).emailProvider, "mailpit");
  });

  it("selects Azure in development only when that provider is named and complete", () => {
    const settings = readEmailDeliverySettings(
      developmentEnv({
        EMAIL_PROVIDER: "azure",
        EMAIL_SENDER_ADDRESS: "DoNotReply@example.azurecomm.net",
        COMMUNICATION_SERVICES_ENDPOINT: "https://example.communication.azure.com",
        COMMUNICATION_SERVICES_ACCESS_KEY: azureKey,
      }),
      "development",
    );
    assert.equal(settings.provider, "azure");
    if (settings.provider !== "azure") return;
    assert.equal(settings.senderAddress, "DoNotReply@example.azurecomm.net");
    assert.equal(settings.connectionString.includes("accesskey="), true);
    assert.equal(settings.connectionString.includes(azureKey), true);
  });

  it("rejects an unknown provider, Mailpit in production, and incomplete production Azure", () => {
    assert.throws(
      () => readEmailDeliverySettings(developmentEnv({ EMAIL_PROVIDER: "smtp" }), "development"),
      /EMAIL_PROVIDER must be mailpit or azure/,
    );
    assert.throws(
      () =>
        readWorkerSettings(
          baseEnv({
            APP_ENV: "production",
            EMAIL_PROVIDER: "mailpit",
            COMMUNICATION_SERVICES_ACCESS_KEY: azureKey,
          }),
        ),
      (error) => {
        assert.match(error.message, /Mailpit is only for local development/);
        assert.equal(error.message.includes(azureKey), false);
        return true;
      },
    );
    assert.throws(
      () => readApiSettings(baseEnv({ APP_ENV: "production", EMAIL_PROVIDER: "azure" }), "production"),
      (error) => {
        assert.match(error.message, /Account email is not configured/);
        assert.equal(error.message.includes(azureKey), false);
        return true;
      },
    );
    const production = readEmailDeliverySettings(
      baseEnv({
        APP_ENV: "production",
        EMAIL_SENDER_ADDRESS: "DoNotReply@example.azurecomm.net",
        COMMUNICATION_SERVICES_CONNECTION_STRING: "endpoint=https://example/;accesskey=configured",
      }),
      "production",
    );
    assert.equal(production.provider, "azure");
  });

  it("sends local test addresses through Mailpit and not Azure", async () => {
    const sent = [];
    setMailpitTransportFactory(() => ({
      sendMail(message) {
        sent.push(message);
        return Promise.resolve({});
      },
    }));
    const env = developmentEnv({
      EMAIL_PROVIDER: "mailpit",
      COMMUNICATION_SERVICES_ENDPOINT: "https://example.communication.azure.com",
      COMMUNICATION_SERVICES_ACCESS_KEY: azureKey,
      EMAIL_SENDER_ADDRESS: "DoNotReply@example.azurecomm.net",
    });
    await sendAccountMail(
      { to: "owner@example.com", subject: "You are invited", plainText: "owner link" },
      env,
    );
    await sendAccountMail(
      { to: "cleaner@example.com", subject: "You are invited", plainText: "cleaner link" },
      env,
    );
    assert.deepEqual(
      sent.map((message) => message.to),
      ["owner@example.com", "cleaner@example.com"],
    );
    assert.equal(JSON.stringify(sent).includes(azureKey), false);
    assert.equal(JSON.stringify(sent).includes("communication.azure.com"), false);
  });

  it("builds invitation, verification, and reset links from the public origin", () => {
    const env = { APP_PUBLIC_ORIGIN: "http://127.0.0.1:5173/" };
    assert.equal(
      invitationLink(invitationPublicOrigin(env), "invite-token"),
      "http://127.0.0.1:5173/invitation?token=invite-token",
    );
    assert.equal(
      verificationLink(verificationPublicOrigin(env), "verify-token"),
      "http://127.0.0.1:5173/verify-email?token=verify-token",
    );
    assert.equal(
      passwordResetLink(passwordResetPublicOrigin(env), "reset-token"),
      "http://127.0.0.1:5173/reset-password?token=reset-token",
    );
  });
});

function developmentEnv(overrides) {
  return baseEnv({ APP_ENV: "development", ...overrides });
}

function baseEnv(overrides) {
  return {
    STRIPE_SECRET_KEY: "rk_test_email_example",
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
    PENDING_UPLOAD_SECONDS: "86400",
    ORPHAN_BLOB_GRACE_SECONDS: "86400",
    ...overrides,
  };
}
