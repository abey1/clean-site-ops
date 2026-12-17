export type AccountMail = {
  to: string;
  subject: string;
  plainText: string;
};

/** One way to hand an account message to a mail system. */
export interface EmailProvider {
  send(message: AccountMail): Promise<void>;
}
