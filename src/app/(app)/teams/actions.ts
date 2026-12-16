"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { fieldErrors, formToObject, rosterAddSchema, teamSchema, uuid } from "@/lib/validators";
import type { FormState } from "@/lib/types";

export async function createTeam(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireStaff();
  const parsed = teamSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const { error } = await supabase.from("teams").insert(parsed.data);
  if (error) {
    // 23505 = unique_violation (team names are unique)
    const message = error.code === "23505" ? "A team with that name already exists." : error.message;
    return { ok: false, message };
  }
  revalidatePath("/teams");
  return { ok: true, message: `Team "${parsed.data.name}" created.` };
}

export async function addToRoster(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireStaff();
  const parsed = rosterAddSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const { error } = await supabase.from("team_members").insert(parsed.data);
  if (error) return { ok: false, message: error.code === "23505" ? "That player is already on this team." : error.message };
  revalidatePath(`/teams/${parsed.data.team_id}`);
  return { ok: true, message: "Player added to roster." };
}

export async function removeFromRoster(teamId: string, playerId: string) {
  const { supabase } = await requireStaff();
  if (!uuid.safeParse(teamId).success || !uuid.safeParse(playerId).success) return;
  const { error } = await supabase.from("team_members").delete().eq("team_id", teamId).eq("player_id", playerId);
  if (error) throw new Error(error.message);
  revalidatePath(`/teams/${teamId}`);
}
