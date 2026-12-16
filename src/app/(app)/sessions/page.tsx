import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { formatDateTime, formatTime } from "@/lib/time";
import { Card, EmptyState, PageHeader, StatusBadge, linkClass, tableClass, tdClass, thClass } from "@/components/ui";
import { CreateSessionForm } from "./session-forms";

export const metadata: Metadata = { title: "Sessions" };

type SessionRow = {
  id: string;
  title: string;
  kind: string;
  starts_at: string;
  ends_at: string;
  location: string;
  status: string;
  calendar_event_id: string | null;
  teams: { name: string } | null;
};

function SessionTable({ sessions, caption }: { sessions: SessionRow[]; caption: string }) {
  if (sessions.length === 0) return <EmptyState>Nothing here.</EmptyState>;
  return (
    <table className={tableClass}>
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col" className={thClass}>When</th>
          <th scope="col" className={thClass}>Session</th>
          <th scope="col" className={thClass}>Location</th>
          <th scope="col" className={thClass}>Status</th>
        </tr>
      </thead>
      <tbody>
        {sessions.map((s) => (
          <tr key={s.id}>
            <td className={tdClass}>
              {formatDateTime(s.starts_at)}–{formatTime(s.ends_at)}
            </td>
            <td className={tdClass}>
              <Link href={`/sessions/${s.id}`} className={linkClass}>
                {s.title}
              </Link>
              <div className="text-xs text-slate-500">
                {s.teams?.name} · {s.kind}
                {s.calendar_event_id ? " · on calendar" : ""}
              </div>
            </td>
            <td className={tdClass}>{s.location}</td>
            <td className={tdClass}>
              <StatusBadge status={s.status} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function SessionsPage() {
  const { supabase } = await requireStaff();
  const now = new Date().toISOString();
  const columns = "id, title, kind, starts_at, ends_at, location, status, calendar_event_id, teams(name)";
  const [upcoming, past, teams] = await Promise.all([
    supabase.from("sessions").select(columns).gte("starts_at", now).order("starts_at").limit(25),
    supabase.from("sessions").select(columns).lt("starts_at", now).order("starts_at", { ascending: false }).limit(10),
    supabase.from("teams").select("id, name").order("name"),
  ]);

  return (
    <>
      <PageHeader title="Sessions" description="Practices and games. Open a session to take attendance." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Upcoming">
            <SessionTable sessions={(upcoming.data ?? []) as unknown as SessionRow[]} caption="Upcoming sessions" />
          </Card>
          <Card title="Recent">
            <SessionTable sessions={(past.data ?? []) as unknown as SessionRow[]} caption="Recent sessions" />
          </Card>
        </div>
        <Card title="New session">
          <CreateSessionForm teams={(teams.data ?? []) as { id: string; name: string }[]} />
        </Card>
      </div>
    </>
  );
}
