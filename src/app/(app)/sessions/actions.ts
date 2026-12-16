"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { syncSessionToCalendar } from "@/lib/integrations/calendar";
import { localToUtc } from "@/lib/time";
import { fieldErrors, formToObject, parseAttendanceForm, sessionSchema } from "@/lib/validators";
import type { FormState } from "@/lib/types";

export async function createSession(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await requireStaff();
  const parsed = sessionSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const { data: session, error } = await supabase
    .from("sessions")
    .insert({
      ...parsed.data,
      starts_at: localToUtc(parsed.data.starts_at).toISOString(),
      ends_at: localToUtc(parsed.data.ends_at).toISOString(),
    })
    .select("id, title, location, starts_at, ends_at, calendar_event_id")
    .single();
  if (error) return { ok: false, message: error.message };

  // Calendar sync is best-effort: the session is saved even if Google is down
  // or not configured, and staff see what happened.
  const calendar = await syncSessionToCalendar(session);
  if (calendar.synced) {
    await supabase.from("sessions").update({ calendar_event_id: calendar.eventId }).eq("id", session.id);
  }

  revalidatePath("/sessions");
  return {
    ok: true,
    message: calendar.synced ? "Session created and added to Google Calendar." : `Session created. Calendar not updated: ${calendar.reason}.`,
  };
}

export async function saveAttendance(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase, user } = await requireStaff();
  const parsed = parseAttendanceForm(formData);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid attendance data." };

  const { session_id, records } = parsed.data;
  const rows = records.map((r) => ({ session_id, ...r, recorded_by: user.id, recorded_at: new Date().toISOString() }));
  // Upsert so re-saving the form corrects earlier marks instead of failing.
  const { error } = await supabase.from("attendance").upsert(rows, { onConflict: "session_id,player_id" });
  if (error) return { ok: false, message: error.message };

  revalidatePath(`/sessions/${session_id}`);
  revalidatePath("/");
  return { ok: true, message: `Attendance saved for ${rows.length} player${rows.length === 1 ? "" : "s"}.` };
}
