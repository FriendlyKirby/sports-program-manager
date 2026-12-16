import "server-only";
import { getTool } from "./tools";
import type { ToolContext } from "./types";

export type Decision = "approve" | "reject";

/**
 * Human-in-the-loop step. Called when staff click Approve or Reject on a
 * pending action created by the agent.
 *
 * The first UPDATE ... WHERE status = 'pending' acts as a lock: if two staff
 * click Approve at the same time, only one request gets the row back, so a
 * write action can never run twice.
 */
export async function decidePendingAction(
  ctx: ToolContext,
  actionId: string,
  decision: Decision,
): Promise<{ ok: boolean; message: string }> {
  const { supabase, userId } = ctx;
  const { data: claimed, error } = await supabase
    .from("agent_pending_actions")
    .update({ status: decision === "approve" ? "approved" : "rejected", decided_by: userId, decided_at: new Date().toISOString() })
    .eq("id", actionId)
    .eq("status", "pending")
    .select("id, tool_name, args")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!claimed) return { ok: false, message: "This action was already decided." };
  if (decision === "reject") return { ok: true, message: "Action rejected. Nothing was changed." };

  const started = Date.now();
  const finish = async (status: "executed" | "failed", result: unknown, message: string) => {
    await supabase.from("agent_pending_actions").update({ status, result }).eq("id", actionId);
    await supabase.from("agent_tool_calls").insert({
      tool_name: claimed.tool_name,
      args: claimed.args,
      outcome: status === "executed" ? "ok" : "error",
      detail: `After approval: ${message}`,
      duration_ms: Date.now() - started,
      created_by: userId,
    });
    return { ok: status === "executed", message };
  };

  const tool = getTool(claimed.tool_name);
  if (!tool || tool.kind !== "write") return finish("failed", { error: "Unknown write tool" }, `Unknown write tool "${claimed.tool_name}"`);

  // Re-validate: the stored args are data from the model, and could have been
  // edited in the database since they were queued.
  const parsed = tool.schema.safeParse(claimed.args);
  if (!parsed.success) return finish("failed", { error: "Invalid arguments" }, "Stored arguments are no longer valid");

  try {
    const result = await tool.execute(parsed.data, ctx);
    return finish("executed", result, "Action approved and carried out.");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Execution failed";
    return finish("failed", { error: message }, message);
  }
}
