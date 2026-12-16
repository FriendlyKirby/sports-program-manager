import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { formatDateTime, formatMoney } from "@/lib/time";
import { Card, EmptyState, Notice, PageHeader, StatusBadge, secondaryButtonClass, tableClass, tdClass, thClass } from "@/components/ui";
import { PaymentForm } from "./payment-form";
import { startCheckout } from "./actions";

export const metadata: Metadata = { title: "Payments" };

const CHECKOUT_MESSAGES: Record<string, { tone: "success" | "info" | "warning"; text: string }> = {
  success: { tone: "success", text: "Stripe checkout completed. The fee is marked paid when Stripe's webhook arrives (usually a few seconds)." },
  cancelled: { tone: "info", text: "Checkout was cancelled. Nothing was charged." },
  mock: { tone: "success", text: "Mock checkout: Stripe isn't configured, so the fee was marked paid locally." },
  not_found: { tone: "warning", text: "That fee is already paid or no longer exists." },
};

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const { checkout } = await searchParams;
  const { supabase } = await requireStaff();
  const [paymentsRes, playersRes] = await Promise.all([
    supabase
      .from("payments")
      .select("id, description, amount_cents, currency, status, paid_at, created_at, players(first_name, last_name)")
      .order("status", { ascending: false }) // "unpaid" sorts first
      .order("created_at", { ascending: false }),
    supabase.from("players").select("id, first_name, last_name").order("last_name"),
  ]);
  const payments = (paymentsRes.data ?? []) as unknown as {
    id: string;
    description: string;
    amount_cents: number;
    currency: string;
    status: string;
    paid_at: string | null;
    players: { first_name: string; last_name: string } | null;
  }[];
  const players = ((playersRes.data ?? []) as { id: string; first_name: string; last_name: string }[]).map((p) => ({
    id: p.id,
    name: `${p.first_name} ${p.last_name}`,
  }));
  const outstanding = payments.filter((p) => p.status === "unpaid").reduce((s, p) => s + p.amount_cents, 0);
  const stripeMode = process.env.STRIPE_SECRET_KEY ? "Stripe test mode" : "Mock checkout (no Stripe keys)";
  const message = checkout ? CHECKOUT_MESSAGES[checkout] : undefined;

  return (
    <>
      <PageHeader title="Payments" description={`${formatMoney(outstanding)} outstanding · ${stripeMode}`} />
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {payments.length === 0 ? (
            <EmptyState>No fees recorded.</EmptyState>
          ) : (
            <table className={tableClass}>
              <caption className="sr-only">Registration fees</caption>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>Player</th>
                  <th scope="col" className={thClass}>For</th>
                  <th scope="col" className={thClass}>Amount</th>
                  <th scope="col" className={thClass}>Status</th>
                  <th scope="col" className={thClass}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className={tdClass}>
                      {p.players?.first_name} {p.players?.last_name}
                    </td>
                    <td className={tdClass}>{p.description}</td>
                    <td className={tdClass}>{formatMoney(p.amount_cents, p.currency)}</td>
                    <td className={tdClass}>
                      <StatusBadge status={p.status} />
                      {p.paid_at && <div className="text-xs text-slate-500">{formatDateTime(p.paid_at)}</div>}
                    </td>
                    <td className={`${tdClass} text-right`}>
                      {p.status === "unpaid" && (
                        <form action={startCheckout.bind(null, p.id)}>
                          <button type="submit" className={secondaryButtonClass}>
                            Collect payment
                            <span className="sr-only">
                              {" "}
                              for {p.players?.first_name} {p.players?.last_name}
                            </span>
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="Add a fee">
          <PaymentForm players={players} />
        </Card>
      </div>
    </>
  );
}
