import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { uuid } from "@/lib/validators";
import type { Guardian, Player } from "@/lib/types";
import { Card, PageHeader, secondaryButtonClass } from "@/components/ui";
import { PlayerForm } from "../player-form";
import { deletePlayer, updatePlayer } from "../actions";

export const metadata: Metadata = { title: "Edit player" };

export default async function EditPlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const { supabase } = await requireStaff();

  const { data } = await supabase.from("players").select("*, guardians(*)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const { guardians, ...player } = data as Player & { guardians: Guardian };

  return (
    <>
      <PageHeader title={`${player.first_name} ${player.last_name}`} description="Edit player and guardian details." />
      <Card className="mb-6">
        <PlayerForm action={updatePlayer.bind(null, id)} player={player} guardian={guardians} submitLabel="Save changes" />
      </Card>
      <Card title="Delete player">
        <form action={deletePlayer.bind(null, id)} className="space-y-3">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="confirm" required className="mt-1" />
            <span>I understand this permanently deletes the player with their attendance and payment history.</span>
          </label>
          <button type="submit" className={`${secondaryButtonClass} border-red-300 text-red-700`}>
            Delete player
          </button>
        </form>
      </Card>
    </>
  );
}
