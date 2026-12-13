export type InvitationMessage = {
  to: string;
  link: string;
};

const localOrigin = "http://127.0.0.1:5173";

let deliver: (message: InvitationMessage) => void = () => {
  // No SMTP server is configured. Accept the message and do not log the link.
};

/** Hand the invitation link to the local account-mail sender. The raw token is not logged. */
export function deliverInvitationMail(message: InvitationMessage): void {
  deliver(message);
}

/** Tests replace the sender so they can read the link. The API process does not keep it. */
export function setInvitationDelivery(next: (message: InvitationMessage) => void): void {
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
