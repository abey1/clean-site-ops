import { createAzureEmailProvider } from "./azure-email-provider.js";
import { createMailpitEmailProvider } from "./mailpit-email-provider.js";
import { readAppEnvironment, readEmailDeliverySettings } from "./settings.js";

export type AccountMailMessage = {
  to: string;
  subject: string;
  plainText: string;
};

/**
 * Hand an account message to the selected provider.
 * Development with no provider, or Azure left blank, returns without sending.
 * Mailpit never uses the Azure credentials. A failure does not include the message.
 */
export async function sendAccountMail(
  message: AccountMailMessage,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const settings = readEmailDeliverySettings(env, readAppEnvironment(env));
  if (settings.provider === "none") {
    return;
  }
  if (settings.provider === "mailpit") {
    await createMailpitEmailProvider(settings).send(message);
    return;
  }
  await createAzureEmailProvider(settings).send(message);
}
