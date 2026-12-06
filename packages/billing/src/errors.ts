/** Configuration or caller input that must be fixed before Stripe is called. */
export class BillingConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BillingConfigError";
  }
}
