import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { uuid } from "@/lib/validators";
import { formatDateTime } from "@/lib/time";
import type { Team } from "@/lib/types";
import { Card, EmptyState, PageHeader, linkClass, secondaryButtonClass, tableClass, tdClass, thClass } from "@/components/ui";
import { AddToRosterForm } from "../team-forms";
import { removeFromRoster } from "../actions";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const { supabase } = await requireStaff();

  const [teamRes, rosterRes, playersRes, sessionsRes] = await Promise.all([
    supabase.from("teams").select("*").eq("id", id).maybeSingle(),
    supabase.from("team_members").select("jersey_number, players(id, first_name, last_name)").eq("team_id", id),
    supabase.from("players").select("id, first_name, last_name").order("last_name"),
    supabase
      .from("sessions")
      .select("id, title, starts_at")
      .eq("team_id", id)
      .gte("starts_at", new Date().toISOString())
      .order("starts_at")
      .limit(5),
  ]);
  const team = teamRes.data as Team | null;
  if (!team) notFound();

  const roster = ((rosterRes.data ?? []) as unknown as {
    jersey_number: number | null;
    players: { id: string; first_name: string; last_name: string };
  }[]).sort((a, b) => (a.jersey_number ?? 999) - (b.jersey_number ?? 999));
  const onTeam = new Set(roster.map((r) => r.players.id));
  const available = ((playersRes.data ?? []) as { id: string; first_name: string; last_name: string }[])
    .filter((p) => !onTeam.has(p.id))
    .map((p) => ({ id: p.id, name: `${p.first_name} ${p.last_name}` }));
  const sessions = (sessionsRes.data ?? []) as { id: string; title: string; starts_at: string }[];

  return (
    <>
      <PageHeader title={team.name} description={`${team.age_group} · ${team.season} · ${team.coach_name ?? "No coach assigned"}`} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title={`Roster (${roster.length})`} className="lg:col-span-2">
          {roster.length === 0 ? (
            <EmptyState>No players on this team yet.</EmptyState>
          ) : (
            <table className={tableClass}>
              <caption className="sr-only">Roster for {team.name}</caption>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>#</th>
                  <th scope="col" className={thClass}>Player</th>
                  <th scope="col" className={thClass}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {roster.map((r) => (
                  <tr key={r.players.id}>
                    <td className={tdClass}>{r.jersey_number ?? "-"}</td>
                    <td className={tdClass}>
                      <Link href={`/players/${r.players.id}`} className={linkClass}>
                        {r.players.first_name} {r.players.last_name}
                      </Link>
                    </td>
                    <td className={`${tdClass} text-right`}>
                      <form action={removeFromRoster.bind(null, id, r.players.id)}>
                        <button type="submit" className={secondaryButtonClass}>
                          Remove<span className="sr-only"> {r.players.first_name} {r.players.last_name}</span>
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <div className="space-y-6">
          <Card title="Add player">
            {available.length === 0 ? <EmptyState>Every player is already on this team.</EmptyState> : <AddToRosterForm teamId={id} players={available} />}
          </Card>
          <Card title="Upcoming sessions">
            {sessions.length === 0 ? (
              <EmptyState>None scheduled.</EmptyState>
            ) : (
              <ul className="space-y-2 text-sm">
                {sessions.map((s) => (
                  <li key={s.id}>
                    <Link href={`/sessions/${s.id}`} className={linkClass}>
                      {s.title}
                    </Link>{" "}
                    <span className="text-slate-600">{formatDateTime(s.starts_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
