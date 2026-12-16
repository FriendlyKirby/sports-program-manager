import type { ReactNode } from "react";
import { requireStaff } from "@/lib/auth";
import { NavLinks } from "@/components/nav-links";
import { signOut } from "@/app/login/actions";

// Every page under (app) shows per-user, per-request data, so never prerender
// at build time (otherwise a build without env vars would bake in a redirect).
export const dynamic = "force-dynamic";

// Shell for every signed-in page. requireStaff() redirects to /setup or
// /login when needed, so nothing below renders for non-staff.
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { displayName } = await requireStaff();

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-white focus:p-2">
        Skip to content
      </a>
      <header className="border-b border-slate-200 bg-white">
        <nav aria-label="Main" className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <span className="font-semibold text-brand-700">Courtside</span>
          <NavLinks />
          <form action={signOut} className="flex items-center gap-3 text-sm text-slate-600">
            <span>{displayName}</span>
            <button type="submit" className="rounded-md px-2 py-1 hover:bg-slate-100">
              Sign out
            </button>
          </form>
        </nav>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-8">
        {children}
      </main>
    </>
  );
}
