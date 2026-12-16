import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";

// ---- LLM wire types (shape of Ollama's /api/chat messages) ----

export interface LlmToolCall {
  function: { name: string; arguments: Record<string, unknown> };
}

export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_calls?: LlmToolCall[];
  /** For role "tool": which tool produced this result. */
  tool_name?: string;
}

export interface LlmToolSchema {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

/** Anything that can answer a chat turn. Ollama in production, a fake in tests. */
export interface LlmClient {
  chat(messages: LlmMessage[], tools: LlmToolSchema[]): Promise<LlmMessage>;
}

// ---- Tools ----

export interface ToolContext {
  supabase: SupabaseClient;
  userId: string;
}

/**
 * Read tools run immediately. Write tools never run inside the agent loop:
 * the loop only stores a pending action, and execute() is called later, after
 * a staff member clicks Approve.
 */
export interface AgentTool {
  name: string;
  description: string;
  kind: "read" | "write";
  schema: z.ZodType;
  execute(args: unknown, ctx: ToolContext): Promise<unknown>;
  /** Write tools only: one-line human summary shown on the approval card. */
  describe?(args: unknown, ctx: ToolContext): Promise<string>;
}

// ---- Loop output, rendered by the chat UI ----

export type ToolOutcome = "ok" | "error" | "queued_for_approval" | "blocked";

export interface AgentEvent {
  tool: string;
  args: unknown;
  outcome: ToolOutcome;
  detail?: string;
  pendingActionId?: string;
}

export interface AgentResult {
  reply: string;
  events: AgentEvent[];
  stopReason: "answered" | "max_iterations" | "refused";
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}
