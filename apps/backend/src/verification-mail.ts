import { sendAccountMail } from "./account-mail.js";

export type VerificationMessage = {
  to: string;
  link: string;
};

const localOrigin = "http://127.0.0.1:5173";

let deliver: (message: VerificationMessage) => void | Promise<void> = sendVerificationMail;

/** Hand the verification link to the selected email provider. The raw token is not logged. */
export async function deliverVerificationMail(message: VerificationMessage): Promise<void> {
  await deliver(message);
}

async function sendVerificationMail(message: VerificationMessage): Promise<void> {
  await sendAccountMail({
    to: message.to,
    subject: "Verify your email",
    plainText: `Open this link to verify your email:\n${message.link}\n\nThe link expires in one day.`,
  });
}

/** Tests replace the sender so they can read the link. The API process does not keep it. */
export function setVerificationDelivery(
  next: (message: VerificationMessage) => void | Promise<void>,
): void {
  deliver = next;
}

export function resetVerificationDelivery(): void {
  deliver = () => {};
}

export function verificationPublicOrigin(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env["APP_PUBLIC_ORIGIN"]?.trim() ?? "";
  if (configured === "") {
    return localOrigin;
  }
  return configured.endsWith("/") ? configured.slice(0, -1) : configured;
}

export function verificationLink(origin: string, token: string): string {
  const base = origin.endsWith("/") ? origin.slice(0, -1) : origin;
  return `${base}/verify-email?token=${encodeURIComponent(token)}`;
}
