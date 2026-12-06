import type Stripe from "stripe";
import { requireBusinessId } from "./ids.js";

export type CreateBusinessCustomerInput = {
  businessId: string;
  businessName: string;
  ownerEmail: string;
  idempotencyKey: string;
};

/** Create the one Stripe Customer for a business. Retry with the same idempotency key. */
export async function createBusinessCustomer(
  stripe: Stripe,
  input: CreateBusinessCustomerInput,
): Promise<string> {
  const businessId = requireBusinessId(input.businessId);
  const name = input.businessName.trim();
  const email = input.ownerEmail.trim();
  if (name.length === 0 || email.length === 0 || !email.includes("@")) {
    throw new Error("A business name and owner email are required.");
  }
  const customer = await stripe.customers.create(
    {
      name,
      email,
      metadata: { businessId },
    },
    { idempotencyKey: requireIdempotencyKey(input.idempotencyKey) },
  );
  return customer.id;
}

export function requireIdempotencyKey(value: string): string {
  const key = value.trim();
  if (key.length < 8 || key.length > 255 || /\s/.test(key)) {
    throw new Error("idempotencyKey must be 8 to 255 characters without spaces.");
  }
  return key;
}
