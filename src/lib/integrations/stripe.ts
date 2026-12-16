import "server-only";
import Stripe from "stripe";

/**
 * Returns a Stripe client in TEST MODE, or null when STRIPE_SECRET_KEY is unset
 * (the app then uses a mock checkout that marks the payment paid locally).
 * Live keys are refused outright: this is a portfolio project and must never
 * move real money.
 */
export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (!key.startsWith("sk_test_") && !key.startsWith("rk_test_")) {
    throw new Error("Only Stripe TEST keys (sk_test_...) are allowed in this project.");
  }
  return new Stripe(key);
}

export function getStripeWebhookSecret(): string | null {
  return process.env.STRIPE_WEBHOOK_SECRET || null;
}

interface CheckoutInput {
  paymentId: string;
  description: string;
  amountCents: number;
  currency: string;
  appUrl: string;
}

/** Creates a hosted Stripe Checkout page for one registration fee. */
export async function createCheckoutSession(stripe: Stripe, input: CheckoutInput) {
  return stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: input.currency,
          unit_amount: input.amountCents,
          product_data: { name: input.description },
        },
      },
    ],
    // The webhook uses this to find our payment row. Only an opaque id goes to
    // Stripe, no child details.
    client_reference_id: input.paymentId,
    metadata: { payment_id: input.paymentId },
    success_url: `${input.appUrl}/payments?checkout=success`,
    cancel_url: `${input.appUrl}/payments?checkout=cancelled`,
  });
}
