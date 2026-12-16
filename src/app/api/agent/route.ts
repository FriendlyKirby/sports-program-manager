import { NextResponse } from "next/server";
import { z } from "zod";
import { getStaffForApi } from "@/lib/auth";
import { getOllamaConfig } from "@/lib/env";
import { runAgent } from "@/lib/agent/loop";
import { createOllamaClient, OllamaUnavailableError } from "@/lib/agent/ollama";
import { agentTools } from "@/lib/agent/tools";
import { createRateLimiter } from "@/lib/rate-limit";

// Each message can trigger several model calls, so cap how often one staff
// member can send messages. Checked after auth, so the key is a real user id.
const agentRateLimit = createRateLimiter({ limit: 10, windowMs: 60_000 });

// The browser sends the visible conversation (user + assistant text only).
// The server is stateless: tool results from earlier turns are not replayed,
// which keeps prompts small and keeps data out of the browser.
const bodySchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) }))
    .min(1)
    .max(30),
});

export async function POST(request: Request) {
  const auth = await getStaffForApi();
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { supabase, user } = auth;

  const limited = agentRateLimit(user.id);
  if (!limited.allowed) {
    return NextResponse.json(
      { error: `Too many messages. Try again in ${limited.retryAfterSeconds} seconds.` },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } },
    );
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request body" }, { status: 400 });

  try {
    const result = await runAgent(parsed.data.messages, {
      llm: createOllamaClient(getOllamaConfig()),
      tools: agentTools,
      ctx: { supabase, userId: user.id },
      async createPendingAction({ toolName, args, summary }) {
        const { data, error } = await supabase
          .from("agent_pending_actions")
          .insert({ tool_name: toolName, args, summary, requested_by: user.id })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        return { id: data.id as string };
      },
      async logToolCall({ tool, args, outcome, detail, durationMs }) {
        await supabase.from("agent_tool_calls").insert({
          tool_name: tool,
          args: args ?? {},
          outcome,
          detail: detail ?? null,
          duration_ms: durationMs,
          created_by: user.id,
        });
      },
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof OllamaUnavailableError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error("[agent] run failed:", err);
    return NextResponse.json({ error: "The assistant hit an unexpected error. Check the server logs." }, { status: 500 });
  }
}
