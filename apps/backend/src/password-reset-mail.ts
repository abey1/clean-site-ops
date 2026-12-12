export type PasswordResetMessage = {
  to: string;
  link: string;
};

const localOrigin = "http://127.0.0.1:5173";

let deliver: (message: PasswordResetMessage) => void = () => {
  // No SMTP server is configured. Accept the message and do not log the link.
};

/** Hand the reset link to the local account-mail sender. The raw token is not logged. */
export function deliverPasswordResetMail(message: PasswordResetMessage): void {
  deliver(message);
}

/** Tests replace the sender so they can read the link. The API process does not keep it. */
export function setPasswordResetDelivery(next: (message: PasswordResetMessage) => void): void {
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
