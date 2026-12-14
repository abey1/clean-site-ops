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
  const settings = mailSettings(process.env);
  if (settings === null) return;
  const { EmailClient } = await import("@azure/communication-email");
  const client = new EmailClient(settings.connectionString);
  const poller = await client.beginSend({
    senderAddress: settings.senderAddress,
    content: {
      subject: "You are invited",
      plainText: `You are invited to join a cleaning business. Open this link to accept the invitation:\n\n${message.link}\n\nThe link expires in seven days.`,
    },
    recipients: { to: [{ address: message.to }] },
  });
  const result = await poller.pollUntilDone();
  if (result.status !== "Succeeded") {
    throw new Error("The invitation email was not accepted.");
  }
}

function mailSettings(env: NodeJS.ProcessEnv): { connectionString: string; senderAddress: string } | null {
  const senderAddress = env["EMAIL_SENDER_ADDRESS"]?.trim() ?? "";
  const connectionString = env["COMMUNICATION_SERVICES_CONNECTION_STRING"]?.trim() ?? "";
  const endpoint = env["COMMUNICATION_SERVICES_ENDPOINT"]?.trim() ?? "";
  const accessKey = env["COMMUNICATION_SERVICES_ACCESS_KEY"]?.trim() ?? "";
  if (connectionString === "" && endpoint === "" && accessKey === "") return null;
  if (senderAddress === "" || (connectionString === "" && (endpoint === "" || accessKey === ""))) {
    throw new Error("Invitation email is not configured.");
  }
  if (connectionString !== "") return { connectionString, senderAddress };
  const normalized = endpoint.endsWith("/") ? endpoint : `${endpoint}/`;
  return { connectionString: `endpoint=${normalized};accesskey=${accessKey}`, senderAddress };
}
