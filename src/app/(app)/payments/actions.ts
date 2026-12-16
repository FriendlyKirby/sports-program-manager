"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getAppUrl } from "@/lib/env";
import { createCheckoutSession, getStripe } from "@/lib/integrations/stripe";
import { markPaymentPaid } from "@/lib/payments/mark-paid";
import { fieldErrors, formToObject, paymentSchema, uuid } from "@/lib/validators";
import type { FormState, Payment } from "@/lib/types";

export async function createPayment(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireStaff();
  const parsed = paymentSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const { player_id, description, amount } = parsed.data;
  const { error } = await supabase.from("payments").insert({ player_id, description, amount_cents: amount });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/payments");
  return { ok: true, message: "Fee added." };
}

/**
 * Starts payment for one unpaid fee.
 * - Stripe configured: create a hosted Checkout session and send the browser
 *   there. The payment is only marked paid later, by the signed webhook.
 * - No Stripe keys: mock checkout. Mark it paid right away so the whole flow
 *   can be demoed with zero accounts.
 */
export async function startCheckout(paymentId: string) {
  const { supabase } = await requireStaff();
  if (!uuid.safeParse(paymentId).success) return;

  const { data } = await supabase.from("payments").select("*").eq("id", paymentId).eq("status", "unpaid").maybeSingle();
  const payment = data as Payment | null;
  if (!payment) redirect("/payments?checkout=not_found");

  const stripe = getStripe();
  if (!stripe) {
    await markPaymentPaid(supabase, payment.id, null);
    revalidatePath("/payments");
    redirect("/payments?checkout=mock");
  }

  const session = await createCheckoutSession(stripe, {
    paymentId: payment.id,
    description: payment.description,
    amountCents: payment.amount_cents,
    currency: payment.currency,
    appUrl: getAppUrl(),
  });
  await supabase.from("payments").update({ stripe_checkout_session_id: session.id }).eq("id", payment.id);
  if (!session.url) throw new Error("Stripe did not return a checkout URL");
  redirect(session.url);
}
