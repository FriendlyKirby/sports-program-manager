import type { ReactNode } from "react";

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-slate-200 bg-white p-5 shadow-sm ${className}`} aria-label={title}>
      {title && <h2 className="mb-4 text-base font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

const BADGE_STYLES: Record<string, string> = {
  paid: "bg-green-100 text-green-800",
  present: "bg-green-100 text-green-800",
  executed: "bg-green-100 text-green-800",
  ok: "bg-green-100 text-green-800",
  unpaid: "bg-amber-100 text-amber-900",
  pending: "bg-amber-100 text-amber-900",
  queued_for_approval: "bg-amber-100 text-amber-900",
  excused: "bg-sky-100 text-sky-800",
  refunded: "bg-slate-200 text-slate-700",
  rejected: "bg-slate-200 text-slate-700",
  cancelled: "bg-slate-200 text-slate-700",
  absent: "bg-red-100 text-red-800",
  failed: "bg-red-100 text-red-800",
  error: "bg-red-100 text-red-800",
  blocked: "bg-red-100 text-red-800",
};

/** Status pill. The text itself carries the meaning, so colour is never the only cue. */
export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${BADGE_STYLES[status] ?? "bg-slate-100 text-slate-700"}`}>
      {status.replaceAll("_", " ")}
    </span>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">{children}</p>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "success" | "warning"; children: ReactNode }) {
  const styles = {
    info: "border-sky-200 bg-sky-50 text-sky-900",
    success: "border-green-200 bg-green-50 text-green-900",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
  };
  return (
    <div role="status" className={`mb-4 rounded-md border px-4 py-3 text-sm ${styles[tone]}`}>
      {children}
    </div>
  );
}

export const tableClass = "w-full text-left text-sm";
export const thClass = "border-b border-slate-200 px-3 py-2 font-medium text-slate-600";
export const tdClass = "border-b border-slate-100 px-3 py-2 align-top";
export const buttonClass =
  "inline-flex items-center justify-center rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60";
export const secondaryButtonClass =
  "inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60";
export const linkClass = "font-medium text-brand-700 underline-offset-2 hover:underline";
