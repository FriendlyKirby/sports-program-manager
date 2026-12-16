import { describe, expect, it } from "vitest";
import { loginSchema, parseAttendanceForm, paymentSchema, playerSchema, sessionSchema, teamSchema } from "./validators";

const UUID = "33333333-0000-4000-8000-000000000001";
const PLAYER = "22222222-0000-4000-8000-000000000001";

const validPlayer = {
  first_name: " Ada ",
  last_name: "Okafor",
  age_group: "U10",
  date_of_birth: "",
  medical_notes: "",
  guardian_full_name: "Daniel Okafor",
  guardian_email: "Daniel.Okafor@Example.com",
  guardian_phone: "",
};

describe("playerSchema", () => {
  it("trims text, lowercases email and turns empty optionals into null", () => {
    expect(playerSchema.parse(validPlayer)).toEqual({
      first_name: "Ada",
      last_name: "Okafor",
      age_group: "U10",
      date_of_birth: null,
      medical_notes: null,
      guardian_full_name: "Daniel Okafor",
      guardian_email: "daniel.okafor@example.com",
      guardian_phone: null,
    });
  });

  it("rejects bad age groups, emails and dates", () => {
    const result = playerSchema.safeParse({ ...validPlayer, age_group: "ten", guardian_email: "nope", date_of_birth: "30/01/2017" });
    expect(result.success).toBe(false);
    const fields = result.error!.issues.map((i) => i.path[0]);
    expect(fields).toEqual(expect.arrayContaining(["age_group", "guardian_email", "date_of_birth"]));
  });

  it("limits medical notes length", () => {
    expect(playerSchema.safeParse({ ...validPlayer, medical_notes: "x".repeat(501) }).success).toBe(false);
  });
});

describe("sessionSchema", () => {
  const base = { team_id: UUID, kind: "practice", title: "Practice", location: "Gym", starts_at: "2027-01-15T18:00", ends_at: "2027-01-15T19:00" };

  it("accepts a valid session", () => {
    expect(sessionSchema.safeParse(base).success).toBe(true);
  });

  it("requires the end to be after the start", () => {
    const result = sessionSchema.safeParse({ ...base, ends_at: "2027-01-15T17:00" });
    expect(result.success).toBe(false);
    expect(result.error!.issues[0].path).toEqual(["ends_at"]);
  });

  it("rejects malformed times without throwing", () => {
    expect(sessionSchema.safeParse({ ...base, starts_at: "tomorrow" }).success).toBe(false);
  });
});

describe("paymentSchema", () => {
  it("converts dollars to integer cents", () => {
    expect(paymentSchema.parse({ player_id: PLAYER, description: "Fee", amount: "185.50" }).amount).toBe(18550);
    // 19.99 * 100 is 1998.9999... in floating point; rounding fixes it.
    expect(paymentSchema.parse({ player_id: PLAYER, description: "Fee", amount: "19.99" }).amount).toBe(1999);
  });

  it("rejects negative, malformed and out-of-range amounts", () => {
    for (const amount of ["-5", "abc", "12.345", "0.50", "99999"]) {
      expect(paymentSchema.safeParse({ player_id: PLAYER, description: "Fee", amount }).success, amount).toBe(false);
    }
  });
});

describe("parseAttendanceForm", () => {
  it("builds records from status:<player_id> radio fields", () => {
    const form = new FormData();
    form.set("session_id", UUID);
    form.set(`status:${PLAYER}`, "present");
    const result = parseAttendanceForm(form);
    expect(result.success && result.data.records).toEqual([{ player_id: PLAYER, status: "present" }]);
  });

  it("rejects unknown statuses and empty submissions", () => {
    const bad = new FormData();
    bad.set("session_id", UUID);
    bad.set(`status:${PLAYER}`, "sleeping");
    expect(parseAttendanceForm(bad).success).toBe(false);

    const empty = new FormData();
    empty.set("session_id", UUID);
    expect(parseAttendanceForm(empty).success).toBe(false);
  });
});

describe("small schemas", () => {
  it("loginSchema and teamSchema validate required fields", () => {
    expect(loginSchema.safeParse({ email: "coach@example.com", password: "secret123" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "coach", password: "1" }).success).toBe(false);
    expect(teamSchema.parse({ name: "U10 Hawks", age_group: "U10", season: "Winter 2027", coach_name: "" }).coach_name).toBeNull();
  });
});
