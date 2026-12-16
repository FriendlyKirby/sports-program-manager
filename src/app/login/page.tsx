import type { Metadata } from "next";
import Link from "next/link";
import { getSupabaseEnv } from "@/lib/env";
import { Notice, linkClass } from "@/components/ui";
import { LoginForm } from "./login-form";
import { signOut } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const configured = getSupabaseEnv() !== null;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <p className="text-sm font-semibold uppercase tracking-wide text-brand-700">Courtside</p>
      <h1 className="mb-6 text-2xl font-semibold">Staff sign in</h1>

      {!configured && (
        <Notice tone="warning">
          Supabase isn&apos;t configured yet. Follow the{" "}
          <Link className={linkClass} href="/setup">
            setup steps
          </Link>
          .
        </Notice>
      )}
      {error === "not_staff" && (
        <Notice tone="warning">
          <p>This account isn&apos;t on the staff list. Ask an admin to add you.</p>
          <form action={signOut} className="mt-2">
            <button type="submit" className={linkClass}>
              Sign out
            </button>
          </form>
        </Notice>
      )}

      <LoginForm />
      <p className="mt-6 text-xs text-slate-500">Staff accounts are created by an administrator; there is no public sign-up.</p>
    </main>
  );
}
