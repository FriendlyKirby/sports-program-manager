import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WebhookDeps } from "./webhook";

/**
 * unpaid -> paid, and nothing else. The `.eq("status", "unpaid")` makes the
 * update conditional, so running it twice is harmless (idempotent).
 * Used by the Stripe webhook and by the mock checkout when Stripe isn't set up.
 */
export async function markPaymentPaid(
  supabase: SupabaseClient,
  paymentId: string,
  checkoutSessionId: string | null,
): Promise<"updated" | "already_paid" | "not_found"> {
  const { data, error } = await supabase
    .from("payments")
    .update({ status: "paid", paid_at: new Date().toISOString(), stripe_checkout_session_id: checkoutSessionId })
    .eq("id", paymentId)
    .eq("status", "unpaid")
    .select("id");
  if (error) throw new Error(error.message);
  if (data && data.length > 0) return "updated";

  const { data: existing } = await supabase.from("payments").select("id").eq("id", paymentId).maybeSingle();
  return existing ? "already_paid" : "not_found";
}

/** Supabase-backed implementation of the webhook's dependencies. */
export function supabaseWebhookDeps(admin: SupabaseClient): WebhookDeps {
  return {
    async hasProcessed(eventId) {
      const { data } = await admin.from("stripe_events").select("event_id").eq("event_id", eventId).maybeSingle();
      return Boolean(data);
    },
    async markProcessed(eventId, type) {
      // upsert so a concurrent duplicate delivery doesn't fail on the primary key.
      const { error } = await admin.from("stripe_events").upsert({ event_id: eventId, type }, { onConflict: "event_id" });
      if (error) console.error("[stripe] could not record event:", error.message);
    },
    markPaymentPaid: (paymentId, checkoutSessionId) => markPaymentPaid(admin, paymentId, checkoutSessionId),
  };
}
