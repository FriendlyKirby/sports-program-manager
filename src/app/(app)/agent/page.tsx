import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { getOllamaConfig } from "@/lib/env";
import { formatDateTime } from "@/lib/time";
import type { PendingAction, ToolCallLog } from "@/lib/types";
import { Card, EmptyState, PageHeader, StatusBadge, tableClass, tdClass, thClass } from "@/components/ui";
import { AgentChat } from "./agent-chat";
import { ApprovalButtons } from "./approval-buttons";

export const metadata: Metadata = { title: "AI Assistant" };

function failureReason(result: unknown): string {
  const error = (result as { error?: unknown } | null)?.error;
  return typeof error === "string" ? error : "Failed";
}

export default async function AgentPage() {
  const { supabase } = await requireStaff();
  const [pendingRes, recentRes, logRes] = await Promise.all([
    supabase.from("agent_pending_actions").select("*").eq("status", "pending").order("created_at"),
    supabase.from("agent_pending_actions").select("*").neq("status", "pending").order("created_at", { ascending: false }).limit(5),
    supabase.from("agent_tool_calls").select("*").order("created_at", { ascending: false }).limit(15),
  ]);
  const pending = (pendingRes.data ?? []) as PendingAction[];
  const recent = (recentRes.data ?? []) as PendingAction[];
  const log = (logRes.data ?? []) as ToolCallLog[];

  return (
    <>
      <PageHeader
        title="AI Assistant"
        description="Answers questions with read-only tools. Anything that changes data or contacts families waits for your approval."
      />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <AgentChat model={getOllamaConfig().model} />
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <Card title={`Waiting for approval (${pending.length})`}>
            {pending.length === 0 ? (
              <EmptyState>Nothing to approve.</EmptyState>
            ) : (
              <ul className="space-y-4">
                {pending.map((a) => (
                  <li key={a.id} className="rounded-md border border-amber-200 bg-amber-50 p-3">
                    <p className="text-sm font-medium">{a.summary}</p>
                    <p className="mt-1 text-xs text-slate-600">
                      <code>{a.tool_name}</code> · requested {formatDateTime(a.created_at)}
                    </p>
                    {a.tool_name === "send_email" && typeof a.args.body === "string" && (
                      // Open by default: the approver should read the exact text before sending.
                      <details open className="mt-2 text-xs">
                        <summary className="cursor-pointer">Preview email</summary>
                        <p className="mt-1 font-medium">{String(a.args.subject)}</p>
                        <pre className="mt-1 whitespace-pre-wrap font-sans">{a.args.body}</pre>
                      </details>
                    )}
                    <ApprovalButtons actionId={a.id} summary={a.summary} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Recent decisions">
            {recent.length === 0 ? (
              <EmptyState>No decisions yet.</EmptyState>
            ) : (
              <ul className="space-y-2 text-sm">
                {recent.map((a) => (
                  <li key={a.id} className="flex items-start justify-between gap-2">
                    <span>
                      {a.summary}
                      {a.status === "failed" && <span className="block text-xs text-red-700">{failureReason(a.result)}</span>}
                    </span>
                    <StatusBadge status={a.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Card title="Tool-call audit log" className="mt-6">
        {log.length === 0 ? (
          <EmptyState>No tool calls yet.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <caption className="sr-only">Most recent agent tool calls</caption>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>Time</th>
                  <th scope="col" className={thClass}>Tool</th>
                  <th scope="col" className={thClass}>Outcome</th>
                  <th scope="col" className={thClass}>Arguments</th>
                  <th scope="col" className={thClass}>Detail</th>
                </tr>
              </thead>
              <tbody>
                {log.map((l) => (
                  <tr key={l.id}>
                    <td className={`${tdClass} whitespace-nowrap`}>{formatDateTime(l.created_at)}</td>
                    <td className={tdClass}>
                      <code>{l.tool_name}</code>
                    </td>
                    <td className={tdClass}>
                      <StatusBadge status={l.outcome} />
                    </td>
                    <td className={`${tdClass} max-w-xs truncate font-mono text-xs`} title={JSON.stringify(l.args)}>
                      {JSON.stringify(l.args)}
                    </td>
                    <td className={`${tdClass} text-xs`}>
                      {l.detail ?? ""}
                      {l.duration_ms !== null && <span className="text-slate-500"> ({l.duration_ms} ms)</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
