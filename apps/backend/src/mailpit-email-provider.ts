import { createTransport, type Transporter } from "nodemailer";
import type { EmailProvider, AccountMail } from "./email-provider.js";

export type MailpitEmailSettings = {
  provider: "mailpit";
  host: string;
  port: number;
  senderAddress: string;
};

type MailpitTransport = Pick<Transporter, "sendMail">;

let transportFactory: ((settings: MailpitEmailSettings) => MailpitTransport) | null = null;

/** Tests replace the SMTP connection so they do not open a socket. */
export function setMailpitTransportFactory(
  factory: (settings: MailpitEmailSettings) => MailpitTransport,
): void {
  transportFactory = factory;
}

export function resetMailpitTransportFactory(): void {
  transportFactory = null;
}

/**
 * Send through Mailpit's local SMTP server.
 * Mailpit accepts any recipient, including example.com addresses.
 * The message body is not logged.
 */
export function createMailpitEmailProvider(settings: MailpitEmailSettings): EmailProvider {
  const transport =
    transportFactory === null
      ? createTransport({
          host: settings.host,
          port: settings.port,
          secure: false,
          connectionTimeout: 10_000,
          greetingTimeout: 10_000,
          socketTimeout: 20_000,
        })
      : transportFactory(settings);
  return {
    async send(message: AccountMail): Promise<void> {
      try {
        await transport.sendMail({
          from: settings.senderAddress,
          to: message.to,
          subject: message.subject,
          text: message.plainText,
        });
      } catch {
        throw new Error("The account email was not accepted.");
      }
    },
  };
}
