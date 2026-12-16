import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { formatDateTime, formatMoney } from "@/lib/time";
import { Card, EmptyState, PageHeader, linkClass } from "@/components/ui";

export default async function DashboardPage() {
  const { supabase } = await requireStaff();
  const now = new Date();
  const weekAhead = new Date(now.getTime() + 7 * 86_400_000);
  const monthAgo = new Date(now.getTime() - 30 * 86_400_000);

  // Independent queries, so run them in parallel.
  const [unpaid, upcoming, attendance, pending] = await Promise.all([
    supabase.from("payments").select("amount_cents").eq("status", "unpaid"),
    supabase
      .from("sessions")
      .select("id, title, kind, starts_at, location, teams(name)")
      .eq("status", "scheduled")
      .gte("starts_at", now.toISOString())
      .lte("starts_at", weekAhead.toISOString())
      .order("starts_at")
      .limit(6),
    supabase
      .from("attendance")
      .select("status, sessions!inner(starts_at)")
      .gte("sessions.starts_at", monthAgo.toISOString())
      .lte("sessions.starts_at", now.toISOString()),
    supabase.from("agent_pending_actions").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);

  const unpaidRows = (unpaid.data ?? []) as { amount_cents: number }[];
  const outstanding = unpaidRows.reduce((sum, p) => sum + p.amount_cents, 0);
  const attendanceRows = (attendance.data ?? []) as { status: string }[];
  const present = attendanceRows.filter((a) => a.status === "present").length;
  const rate = attendanceRows.length ? Math.round((present / attendanceRows.length) * 100) : null;
  const sessions = (upcoming.data ?? []) as unknown as {
    id: string;
    title: string;
    kind: string;
    starts_at: string;
    location: string;
    teams: { name: string } | null;
  }[];

  const stats = [
    { label: "Unpaid registrations", value: String(unpaidRows.length), sub: `${formatMoney(outstanding)} outstanding`, href: "/payments" },
    { label: "Attendance (30 days)", value: rate === null ? "n/a" : `${rate}%`, sub: `${attendanceRows.length} check-ins recorded`, href: "/sessions" },
    { label: "Sessions this week", value: String(sessions.length), sub: "practices and games", href: "/sessions" },
    { label: "Awaiting approval", value: String(pending.count ?? 0), sub: "AI assistant actions", href: "/agent" },
  ];

  return (
    <>
      <PageHeader title="Dashboard" description="Today's snapshot of the program." />
      <dl className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <dt className="text-sm text-slate-600">{s.label}</dt>
            <dd className="mt-1 text-3xl font-semibold">{s.value}</dd>
            <dd className="mt-1 text-xs text-slate-500">
              <Link href={s.href} className={linkClass}>
                {s.sub}
              </Link>
            </dd>
          </div>
        ))}
      </dl>

      <Card title="Upcoming sessions (next 7 days)">
        {sessions.length === 0 ? (
          <EmptyState>No sessions scheduled this week.</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <Link href={`/sessions/${s.id}`} className={linkClass}>
                    {s.title}
                  </Link>
                  <p className="text-sm text-slate-600">
                    {s.teams?.name} · {s.kind} · {s.location}
                  </p>
                </div>
                <time dateTime={s.starts_at} className="text-sm text-slate-700">
                  {formatDateTime(s.starts_at)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
