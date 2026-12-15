import { sendAccountMail } from "./account-mail.js";

export type InvitationMessage = {
  to: string;
  link: string;
};

const localOrigin = "http://127.0.0.1:5173";

let deliver: (message: InvitationMessage) => void | Promise<void> = sendInvitationMail;

/** Hand the invitation link to Azure Communication Services. The raw token is not logged. */
export async function deliverInvitationMail(message: InvitationMessage): Promise<void> {
  await deliver(message);
}

/** Tests replace the sender so they can read the link. The API process does not keep it. */
export function setInvitationDelivery(next: (message: InvitationMessage) => void | Promise<void>): void {
  deliver = next;
}

export function resetInvitationDelivery(): void {
  deliver = () => {};
}

export function invitationPublicOrigin(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env["APP_PUBLIC_ORIGIN"]?.trim() ?? "";
  if (configured === "") {
    return localOrigin;
  }
  return configured.endsWith("/") ? configured.slice(0, -1) : configured;
}

export function invitationLink(origin: string, token: string): string {
  const base = origin.endsWith("/") ? origin.slice(0, -1) : origin;
  return `${base}/invitation?token=${encodeURIComponent(token)}`;
}

async function sendInvitationMail(message: InvitationMessage): Promise<void> {
  await sendAccountMail({
    to: message.to,
    subject: "You are invited",
    plainText: `You are invited to join a cleaning business. Open this link to accept the invitation:\n\n${message.link}\n\nThe link expires in seven days.`,
  });
}
