import "server-only";
import { createSign } from "node:crypto";
import { APP_TIMEZONE } from "@/lib/time";

// Optional Google Calendar sync using a service account.
// Setup: create a service account in Google Cloud, enable the Calendar API,
// then share your calendar with the service account's email ("Make changes to
// events"). With the env vars missing, sync is a logged no-op.
//
// Instead of pulling in the large googleapis package we do the two HTTP calls
// ourselves: (1) sign a JWT and swap it for an access token, (2) call the
// Calendar REST API.

interface CalendarConfig {
  clientEmail: string;
  privateKey: string;
  calendarId: string;
}

export interface CalendarSession {
  id: string;
  title: string;
  location: string;
  starts_at: string;
  ends_at: string;
  calendar_event_id: string | null;
}

export type CalendarSyncResult = { synced: true; eventId: string } | { synced: false; reason: string };

function getConfig(): CalendarConfig | null {
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = process.env.GOOGLE_PRIVATE_KEY;
  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  if (!clientEmail || !privateKey || !calendarId) return null;
  // Env files store the PEM key on one line with literal "\n" sequences.
  return { clientEmail, privateKey: privateKey.replace(/\\n/g, "\n"), calendarId };
}

const base64url = (input: string | Buffer) => Buffer.from(input).toString("base64url");

async function getAccessToken(config: CalendarConfig): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: config.clientEmail,
      scope: "https://www.googleapis.com/auth/calendar.events",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(config.privateKey);
  const assertion = `${header}.${claims}.${base64url(signature)}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google token exchange failed (HTTP ${res.status})`);
  const body = (await res.json()) as { access_token: string };
  return body.access_token;
}

/** Create or update the calendar event for a session. Never throws. */
export async function syncSessionToCalendar(session: CalendarSession): Promise<CalendarSyncResult> {
  const config = getConfig();
  if (!config) {
    console.info(`[calendar:noop] Google Calendar not configured; skipped session ${session.id}`);
    return { synced: false, reason: "Google Calendar is not configured" };
  }

  try {
    const token = await getAccessToken(config);
    const calendar = encodeURIComponent(config.calendarId);
    const isUpdate = Boolean(session.calendar_event_id);
    const url = isUpdate
      ? `https://www.googleapis.com/calendar/v3/calendars/${calendar}/events/${encodeURIComponent(session.calendar_event_id!)}`
      : `https://www.googleapis.com/calendar/v3/calendars/${calendar}/events`;

    const res = await fetch(url, {
      method: isUpdate ? "PATCH" : "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        summary: session.title,
        location: session.location,
        start: { dateTime: session.starts_at, timeZone: APP_TIMEZONE },
        end: { dateTime: session.ends_at, timeZone: APP_TIMEZONE },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { synced: false, reason: `Google Calendar returned HTTP ${res.status}` };
    const event = (await res.json()) as { id: string };
    return { synced: true, eventId: event.id };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown calendar error";
    console.error(`[calendar] sync failed for session ${session.id}: ${reason}`);
    return { synced: false, reason };
  }
}
