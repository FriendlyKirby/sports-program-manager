import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { Card, EmptyState, PageHeader, buttonClass, linkClass, tableClass, tdClass, thClass } from "@/components/ui";

export const metadata: Metadata = { title: "Players" };

export default async function PlayersPage() {
  const { supabase } = await requireStaff();
  // Note: the list deliberately does not select date_of_birth / medical_notes.
  const { data } = await supabase
    .from("players")
    .select("id, first_name, last_name, age_group, guardians(full_name), team_members(teams(name))")
    .order("last_name");
  const players = (data ?? []) as unknown as {
    id: string;
    first_name: string;
    last_name: string;
    age_group: string;
    guardians: { full_name: string } | null;
    team_members: { teams: { name: string } | null }[];
  }[];

  return (
    <>
      <PageHeader
        title="Players"
        description={`${players.length} registered`}
        action={
          <Link href="/players/new" className={buttonClass}>
            Add player
          </Link>
        }
      />
      <Card>
        {players.length === 0 ? (
          <EmptyState>No players yet.</EmptyState>
        ) : (
          <table className={tableClass}>
            <caption className="sr-only">Registered players</caption>
            <thead>
              <tr>
                <th scope="col" className={thClass}>Name</th>
                <th scope="col" className={thClass}>Age group</th>
                <th scope="col" className={thClass}>Teams</th>
                <th scope="col" className={thClass}>Guardian</th>
              </tr>
            </thead>
            <tbody>
              {players.map((p) => (
                <tr key={p.id}>
                  <td className={tdClass}>
                    <Link href={`/players/${p.id}`} className={linkClass}>
                      {p.first_name} {p.last_name}
                    </Link>
                  </td>
                  <td className={tdClass}>{p.age_group}</td>
                  <td className={tdClass}>{p.team_members.map((m) => m.teams?.name).filter(Boolean).join(", ") || "-"}</td>
                  <td className={tdClass}>{p.guardians?.full_name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
