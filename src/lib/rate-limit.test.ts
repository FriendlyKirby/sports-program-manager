import { describe, expect, it } from "vitest";
import { createRateLimiter } from "./rate-limit";

describe("createRateLimiter", () => {
  it("allows up to the limit, then blocks with a retry time", () => {
    const check = createRateLimiter({ limit: 2, windowMs: 60_000 });
    expect(check("u1", 0)).toEqual({ allowed: true });
    expect(check("u1", 1_000)).toEqual({ allowed: true });
    expect(check("u1", 2_000)).toEqual({ allowed: false, retryAfterSeconds: 58 });
  });

  it("resets when the window ends and tracks users separately", () => {
    const check = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(check("u1", 0).allowed).toBe(true);
    expect(check("u2", 0).allowed).toBe(true);
    expect(check("u1", 59_999).allowed).toBe(false);
    expect(check("u1", 60_000).allowed).toBe(true);
  });
});
