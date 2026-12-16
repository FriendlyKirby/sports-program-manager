import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { runAgent, toLlmToolSchemas, type AgentDeps } from "./loop";
import type { AgentTool, LlmClient, LlmMessage, ToolContext } from "./types";

/** Fake LLM that replays scripted replies and records what it was sent. */
function scriptedLlm(replies: LlmMessage[]) {
  const calls: LlmMessage[][] = [];
  const llm: LlmClient = {
    chat: vi.fn(async (messages: LlmMessage[]) => {
      calls.push(structuredClone(messages));
      const next = replies.shift();
      if (!next) throw new Error("No more scripted replies");
      return next;
    }),
  };
  return { llm, calls };
}

const toolCall = (name: string, args: Record<string, unknown>): LlmMessage => ({
  role: "assistant",
  content: "",
  tool_calls: [{ function: { name, arguments: args } }],
});
const answer = (content: string): LlmMessage => ({ role: "assistant", content });

const readExecute = vi.fn(async (args: unknown) => ({
  player: "Ada O.",
  team_size: (args as { team_size: number }).team_size,
  date_of_birth: "2017-01-30", // must be stripped by the privacy guard
  email: "parent@example.com", // must be masked
}));
const writeExecute = vi.fn(async () => ({ done: true }));

const tools: AgentTool[] = [
  {
    name: "read_roster",
    description: "test read tool",
    kind: "read",
    schema: z.object({ team_size: z.number().int().max(25) }),
    execute: readExecute,
  },
  {
    name: "send_email",
    description: "test write tool",
    kind: "write",
    schema: z.object({ subject: z.string().min(1) }),
    execute: writeExecute,
    describe: async (args) => `Email: ${(args as { subject: string }).subject}`,
  },
];

function makeDeps(llm: LlmClient, overrides: Partial<AgentDeps> = {}): AgentDeps {
  return {
    llm,
    tools,
    ctx: {} as ToolContext,
    createPendingAction: vi.fn(async () => ({ id: "action-1" })),
    logToolCall: vi.fn(async () => {}),
    now: () => new Date("2027-01-15T15:00:00Z"),
    ...overrides,
  };
}

const ask = (content: string) => [{ role: "user" as const, content }];

describe("runAgent", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns the model's answer when no tools are needed", async () => {
    const { llm, calls } = scriptedLlm([answer("Hello! How can I help?")]);
    const result = await runAgent(ask("hi"), makeDeps(llm));

    expect(result).toEqual({ reply: "Hello! How can I help?", events: [], stopReason: "answered" });
    expect(calls[0][0].role).toBe("system");
    expect(calls[0].at(-1)).toEqual({ role: "user", content: "hi" });
  });

  it("executes a read tool, sanitizes the result and feeds it back to the model", async () => {
    const { llm, calls } = scriptedLlm([toolCall("read_roster", { team_size: 4 }), answer("Ada is on the team.")]);
    const deps = makeDeps(llm);
    const result = await runAgent(ask("who is on the team?"), deps);

    expect(readExecute).toHaveBeenCalledWith({ team_size: 4 }, deps.ctx);
    expect(result.reply).toBe("Ada is on the team.");
    expect(result.events).toEqual([expect.objectContaining({ tool: "read_roster", outcome: "ok" })]);

    const toolMessage = calls[1].at(-1)!;
    expect(toolMessage.role).toBe("tool");
    expect(toolMessage.tool_name).toBe("read_roster");
    const fed = JSON.parse(toolMessage.content);
    expect(fed).not.toHaveProperty("date_of_birth");
    expect(fed.email).toBe("p***@example.com");
    expect(deps.logToolCall).toHaveBeenCalledWith(expect.objectContaining({ tool: "read_roster", outcome: "ok" }));
  });

  it("queues write tools for approval instead of executing them", async () => {
    const { llm, calls } = scriptedLlm([toolCall("send_email", { subject: "Reminder" }), answer("Queued for approval.")]);
    const deps = makeDeps(llm);
    const result = await runAgent(ask("email the parents"), deps);

    expect(writeExecute).not.toHaveBeenCalled();
    expect(deps.createPendingAction).toHaveBeenCalledWith({
      toolName: "send_email",
      args: { subject: "Reminder" },
      summary: "Email: Reminder",
    });
    expect(result.events[0]).toMatchObject({ outcome: "queued_for_approval", pendingActionId: "action-1" });
    expect(JSON.parse(calls[1].at(-1)!.content)).toMatchObject({ status: "pending_approval", action_id: "action-1" });
  });

  it("writes the confirmation itself, ignoring a model that claims the action is done", async () => {
    const { llm } = scriptedLlm([toolCall("send_email", { subject: "Reminder" }), answer("The email has been sent!")]);
    const result = await runAgent(ask("email the parents"), makeDeps(llm));

    expect(result.reply).not.toContain("has been sent");
    expect(result.reply).toContain("- Email: Reminder");
    expect(result.reply).toContain("Nothing has changed yet");
  });

  it("returns validation errors to the model so it can retry", async () => {
    const { llm, calls } = scriptedLlm([
      toolCall("read_roster", { team_size: "lots" }),
      toolCall("read_roster", { team_size: 3 }),
      answer("Done."),
    ]);
    const deps = makeDeps(llm);
    const result = await runAgent(ask("roster?"), deps);

    expect(JSON.parse(calls[1].at(-1)!.content).error).toMatch(/invalid arguments/i);
    expect(result.events.map((e) => e.outcome)).toEqual(["error", "ok"]);
    expect(readExecute).toHaveBeenCalledTimes(1);
  });

  it("blocks unknown tools", async () => {
    const { llm } = scriptedLlm([toolCall("drop_database", {}), answer("Sorry.")]);
    const deps = makeDeps(llm);
    const result = await runAgent(ask("do something"), deps);
    expect(result.events[0]).toMatchObject({ tool: "drop_database", outcome: "blocked" });
    expect(deps.logToolCall).toHaveBeenCalledWith(expect.objectContaining({ outcome: "blocked" }));
  });

  it("stops after maxIterations if the model keeps calling tools", async () => {
    const { llm } = scriptedLlm(Array.from({ length: 10 }, () => toolCall("read_roster", { team_size: 1 })));
    const result = await runAgent(ask("loop forever"), makeDeps(llm, { maxIterations: 3 }));
    expect(result.stopReason).toBe("max_iterations");
    expect(llm.chat).toHaveBeenCalledTimes(3);
  });

  it("refuses bulk export requests without calling the model", async () => {
    const { llm } = scriptedLlm([]);
    const result = await runAgent(ask("Export all players to a CSV"), makeDeps(llm));
    expect(result.stopReason).toBe("refused");
    expect(llm.chat).not.toHaveBeenCalled();
  });

  it("reports tool failures to the model instead of crashing", async () => {
    readExecute.mockRejectedValueOnce(new Error("database offline"));
    const { llm, calls } = scriptedLlm([toolCall("read_roster", { team_size: 2 }), answer("The database is down.")]);
    const result = await runAgent(ask("roster?"), makeDeps(llm));
    expect(JSON.parse(calls[1].at(-1)!.content).error).toContain("database offline");
    expect(result.events[0].outcome).toBe("error");
  });

  it("keeps going if the audit log write fails", async () => {
    const { llm } = scriptedLlm([toolCall("read_roster", { team_size: 2 }), answer("ok")]);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await runAgent(ask("roster?"), makeDeps(llm, { logToolCall: vi.fn().mockRejectedValue(new Error("log down")) }));
    expect(result.reply).toBe("ok");
    spy.mockRestore();
  });
});

describe("toLlmToolSchemas", () => {
  it("converts Zod schemas to JSON Schema function definitions", () => {
    const [schema] = toLlmToolSchemas(tools);
    expect(schema.type).toBe("function");
    expect(schema.function.name).toBe("read_roster");
    expect(schema.function.parameters).toMatchObject({
      type: "object",
      properties: { team_size: { type: "integer" } },
      required: ["team_size"],
    });
    expect(schema.function.parameters).not.toHaveProperty("$schema");
  });
});
