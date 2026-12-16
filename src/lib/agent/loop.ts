import { z } from "zod";
import { checkUserRequest, sanitizeToolResult } from "./privacy";
import { buildSystemPrompt } from "./prompt";
import type {
  AgentEvent,
  AgentResult,
  AgentTool,
  ChatTurn,
  LlmClient,
  LlmMessage,
  LlmToolCall,
  LlmToolSchema,
  ToolContext,
  ToolOutcome,
} from "./types";

export const DEFAULT_MAX_ITERATIONS = 6;
const MAX_TOOL_CALLS_PER_STEP = 5;

export interface ToolCallLogEntry {
  tool: string;
  args: unknown;
  outcome: ToolOutcome;
  detail?: string;
  durationMs: number;
}

export interface AgentDeps {
  llm: LlmClient;
  tools: AgentTool[];
  ctx: ToolContext;
  /** Persist a write request for human approval; returns its id. */
  createPendingAction(input: { toolName: string; args: unknown; summary: string }): Promise<{ id: string }>;
  /** Audit log: called once for every tool call the model attempts. */
  logToolCall(entry: ToolCallLogEntry): Promise<void>;
  maxIterations?: number;
  now?: () => Date;
}

/** Converts our Zod schemas into the JSON Schema "function" format Ollama expects. */
export function toLlmToolSchemas(tools: AgentTool[]): LlmToolSchema[] {
  return tools.map((tool) => {
    const parameters = z.toJSONSchema(tool.schema, { io: "input" }) as Record<string, unknown>;
    delete parameters.$schema; // Ollama only needs the schema body
    return { type: "function", function: { name: tool.name, description: tool.description, parameters } };
  });
}

/**
 * The agent loop, written by hand so every step is visible:
 *
 *   1. Privacy pre-check on the user's message (refuse bulk/sensitive requests).
 *   2. Send system prompt + conversation + tool list to the model.
 *   3. If the model answers with plain text -> done.
 *   4. Otherwise, for each requested tool call:
 *        - unknown tool / invalid args -> send the error back so the model can fix it
 *        - read tool  -> execute, sanitize the result, send it back
 *        - write tool -> store a PENDING action (not executed!), send back "awaiting approval"
 *   5. Repeat from 2, at most `maxIterations` times.
 */
export async function runAgent(history: ChatTurn[], deps: AgentDeps): Promise<AgentResult> {
  const lastUser = [...history].reverse().find((m) => m.role === "user");
  const check = checkUserRequest(lastUser?.content ?? "");
  if (!check.allowed) return { reply: check.reason, events: [], stopReason: "refused" };

  const maxIterations = deps.maxIterations ?? DEFAULT_MAX_ITERATIONS;
  const toolsByName = new Map(deps.tools.map((t) => [t.name, t]));
  const toolSchemas = toLlmToolSchemas(deps.tools);
  const events: AgentEvent[] = [];

  const messages: LlmMessage[] = [
    { role: "system", content: buildSystemPrompt(deps.now?.() ?? new Date()) },
    ...history.map((m) => ({ role: m.role, content: m.content })),
  ];

  for (let step = 0; step < maxIterations; step++) {
    const reply = await deps.llm.chat(messages, toolSchemas);
    messages.push(reply);

    const calls = reply.tool_calls ?? [];
    if (calls.length === 0) {
      const text = queuedConfirmation(events) ?? (reply.content.trim() || "(The model returned an empty answer.)");
      return { reply: text, events, stopReason: "answered" };
    }

    for (const [index, call] of calls.entries()) {
      const result =
        index < MAX_TOOL_CALLS_PER_STEP
          ? await handleToolCall(call, toolsByName, deps, events)
          : { error: `Too many tool calls in one step; at most ${MAX_TOOL_CALLS_PER_STEP} are run.` };
      messages.push({ role: "tool", tool_name: call.function.name, content: JSON.stringify(result) });
    }
  }

  return {
    reply:
      queuedConfirmation(events) ??
      `I stopped after ${maxIterations} steps without finishing. Try asking a narrower question.`,
    events,
    stopReason: "max_iterations",
  };
}

/**
 * When the run queued write actions, the code (not the model) tells the user
 * what is pending. Small models sometimes claim a queued action was already
 * done, and the state of a safety-critical action is too important to leave
 * to generated text.
 */
export function queuedConfirmation(events: AgentEvent[]): string | null {
  const queued = events.filter((e) => e.outcome === "queued_for_approval");
  if (queued.length === 0) return null;
  const lines = queued.map((e) => `- ${e.detail ?? e.tool}`).join("\n");
  const noun = queued.length === 1 ? "this request" : `these ${queued.length} requests`;
  return `I've queued ${noun} for your approval:\n${lines}\nNothing has changed yet. Approve or reject it in the "Waiting for approval" list.`;
}

async function handleToolCall(
  call: LlmToolCall,
  toolsByName: Map<string, AgentTool>,
  deps: AgentDeps,
  events: AgentEvent[],
): Promise<unknown> {
  const started = Date.now();
  const name = call.function.name;
  const rawArgs = call.function.arguments;

  // Every branch below records exactly one log entry and one UI event.
  const record = async (outcome: ToolOutcome, detail?: string, pendingActionId?: string) => {
    events.push({ tool: name, args: rawArgs, outcome, detail, pendingActionId });
    try {
      await deps.logToolCall({ tool: name, args: rawArgs, outcome, detail, durationMs: Date.now() - started });
    } catch (err) {
      // A logging failure shouldn't break the conversation, but it should be visible.
      console.error("[agent] failed to write tool-call log:", err);
    }
  };

  const tool = toolsByName.get(name);
  if (!tool) {
    await record("blocked", "Unknown tool");
    return { error: `Unknown tool "${name}". Use only the tools provided.` };
  }

  // Never trust model output: validate arguments exactly like form input.
  const parsed = tool.schema.safeParse(rawArgs);
  if (!parsed.success) {
    const problems = z.prettifyError(parsed.error);
    await record("error", `Invalid arguments: ${problems}`);
    // Small local models often guess ids; point them back at the lookup tools
    // instead of letting them ask the user for an internal id.
    return {
      error:
        "Invalid arguments. Fix them and try again. If an id is missing or invalid, call a lookup tool (find_sessions, get_team_roster, list_unpaid_players) to get it. Never ask the user for an id.",
      problems,
    };
  }

  try {
    if (tool.kind === "write") {
      const summary = tool.describe ? await tool.describe(parsed.data, deps.ctx) : `${name}(${JSON.stringify(parsed.data)})`;
      const { id } = await deps.createPendingAction({ toolName: name, args: parsed.data, summary });
      await record("queued_for_approval", summary, id);
      return {
        status: "pending_approval",
        action_id: id,
        message: "Saved for staff approval. It has NOT been done yet. Tell the user it is waiting in the approvals list.",
      };
    }

    const result = sanitizeToolResult(await tool.execute(parsed.data, deps.ctx));
    await record("ok");
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    await record("error", message);
    return { error: `Tool failed: ${message}` };
  }
}
