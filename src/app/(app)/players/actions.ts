"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireStaff } from "@/lib/auth";
import { fieldErrors, formToObject, playerSchema, uuid, type PlayerInput } from "@/lib/validators";
import type { FormState } from "@/lib/types";

/** Siblings share a guardian: reuse the guardian row when the email matches. */
async function upsertGuardian(supabase: SupabaseClient, input: PlayerInput): Promise<string> {
  const guardian = { full_name: input.guardian_full_name, email: input.guardian_email, phone: input.guardian_phone };
  const { data: existing } = await supabase.from("guardians").select("id").eq("email", input.guardian_email).maybeSingle();
  if (existing) {
    const { error } = await supabase.from("guardians").update(guardian).eq("id", existing.id);
    if (error) throw new Error(error.message);
    return existing.id as string;
  }
  const { data, error } = await supabase.from("guardians").insert(guardian).select("id").single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

function playerRow(input: PlayerInput, guardianId: string) {
  return {
    guardian_id: guardianId,
    first_name: input.first_name,
    last_name: input.last_name,
    age_group: input.age_group,
    date_of_birth: input.date_of_birth,
    medical_notes: input.medical_notes,
  };
}

export async function createPlayer(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireStaff();
  const parsed = playerSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  try {
    const guardianId = await upsertGuardian(supabase, parsed.data);
    const { error } = await supabase.from("players").insert(playerRow(parsed.data, guardianId));
    if (error) throw new Error(error.message);
  } catch (err) {
    return { ok: false, message: `Could not save player: ${(err as Error).message}` };
  }
  revalidatePath("/players");
  redirect("/players");
}

export async function updatePlayer(playerId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireStaff();
  if (!uuid.safeParse(playerId).success) return { ok: false, message: "Invalid player id." };
  const parsed = playerSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  try {
    const guardianId = await upsertGuardian(supabase, parsed.data);
    const { error } = await supabase.from("players").update(playerRow(parsed.data, guardianId)).eq("id", playerId);
    if (error) throw new Error(error.message);
  } catch (err) {
    return { ok: false, message: `Could not save player: ${(err as Error).message}` };
  }
  revalidatePath("/players");
  return { ok: true, message: "Player saved." };
}

export async function deletePlayer(playerId: string) {
  const { supabase } = await requireStaff();
  if (!uuid.safeParse(playerId).success) return;
  const { error } = await supabase.from("players").delete().eq("id", playerId);
  if (error) throw new Error(`Could not delete player: ${error.message}`);
  revalidatePath("/players");
  redirect("/players");
}
