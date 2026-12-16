import type { Metadata } from "next";
import Link from "next/link";
import { linkClass } from "@/components/ui";

export const metadata: Metadata = { title: "Setup" };

// Shown when NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are missing.
export default function SetupPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-semibold">Finish setting up Courtside</h1>
      <p className="mt-2 text-slate-700">The app needs a (free) Supabase project for its database and staff sign-in.</p>
      <ol className="mt-6 list-decimal space-y-3 pl-6 text-sm text-slate-800">
        <li>Create a project at supabase.com (free tier).</li>
        <li>
          In the SQL editor, run <code>supabase/migrations/*.sql</code> in order, then <code>supabase/seed.sql</code> for demo
          data.
        </li>
        <li>
          Copy <code>.env.example</code> to <code>.env.local</code> and fill in <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>.
        </li>
        <li>Create a staff user (Authentication, Users, Add user) and add it to the staff table (see README).</li>
        <li>Restart <code>npm run dev</code>.</li>
      </ol>
      <p className="mt-6 text-sm">
        Stripe, Resend, Google Calendar and Ollama are optional; the app falls back to safe mocks without them.{" "}
        <Link href="/login" className={linkClass}>
          Go to sign in
        </Link>
      </p>
    </main>
  );
}
