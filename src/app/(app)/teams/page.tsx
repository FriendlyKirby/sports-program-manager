import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { Card, EmptyState, PageHeader, linkClass, tableClass, tdClass, thClass } from "@/components/ui";
import { CreateTeamForm } from "./team-forms";

export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage() {
  const { supabase } = await requireStaff();
  const { data } = await supabase.from("teams").select("id, name, age_group, season, coach_name, team_members(count)").order("name");
  const teams = (data ?? []) as unknown as {
    id: string;
    name: string;
    age_group: string;
    season: string;
    coach_name: string | null;
    team_members: { count: number }[];
  }[];

  return (
    <>
      <PageHeader title="Teams" description="Teams and rosters for the current season." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {teams.length === 0 ? (
            <EmptyState>No teams yet.</EmptyState>
          ) : (
            <table className={tableClass}>
              <caption className="sr-only">Teams</caption>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>Team</th>
                  <th scope="col" className={thClass}>Season</th>
                  <th scope="col" className={thClass}>Coach</th>
                  <th scope="col" className={thClass}>Players</th>
                </tr>
              </thead>
              <tbody>
                {teams.map((t) => (
                  <tr key={t.id}>
                    <td className={tdClass}>
                      <Link href={`/teams/${t.id}`} className={linkClass}>
                        {t.name}
                      </Link>
                    </td>
                    <td className={tdClass}>{t.season}</td>
                    <td className={tdClass}>{t.coach_name ?? "-"}</td>
                    <td className={tdClass}>{t.team_members[0]?.count ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title="New team">
          <CreateTeamForm />
        </Card>
      </div>
    </>
  );
}
