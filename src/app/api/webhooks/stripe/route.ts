import { NextResponse } from "next/server";
import { getStripe, getStripeWebhookSecret } from "@/lib/integrations/stripe";
import { handleStripeWebhook } from "@/lib/payments/webhook";
import { supabaseWebhookDeps } from "@/lib/payments/mark-paid";
import { createAdminClient } from "@/lib/supabase/admin";

// Stripe calls this URL after a Checkout payment. Local testing:
//   stripe listen --forward-to localhost:3000/api/webhooks/stripe
export async function POST(request: Request) {
  const stripe = getStripe();
  const secret = getStripeWebhookSecret();
  const admin = createAdminClient();
  if (!stripe || !secret || !admin) {
    return NextResponse.json({ error: "Stripe webhook is not configured" }, { status: 503 });
  }

  const result = await handleStripeWebhook({
    rawBody: await request.text(), // raw text, not JSON: the signature covers exact bytes
    signature: request.headers.get("stripe-signature"),
    secret,
    stripe,
    deps: supabaseWebhookDeps(admin),
  });
  return NextResponse.json(result.body, { status: result.status });
}
