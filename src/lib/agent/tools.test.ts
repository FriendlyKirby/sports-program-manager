import { describe, expect, it } from "vitest";
import { agentTools, getTool } from "./tools";
import { toLlmToolSchemas } from "./loop";

const ID = "22222222-0000-4000-8000-000000000001";
const schemaOf = (name: string) => getTool(name)!.schema;

describe("agent tool registry", () => {
  it("has unique names and only read/write kinds", () => {
    const names = agentTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(agentTools.filter((t) => t.kind === "write").map((t) => t.name).sort()).toEqual(["reschedule_session", "send_email"]);
  });

  it("every write tool can describe itself for the approval card", () => {
    for (const tool of agentTools.filter((t) => t.kind === "write")) expect(tool.describe).toBeTypeOf("function");
  });

  it("every schema converts to JSON Schema for Ollama", () => {
    const schemas = toLlmToolSchemas(agentTools);
    expect(schemas).toHaveLength(agentTools.length);
    for (const s of schemas) expect(s.function.parameters.type).toBe("object");
  });
});

describe("find_sessions arguments", () => {
  it("accepts dates, tolerates a time suffix, and rejects other text", () => {
    const schema = schemaOf("find_sessions");
    expect(schema.safeParse({ to: "2026-12-16" }).success).toBe(true);
    expect(schema.safeParse({ to: "2026-12-16T08:14" }).success).toBe(true);
    expect(schema.safeParse({ to: "next week" }).success).toBe(false);
  });
});

describe("tool argument validation", () => {
  it("list_unpaid_players applies a default limit and caps it at 25", () => {
    expect(schemaOf("list_unpaid_players").parse({})).toEqual({ limit: 25 });
    expect(schemaOf("list_unpaid_players").safeParse({ limit: 500 }).success).toBe(false);
  });

  it("find_sessions requires ISO dates and a known kind", () => {
    expect(schemaOf("find_sessions").safeParse({ from: "2027-01-15", kind: "game" }).success).toBe(true);
    expect(schemaOf("find_sessions").safeParse({ from: "next tuesday" }).success).toBe(false);
    expect(schemaOf("find_sessions").safeParse({ kind: "party" }).success).toBe(false);
  });

  it("reschedule_session requires a uuid, local times and end after start", () => {
    const schema = schemaOf("reschedule_session");
    expect(schema.safeParse({ session_id: ID, new_start: "2027-01-15T19:00", new_end: "2027-01-15T20:00" }).success).toBe(true);
    expect(schema.safeParse({ session_id: "abc", new_start: "2027-01-15T19:00", new_end: "2027-01-15T20:00" }).success).toBe(false);
    expect(schema.safeParse({ session_id: ID, new_start: "7pm", new_end: "8pm" }).success).toBe(false);
    expect(schema.safeParse({ session_id: ID, new_start: "2027-01-15T20:00", new_end: "2027-01-15T19:00" }).success).toBe(false);
  });

  it("send_email limits recipients to 25 players and requires a subject", () => {
    const schema = schemaOf("send_email");
    expect(schema.safeParse({ player_ids: [ID], subject: "Hi", body: "Hello" }).success).toBe(true);
    expect(schema.safeParse({ player_ids: Array(26).fill(ID), subject: "Hi", body: "Hello" }).success).toBe(false);
    expect(schema.safeParse({ player_ids: [], subject: "Hi", body: "Hello" }).success).toBe(false);
    expect(schema.safeParse({ player_ids: [ID], subject: "", body: "Hello" }).success).toBe(false);
  });

  it("draft_parent_email requires the right ids for each purpose", () => {
    const schema = schemaOf("draft_parent_email");
    expect(schema.safeParse({ purpose: "payment_reminder", player_ids: [ID] }).success).toBe(true);
    expect(schema.safeParse({ purpose: "payment_reminder" }).success).toBe(false);
    expect(schema.safeParse({ purpose: "schedule_change" }).success).toBe(false);
    expect(schema.safeParse({ purpose: "schedule_change", session_id: ID }).success).toBe(true);
  });
});
