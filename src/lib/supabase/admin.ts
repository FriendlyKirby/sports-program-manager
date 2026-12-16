import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/env";

/**
 * Privileged client that BYPASSES row-level security. Only used where there is
 * no signed-in user, i.e. the Stripe webhook. Never import this into a client
 * component; SUPABASE_SECRET_KEY must stay on the server.
 */
export function createAdminClient() {
  const env = getSupabaseEnv();
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!env || !secretKey) return null;
  return createClient(env.url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
