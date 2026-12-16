import type Stripe from "stripe";

// Pure webhook logic, separated from the route handler and from Supabase so it
// can be unit-tested with fake dependencies (see webhook.test.ts).

export interface WebhookDeps {
  /** True if we've already handled this Stripe event id. */
  hasProcessed(eventId: string): Promise<boolean>;
  /** Remember that this event id is handled. */
  markProcessed(eventId: string, type: string): Promise<void>;
  /** Mark an unpaid payment as paid. Must be safe to call twice. */
  markPaymentPaid(paymentId: string, checkoutSessionId: string): Promise<"updated" | "already_paid" | "not_found">;
}

export interface WebhookInput {
  rawBody: string;
  signature: string | null;
  secret: string;
  stripe: Pick<Stripe, "webhooks">;
  deps: WebhookDeps;
}

export interface WebhookResult {
  status: number;
  body: { received: boolean; outcome?: string; error?: string };
}

export async function handleStripeWebhook({ rawBody, signature, secret, stripe, deps }: WebhookInput): Promise<WebhookResult> {
  if (!signature) return { status: 400, body: { received: false, error: "Missing Stripe-Signature header" } };

  // 1. Verify the signature against the RAW body. Anyone can POST to this URL,
  //    so an unverified event must never change data.
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    return { status: 400, body: { received: false, error: "Invalid signature" } };
  }

  // 2. Idempotency: Stripe delivers "at least once", so duplicates are normal.
  if (await deps.hasProcessed(event.id)) {
    return { status: 200, body: { received: true, outcome: "duplicate" } };
  }

  let outcome = "ignored";
  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const paymentId = session.metadata?.payment_id ?? session.client_reference_id;
    if (session.payment_status !== "paid") {
      outcome = "not_paid_yet";
    } else if (!paymentId) {
      outcome = "missing_payment_id";
    } else {
      // If this throws, we return 500 WITHOUT recording the event, so Stripe
      // retries later. markPaymentPaid is conditional (only unpaid -> paid),
      // so a retry or a concurrent duplicate can't double-apply it.
      try {
        outcome = await deps.markPaymentPaid(paymentId, session.id);
      } catch {
        return { status: 500, body: { received: false, error: "Could not update payment" } };
      }
    }
  }

  await deps.markProcessed(event.id, event.type);
  return { status: 200, body: { received: true, outcome } };
}
