import { sendAccountMail } from "./account-mail.js";

export type PasswordResetMessage = {
  to: string;
  link: string;
};

const localOrigin = "http://127.0.0.1:5173";

let deliver: (message: PasswordResetMessage) => void | Promise<void> = sendPasswordResetMail;

/** Hand the reset link to Azure Communication Services. The raw token is not logged. */
export async function deliverPasswordResetMail(message: PasswordResetMessage): Promise<void> {
  await deliver(message);
}

/** Tests replace the sender so they can read the link. The API process does not keep it. */
export function setPasswordResetDelivery(next: (message: PasswordResetMessage) => void | Promise<void>): void {
  deliver = next;
}

export function resetPasswordResetDelivery(): void {
  deliver = () => {};
}

export function passwordResetPublicOrigin(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env["APP_PUBLIC_ORIGIN"]?.trim() ?? "";
  if (configured === "") {
    return localOrigin;
  }
  return configured.endsWith("/") ? configured.slice(0, -1) : configured;
}

export function passwordResetLink(origin: string, token: string): string {
  const base = origin.endsWith("/") ? origin.slice(0, -1) : origin;
  return `${base}/reset-password?token=${encodeURIComponent(token)}`;
}

async function sendPasswordResetMail(message: PasswordResetMessage): Promise<void> {
  await sendAccountMail({
    to: message.to,
    subject: "Reset your password",
    plainText: `Open this link to choose a new password:\n\n${message.link}\n\nThe link expires in one hour.`,
  });
}
