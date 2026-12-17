import { EmailClient } from "@azure/communication-email";
import type { EmailProvider, AccountMail } from "./email-provider.js";

export type AzureEmailSettings = {
  provider: "azure";
  connectionString: string;
  senderAddress: string;
};

/** Send through Azure Communication Services. The message body is not logged. */
export function createAzureEmailProvider(settings: AzureEmailSettings): EmailProvider {
  return {
    async send(message: AccountMail): Promise<void> {
      const client = new EmailClient(settings.connectionString);
      const poller = await client.beginSend({
        senderAddress: settings.senderAddress,
        content: {
          subject: message.subject,
          plainText: message.plainText,
        },
        recipients: { to: [{ address: message.to }] },
      });
      const result = await poller.pollUntilDone();
      if (result.status !== "Succeeded") {
        throw new Error("The account email was not accepted.");
      }
    },
  };
}
