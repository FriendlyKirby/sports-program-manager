import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { uuid } from "@/lib/validators";
import { formatDateTime, formatTime } from "@/lib/time";
import type { AttendanceStatus } from "@/lib/types";
import { Card, EmptyState, PageHeader, StatusBadge, linkClass } from "@/components/ui";
import { AttendanceForm } from "../session-forms";

export const metadata: Metadata = { title: "Session" };

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const { supabase } = await requireStaff();

  const { data } = await supabase
    .from("sessions")
    .select("id, title, kind, starts_at, ends_at, location, status, team_id, calendar_event_id, teams(name)")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const session = data as unknown as {
    id: string;
    title: string;
    kind: string;
    starts_at: string;
    ends_at: string;
    location: string;
    status: string;
    team_id: string;
    calendar_event_id: string | null;
    teams: { name: string } | null;
  };

  const [rosterRes, attendanceRes] = await Promise.all([
    supabase.from("team_members").select("players(id, first_name, last_name)").eq("team_id", session.team_id),
    supabase.from("attendance").select("player_id, status").eq("session_id", id),
  ]);
  const marks = new Map(((attendanceRes.data ?? []) as { player_id: string; status: AttendanceStatus }[]).map((a) => [a.player_id, a.status]));
  const players = ((rosterRes.data ?? []) as unknown as { players: { id: string; first_name: string; last_name: string } }[])
    .map(({ players: p }) => ({ id: p.id, name: `${p.first_name} ${p.last_name}`, status: marks.get(p.id) ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <PageHeader
        title={session.title}
        description={`${formatDateTime(session.starts_at)}–${formatTime(session.ends_at)} · ${session.location}`}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Attendance" className="lg:col-span-2">
          {players.length === 0 ? (
            <EmptyState>
              This team has no players. Add some on the{" "}
              <Link href={`/teams/${session.team_id}`} className={linkClass}>
                team page
              </Link>
              .
            </EmptyState>
          ) : (
            <AttendanceForm sessionId={id} players={players} />
          )}
        </Card>
        <Card title="Details">
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-slate-500">Team</dt>
              <dd>
                <Link href={`/teams/${session.team_id}`} className={linkClass}>
                  {session.teams?.name}
                </Link>
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Type</dt>
              <dd className="capitalize">{session.kind}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Status</dt>
              <dd>
                <StatusBadge status={session.status} />
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Google Calendar</dt>
              <dd>{session.calendar_event_id ? "Synced" : "Not synced (optional integration)"}</dd>
            </div>
          </dl>
        </Card>
      </div>
    </>
  );
}
