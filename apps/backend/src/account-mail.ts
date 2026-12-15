import { EmailClient } from "@azure/communication-email";

export type AccountMail = {
  to: string;
  subject: string;
  plainText: string;
};

/** Send one account message when Azure email is configured. A missing setup does not throw. */
export async function sendAccountMail(message: AccountMail, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const settings = accountMailSettings(env);
  if (settings === null) return;
  const client = new EmailClient(settings.connectionString);
  const poller = await client.beginSend({
    senderAddress: settings.senderAddress,
    content: { subject: message.subject, plainText: message.plainText },
    recipients: { to: [{ address: message.to }] },
  });
  const result = await poller.pollUntilDone();
  if (result.status !== "Succeeded") {
    throw new Error("The account email was not accepted.");
  }
}

function accountMailSettings(env: NodeJS.ProcessEnv): { connectionString: string; senderAddress: string } | null {
  const senderAddress = env["EMAIL_SENDER_ADDRESS"]?.trim() ?? "";
  const connectionString = env["COMMUNICATION_SERVICES_CONNECTION_STRING"]?.trim() ?? "";
  const endpoint = env["COMMUNICATION_SERVICES_ENDPOINT"]?.trim() ?? "";
  const accessKey = env["COMMUNICATION_SERVICES_ACCESS_KEY"]?.trim() ?? "";
  if (connectionString === "" && endpoint === "" && accessKey === "") return null;
  if (senderAddress === "" || (connectionString === "" && (endpoint === "" || accessKey === ""))) {
    throw new Error("Account email is not configured.");
  }
  if (connectionString !== "") return { connectionString, senderAddress };
  const normalized = endpoint.endsWith("/") ? endpoint : `${endpoint}/`;
  return { connectionString: `endpoint=${normalized};accesskey=${accessKey}`, senderAddress };
}
