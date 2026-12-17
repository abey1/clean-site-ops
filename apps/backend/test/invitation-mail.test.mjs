import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

const saved = {
  appEnv: process.env.APP_ENV,
  provider: process.env.EMAIL_PROVIDER,
  endpoint: process.env.COMMUNICATION_SERVICES_ENDPOINT,
  accessKey: process.env.COMMUNICATION_SERVICES_ACCESS_KEY,
  connectionString: process.env.COMMUNICATION_SERVICES_CONNECTION_STRING,
  sender: process.env.EMAIL_SENDER_ADDRESS,
};

const { deliverInvitationMail, resetInvitationDelivery } = await import("../dist/invitation-mail.js");

after(() => {
  restore("APP_ENV", saved.appEnv);
  restore("EMAIL_PROVIDER", saved.provider);
  restore("COMMUNICATION_SERVICES_ENDPOINT", saved.endpoint);
  restore("COMMUNICATION_SERVICES_ACCESS_KEY", saved.accessKey);
  restore("COMMUNICATION_SERVICES_CONNECTION_STRING", saved.connectionString);
  restore("EMAIL_SENDER_ADDRESS", saved.sender);
  resetInvitationDelivery();
});

describe("invitation mail", () => {
  it("does not send when Azure email is not configured", async () => {
    clearMailEnv();
    const link = "http://127.0.0.1:5173/invitation?token=secret-token";
    await deliverInvitationMail({ to: "person@example.test", link });
  });

  it("rejects a partial Azure email setup without revealing the link", async () => {
    clearMailEnv();
    process.env.EMAIL_PROVIDER = "azure";
    process.env.COMMUNICATION_SERVICES_ENDPOINT = "https://example.communication.azure.com";
    const link = "http://127.0.0.1:5173/invitation?token=secret-token";
    await assert.rejects(
      () => deliverInvitationMail({ to: "person@example.test", link }),
      (error) => {
        assert.equal(error instanceof Error, true);
        assert.equal(error.message.includes("secret-token"), false);
        assert.equal(error.message.includes(link), false);
        return true;
      },
    );
  });
});

function clearMailEnv() {
  process.env.APP_ENV = "development";
  delete process.env.EMAIL_PROVIDER;
  delete process.env.COMMUNICATION_SERVICES_ENDPOINT;
  delete process.env.COMMUNICATION_SERVICES_ACCESS_KEY;
  delete process.env.COMMUNICATION_SERVICES_CONNECTION_STRING;
  delete process.env.EMAIL_SENDER_ADDRESS;
}

function restore(name, value) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
