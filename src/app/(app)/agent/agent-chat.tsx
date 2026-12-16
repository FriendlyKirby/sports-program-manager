"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { AgentEvent, AgentResult } from "@/lib/agent/types";
import { StatusBadge, buttonClass, secondaryButtonClass } from "@/components/ui";

interface Turn {
  role: "user" | "assistant";
  content: string;
  events?: AgentEvent[];
}

const SUGGESTIONS = [
  "Who still hasn't paid their registration?",
  "How has U10 Hawks attendance been this month?",
  "Draft a payment reminder for the unpaid U14 Comets families.",
  "Move the next Hawks practice one hour later.",
];

export function AgentChat({ model }: { model: string }) {
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  async function send(text: string) {
    const content = text.trim();
    if (!content || loading) return;
    const next: Turn[] = [...turns, { role: "user", content }];
    setTurns(next);
    setInput("");
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Only text turns are sent; the last 30 keep the request bounded.
        body: JSON.stringify({ messages: next.slice(-30).map(({ role, content }) => ({ role, content })) }),
      });
      const body = (await res.json()) as AgentResult & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setTurns([...next, { role: "assistant", content: body.reply, events: body.events }]);
      // New pending actions are listed by the server component; refresh it.
      if (body.events.some((e) => e.outcome === "queued_for_approval")) router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  return (
    <div className="flex flex-col gap-4">
      <div role="log" aria-live="polite" aria-label="Conversation" className="min-h-64 space-y-4 rounded-md bg-slate-50 p-4">
        {turns.length === 0 && (
          <div>
            <p className="text-sm text-slate-600">
              Ask about payments, rosters, attendance or the schedule. Running locally on <code>{model}</code> via Ollama.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className={secondaryButtonClass} onClick={() => void send(s)} disabled={loading}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((turn, i) => (
          <div key={i} className={turn.role === "user" ? "ml-auto max-w-[85%]" : "max-w-[85%]"}>
            <p className="mb-1 text-xs font-medium text-slate-500">{turn.role === "user" ? "You" : "Assistant"}</p>
            <div className={`whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${turn.role === "user" ? "bg-brand-600 text-white" : "border border-slate-200 bg-white"}`}>
              {turn.content}
            </div>
            {turn.events && turn.events.length > 0 && (
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer text-slate-600">Tool calls ({turn.events.length})</summary>
                <ul className="mt-2 space-y-2">
                  {turn.events.map((e, j) => (
                    <li key={j} className="rounded border border-slate-200 bg-white p-2">
                      <div className="flex items-center gap-2">
                        <code className="font-semibold">{e.tool}</code>
                        <StatusBadge status={e.outcome} />
                      </div>
                      <pre className="mt-1 overflow-x-auto text-slate-600">{JSON.stringify(e.args)}</pre>
                      {e.detail && <p className="mt-1 text-slate-700">{e.detail}</p>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        ))}
        {loading && <p className="text-sm text-slate-500">Thinking... (local models can take a little while)</p>}
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <form onSubmit={onSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="agent-input" className="text-sm font-medium">
            Message
          </label>
          <textarea
            id="agent-input"
            ref={inputRef}
            rows={2}
            maxLength={4000}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            placeholder="e.g. Which U12 players missed the most practices?"
          />
        </div>
        <button type="submit" className={buttonClass} disabled={loading || !input.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}
