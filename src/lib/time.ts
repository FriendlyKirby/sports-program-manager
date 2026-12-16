// The program runs in Mississauga, so all wall-clock times are America/Toronto.
// <input type="datetime-local"> gives "YYYY-MM-DDTHH:mm" with no timezone, so we
// convert it explicitly instead of trusting the server's local timezone
// (Vercel servers run in UTC).

export const APP_TIMEZONE = "America/Toronto";

const LOCAL_DATETIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** How far `timeZone` is ahead of UTC at a given instant, in ms (negative for Toronto). */
function timeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wallClockAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return wallClockAsUtc - utcMs;
}

export function isLocalDateTime(value: string): boolean {
  return LOCAL_DATETIME.test(value);
}

/** "2027-01-15T18:00" (Toronto wall clock) -> Date (an absolute instant). */
export function localToUtc(local: string, timeZone = APP_TIMEZONE): Date {
  const m = LOCAL_DATETIME.exec(local);
  if (!m) throw new Error(`Expected YYYY-MM-DDTHH:mm, got "${local}"`);
  const [, y, mo, d, h, mi] = m.map(Number);
  const naiveUtc = Date.UTC(y, mo - 1, d, h, mi);
  // Guess with the offset at the naive instant, then re-check once: this
  // corrects the guess when the two instants straddle a DST change.
  const firstGuess = naiveUtc - timeZoneOffsetMs(naiveUtc, timeZone);
  return new Date(naiveUtc - timeZoneOffsetMs(firstGuess, timeZone));
}

/** Date/ISO string -> "YYYY-MM-DDTHH:mm" in the app timezone (for form defaults). */
export function utcToLocalInput(value: string | Date, timeZone = APP_TIMEZONE): string {
  const ms = new Date(value).getTime();
  return new Date(ms + timeZoneOffsetMs(ms, timeZone)).toISOString().slice(0, 16);
}

export function formatDateTime(value: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function formatTime(value: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIMEZONE, hour: "numeric", minute: "2-digit" }).format(
    new Date(value),
  );
}

export function formatMoney(cents: number, currency = "cad"): string {
  return new Intl.NumberFormat("en-CA", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);
}

/**
 * True when `end` is after `start`. If either value is malformed we return true
 * and let the field's own format check report the problem (avoids throwing
 * inside a Zod refinement).
 */
export function endsAfterStart(start: string, end: string): boolean {
  if (!isLocalDateTime(start) || !isLocalDateTime(end)) return true;
  return localToUtc(end) > localToUtc(start);
}
