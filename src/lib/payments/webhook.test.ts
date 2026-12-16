import { describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import { handleStripeWebhook, type WebhookDeps } from "./webhook";

// A real Stripe instance with a fake key: constructEvent / signature checks
// are local crypto, so no network calls happen in these tests.
const stripe = new Stripe("sk_test_fake_key_for_tests");
const secret = "whsec_test_secret";

function event(overrides: { id?: string; type?: string; session?: Record<string, unknown> } = {}) {
  return JSON.stringify({
    id: overrides.id ?? "evt_1",
    object: "event",
    type: overrides.type ?? "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_1",
        object: "checkout.session",
        payment_status: "paid",
        client_reference_id: "pay_1",
        metadata: { payment_id: "pay_1" },
        ...overrides.session,
      },
    },
  });
}

const sign = (payload: string, withSecret = secret) => stripe.webhooks.generateTestHeaderString({ payload, secret: withSecret });

/** In-memory fake of the Supabase-backed deps. */
function fakeDeps() {
  const processed = new Set<string>();
  const payments = new Map([["pay_1", "unpaid"]]);
  const deps: WebhookDeps = {
    hasProcessed: vi.fn(async (id: string) => processed.has(id)),
    markProcessed: vi.fn(async (id: string) => void processed.add(id)),
    markPaymentPaid: vi.fn(async (id: string) => {
      const status = payments.get(id);
      if (!status) return "not_found" as const;
      if (status === "paid") return "already_paid" as const;
      payments.set(id, "paid");
      return "updated" as const;
    }),
  };
  return { deps, payments };
}

describe("handleStripeWebhook", () => {
  it("marks the payment paid for a valid checkout.session.completed event", async () => {
    const { deps, payments } = fakeDeps();
    const rawBody = event();
    const result = await handleStripeWebhook({ rawBody, signature: sign(rawBody), secret, stripe, deps });

    expect(result).toEqual({ status: 200, body: { received: true, outcome: "updated" } });
    expect(deps.markPaymentPaid).toHaveBeenCalledWith("pay_1", "cs_test_1");
    expect(payments.get("pay_1")).toBe("paid");
  });

  it("rejects a bad signature without touching data", async () => {
    const { deps } = fakeDeps();
    const rawBody = event();
    const result = await handleStripeWebhook({ rawBody, signature: sign(rawBody, "whsec_wrong"), secret, stripe, deps });
    expect(result.status).toBe(400);
    expect(deps.markPaymentPaid).not.toHaveBeenCalled();
  });

  it("rejects a tampered body", async () => {
    const { deps } = fakeDeps();
    const signature = sign(event());
    const tampered = event({ session: { metadata: { payment_id: "someone_elses_payment" } } });
    const result = await handleStripeWebhook({ rawBody: tampered, signature, secret, stripe, deps });
    expect(result.status).toBe(400);
  });

  it("rejects a missing signature header", async () => {
    const { deps } = fakeDeps();
    const result = await handleStripeWebhook({ rawBody: event(), signature: null, secret, stripe, deps });
    expect(result.status).toBe(400);
  });

  it("is idempotent when Stripe redelivers the same event", async () => {
    const { deps } = fakeDeps();
    const rawBody = event();
    await handleStripeWebhook({ rawBody, signature: sign(rawBody), secret, stripe, deps });
    const second = await handleStripeWebhook({ rawBody, signature: sign(rawBody), secret, stripe, deps });

    expect(second.body.outcome).toBe("duplicate");
    expect(deps.markPaymentPaid).toHaveBeenCalledTimes(1);
  });

  it("ignores unrelated event types but still acknowledges them", async () => {
    const { deps } = fakeDeps();
    const rawBody = event({ type: "customer.created" });
    const result = await handleStripeWebhook({ rawBody, signature: sign(rawBody), secret, stripe, deps });
    expect(result).toEqual({ status: 200, body: { received: true, outcome: "ignored" } });
    expect(deps.markPaymentPaid).not.toHaveBeenCalled();
  });

  it("does not mark paid when the checkout isn't paid yet", async () => {
    const { deps } = fakeDeps();
    const rawBody = event({ session: { payment_status: "unpaid" } });
    const result = await handleStripeWebhook({ rawBody, signature: sign(rawBody), secret, stripe, deps });
    expect(result.body.outcome).toBe("not_paid_yet");
    expect(deps.markPaymentPaid).not.toHaveBeenCalled();
  });

  it("returns 500 and does not record the event if the database update fails (so Stripe retries)", async () => {
    const { deps } = fakeDeps();
    vi.mocked(deps.markPaymentPaid).mockRejectedValueOnce(new Error("db down"));
    const rawBody = event();
    const result = await handleStripeWebhook({ rawBody, signature: sign(rawBody), secret, stripe, deps });
    expect(result.status).toBe(500);
    expect(deps.markProcessed).not.toHaveBeenCalled();
  });
});
