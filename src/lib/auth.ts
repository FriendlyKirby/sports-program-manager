import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * Data-access-layer guard used by every protected page and server action.
 * Proxy already redirects signed-out users, but we check again here because a
 * proxy matcher mistake shouldn't be enough to leak data. cache() dedupes the
 * call within a single request.
 */
export const requireStaff = cache(async () => {
  const supabase = await createClient();
  if (!supabase) redirect("/setup");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // RLS only lets staff read the staff table, so "no row" means "not staff".
  const { data: staff } = await supabase.from("staff").select("display_name").eq("user_id", user.id).maybeSingle();
  if (!staff) redirect("/login?error=not_staff");

  return { supabase, user, displayName: staff.display_name as string };
});

/** Same check for route handlers, which should answer with a status code instead of redirecting. */
export async function getStaffForApi() {
  const supabase = await createClient();
  if (!supabase) return { error: "Supabase is not configured", status: 503 as const };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in", status: 401 as const };
  const { data: staff } = await supabase.from("staff").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!staff) return { error: "Staff access required", status: 403 as const };
  return { supabase, user };
}
