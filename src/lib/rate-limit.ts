// Fixed-window rate limiter kept in server memory, keyed by user id.
// Good enough for one server process (local dev, a single container). On a
// serverless host each instance has its own memory, so a shared store such as
// Redis/Upstash would be needed for a strict global limit.

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const windows = new Map<string, { start: number; count: number }>();

  return function check(key: string, now: number = Date.now()): RateLimitResult {
    const current = windows.get(key);
    if (!current || now - current.start >= windowMs) {
      windows.set(key, { start: now, count: 1 });
      return { allowed: true };
    }
    if (current.count < limit) {
      current.count += 1;
      return { allowed: true };
    }
    return { allowed: false, retryAfterSeconds: Math.ceil((current.start + windowMs - now) / 1000) };
  };
}
