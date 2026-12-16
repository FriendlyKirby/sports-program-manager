import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

// Next.js 16 renamed "middleware" to "proxy"; same idea: code that runs before
// a route renders. Here it guards every page except login/setup.
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Skip static assets and the Stripe webhook (Stripe has no session cookie;
  // the webhook authenticates with its signature instead).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/webhooks).*)"],
};
