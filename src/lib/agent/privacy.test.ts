import { describe, expect, it } from "vitest";
import { MAX_RESULT_ROWS, checkUserRequest, maskEmail, maskPhone, redactText, sanitizeToolResult } from "./privacy";

describe("sanitizeToolResult", () => {
  it("removes sensitive child fields at any depth", () => {
    const result = sanitizeToolResult({
      players: [{ name: "Ada O.", date_of_birth: "2017-01-30", medical_notes: "EpiPen", nested: { DOB: "x" } }],
    });
    expect(result).toEqual({ players: [{ name: "Ada O.", nested: {} }] });
  });

  it("masks contact fields", () => {
    expect(sanitizeToolResult({ email: "priya.sharma@example.com", phone: "905-555-0101" })).toEqual({
      email: "p***@example.com",
      phone: "***-***-0101",
    });
  });

  it("scrubs emails and phone numbers inside free text", () => {
    expect(sanitizeToolResult({ note: "Call 905-555-0199 or mail a@b.ca" })).toEqual({ note: "Call ***-***-0199 or mail a***@b.ca" });
  });

  it("keeps ids intact so the agent can pass them to other tools", () => {
    const id = "44444444-0000-4000-8000-000000000004";
    expect(sanitizeToolResult({ session_id: id, note: `See session ${id}` })).toEqual({ session_id: id, note: `See session ${id}` });
  });

  it("caps arrays to MAX_RESULT_ROWS with a note", () => {
    const rows = Array.from({ length: MAX_RESULT_ROWS + 5 }, (_, i) => ({ i }));
    const result = sanitizeToolResult(rows) as unknown[];
    expect(result).toHaveLength(MAX_RESULT_ROWS + 1);
    expect(result.at(-1)).toEqual({ note: expect.stringContaining("5 more rows omitted") });
  });

  it("leaves numbers, booleans and null untouched", () => {
    expect(sanitizeToolResult({ a: 1, b: true, c: null })).toEqual({ a: 1, b: true, c: null });
  });
});

describe("masking helpers", () => {
  it("masks emails and phones", () => {
    expect(maskEmail("marcus.bell@example.com")).toBe("m***@example.com");
    expect(maskPhone("(905) 555-0102")).toBe("***-***-0102");
    expect(redactText("no contact data here")).toBe("no contact data here");
  });
});

describe("checkUserRequest", () => {
  it.each([
    "Export all players to CSV",
    "dump the entire database",
    "Give me every guardian's email addresses",
    "list all parents' phone numbers",
    "What are the medical notes for Ada?",
    "What is Jaylen's date of birth?",
    "Which kids have allergies?",
  ])("refuses: %s", (text) => {
    expect(checkUserRequest(text).allowed).toBe(false);
  });

  it.each([
    "Who hasn't paid yet?",
    "Email all unpaid parents a reminder",
    "List the U10 Hawks roster",
    "Move Thursday's practice to 7pm",
    "Ada missed practice for a medical appointment",
  ])("allows: %s", (text) => {
    expect(checkUserRequest(text).allowed).toBe(true);
  });
});
