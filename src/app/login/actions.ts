"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, formToObject, loginSchema } from "@/lib/validators";
import type { FormState } from "@/lib/types";

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const supabase = await createClient();
  if (!supabase) return { ok: false, message: "Supabase is not configured. See /setup." };

  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  // Same message for "no such user" and "wrong password" so the form can't be
  // used to discover which emails have accounts.
  if (error) return { ok: false, message: "Email or password is incorrect." };

  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase?.auth.signOut();
  redirect("/login");
}
