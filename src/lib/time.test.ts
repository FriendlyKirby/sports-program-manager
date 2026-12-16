import { describe, expect, it } from "vitest";
import { endsAfterStart, formatMoney, localToUtc, utcToLocalInput } from "./time";

describe("localToUtc / utcToLocalInput (America/Toronto)", () => {
  it("handles standard time (UTC-5)", () => {
    expect(localToUtc("2027-01-15T18:00").toISOString()).toBe("2027-01-15T23:00:00.000Z");
  });

  it("handles daylight time (UTC-4)", () => {
    expect(localToUtc("2027-07-15T18:00").toISOString()).toBe("2027-07-15T22:00:00.000Z");
  });

  it("round-trips", () => {
    expect(utcToLocalInput("2027-01-15T23:00:00.000Z")).toBe("2027-01-15T18:00");
    expect(utcToLocalInput(localToUtc("2027-03-20T09:30"))).toBe("2027-03-20T09:30");
  });

  it("rejects malformed input", () => {
    expect(() => localToUtc("next friday")).toThrow();
  });
});

describe("endsAfterStart", () => {
  it("compares valid times and defers malformed ones to format checks", () => {
    expect(endsAfterStart("2027-01-15T18:00", "2027-01-15T19:00")).toBe(true);
    expect(endsAfterStart("2027-01-15T19:00", "2027-01-15T18:00")).toBe(false);
    expect(endsAfterStart("bad", "2027-01-15T18:00")).toBe(true);
  });
});

describe("formatMoney", () => {
  it("formats cents as CAD", () => {
    expect(formatMoney(18550)).toMatch(/185\.50/);
  });
});
