import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "@/lib/integrations/email";
import { syncSessionToCalendar } from "@/lib/integrations/calendar";
import { endsAfterStart, formatDateTime, formatMoney, isLocalDateTime, localToUtc, utcToLocalInput } from "@/lib/time";
import type { AgentTool, ToolContext } from "./types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Wraps a tool definition so the registry can hold tools with different
 * argument types. The cast inside is safe because the agent loop (and the
 * approval flow) always run `schema.safeParse()` before calling execute().
 */
function defineTool<S extends z.ZodType>(def: {
  name: string;
  description: string;
  kind: "read" | "write";
  schema: S;
  execute: (args: z.output<S>, ctx: ToolContext) => Promise<unknown>;
  describe?: (args: z.output<S>, ctx: ToolContext) => Promise<string>;
}): AgentTool {
  return {
    ...def,
    execute: (args, ctx) => def.execute(args as z.output<S>, ctx),
    describe: def.describe ? (args, ctx) => def.describe!(args as z.output<S>, ctx) : undefined,
  };
}

/** Data minimisation: the model only ever sees "Ada O.", not full names. */
const shortName = (p: { first_name: string; last_name: string }) => `${p.first_name} ${p.last_name.charAt(0)}.`;

const escapeLike = (s: string) => s.replace(/[%_\\]/g, (c) => `\\${c}`);

const localDateTime = z
  .string()
  .refine(isLocalDateTime, "Use local time formatted as YYYY-MM-DDTHH:mm")
  .describe("Local time in America/Toronto, formatted YYYY-MM-DDTHH:mm");

// Accepts "2026-12-16" and also tolerates a time suffix ("2026-12-16T08:14"),
// which small models often add; execute() keeps only the date part.
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}(T[\d:]+)?$/, "Use YYYY-MM-DD").optional();

const teamFilter =z.string().trim().min(1).max(60).optional().describe("Part of a team name, e.g. 'Hawks'");
const playerIds = z.array(z.uuid()).min(1).max(25).describe("player_id values from another tool (max 25)");

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

async function matchTeams(supabase: SupabaseClient, team: string) {
  const { data, error } = await supabase.from("teams").select("id, name").ilike("name", `%${escapeLike(team)}%`);
  fail(error);
  return (data ?? []) as { id: string; name: string }[];
}

interface PlayerRef {
  id: string;
  first_name: string;
  last_name: string;
}

// ---------------------------------------------------------------------------
// Read tools: run immediately, results are sanitized by the privacy guard.
// ---------------------------------------------------------------------------

const listTeams = defineTool({
  name: "list_teams",
  description: "List all teams with age group, season and coach.",
  kind: "read",
  schema: z.object({}),
  async execute(_args, { supabase }) {
    const { data, error } = await supabase.from("teams").select("id, name, age_group, season, coach_name").order("name");
    fail(error);
    return { teams: data ?? [] };
  },
});

const listUnpaidPlayers = defineTool({
  name: "list_unpaid_players",
  description: "List players with unpaid fees, optionally for one team. Returns player_id, short name, teams and amount due.",
  kind: "read",
  schema: z.object({
    team: teamFilter,
    limit: z.number().int().min(1).max(25).default(25),
  }),
  async execute({ team, limit }, { supabase }) {
    const { data, error } = await supabase
      .from("payments")
      .select("description, amount_cents, currency, players!inner(id, first_name, last_name, team_members(teams(name)))")
      .eq("status", "unpaid")
      .order("created_at");
    fail(error);

    type Row = {
      description: string;
      amount_cents: number;
      currency: string;
      players: PlayerRef & { team_members: { teams: { name: string } | null }[] };
    };
    let rows = (data ?? []) as unknown as Row[];
    const teamsOf = (r: Row) => r.players.team_members.map((m) => m.teams?.name).filter((n): n is string => Boolean(n));
    if (team) rows = rows.filter((r) => teamsOf(r).some((n) => n.toLowerCase().includes(team.toLowerCase())));

    const totalCents = rows.reduce((sum, r) => sum + r.amount_cents, 0);
    return {
      unpaid_count: rows.length,
      total_outstanding: formatMoney(totalCents),
      players: rows.slice(0, limit).map((r) => ({
        player_id: r.players.id,
        player: shortName(r.players),
        teams: teamsOf(r),
        amount_due: formatMoney(r.amount_cents, r.currency),
        for: r.description,
      })),
    };
  },
});

const getTeamRoster = defineTool({
  name: "get_team_roster",
  description: "Get the roster (player_id, short name, jersey number) for a team.",
  kind: "read",
  schema: z.object({ team: z.string().trim().min(1).max(60).describe("Part of a team name, e.g. 'Hawks'") }),
  async execute({ team }, { supabase }) {
    const teams = await matchTeams(supabase, team);
    if (teams.length !== 1) {
      return { message: teams.length === 0 ? "No team matches that name." : "Several teams match; be more specific.", matches: teams.map((t) => t.name) };
    }
    const { data, error } = await supabase
      .from("team_members")
      .select("jersey_number, players(id, first_name, last_name)")
      .eq("team_id", teams[0].id);
    fail(error);
    const rows = (data ?? []) as unknown as { jersey_number: number | null; players: PlayerRef }[];
    return {
      team: teams[0].name,
      players: rows.map((r) => ({ player_id: r.players.id, player: shortName(r.players), jersey: r.jersey_number })),
    };
  },
});

const getAttendanceSummary = defineTool({
  name: "get_attendance_summary",
  description: "Attendance rate over the last N days, overall and per player (lowest first). Optionally filter by team.",
  kind: "read",
  schema: z.object({
    team: teamFilter,
    days: z.number().int().min(1).max(120).default(30),
  }),
  async execute({ team, days }, { supabase }) {
    const now = new Date();
    const since = new Date(now.getTime() - days * 86_400_000);
    const { data, error } = await supabase
      .from("attendance")
      .select("status, players(id, first_name, last_name), sessions!inner(starts_at, teams(name))")
      .gte("sessions.starts_at", since.toISOString())
      .lte("sessions.starts_at", now.toISOString());
    fail(error);

    type Row = { status: string; players: PlayerRef; sessions: { teams: { name: string } | null } };
    let rows = (data ?? []) as unknown as Row[];
    if (team) rows = rows.filter((r) => r.sessions.teams?.name.toLowerCase().includes(team.toLowerCase()));

    const perPlayer = new Map<string, { player: string; present: number; total: number }>();
    for (const r of rows) {
      const entry = perPlayer.get(r.players.id) ?? { player: shortName(r.players), present: 0, total: 0 };
      entry.total += 1;
      if (r.status === "present") entry.present += 1;
      perPlayer.set(r.players.id, entry);
    }
    const present = rows.filter((r) => r.status === "present").length;
    const pct = (n: number, d: number) => (d === 0 ? "n/a" : `${Math.round((n / d) * 100)}%`);

    return {
      window_days: days,
      records: rows.length,
      attendance_rate: pct(present, rows.length),
      players: [...perPlayer.entries()]
        .sort(([, a], [, b]) => a.present / a.total - b.present / b.total)
        .map(([id, e]) => ({ player_id: id, player: e.player, attended: `${e.present}/${e.total}`, rate: pct(e.present, e.total) })),
    };
  },
});

const findSessions = defineTool({
  name: "find_sessions",
  description: "Find practices/games by team, date range and kind. Defaults to upcoming sessions. Returns session_id values.",
  kind: "read",
  schema: z.object({
    team: teamFilter,
    from: dateOnly.describe("Start date YYYY-MM-DD (default: today)"),
    to: dateOnly.describe("End date YYYY-MM-DD"),
    kind: z.enum(["practice", "game"]).optional(),
    limit: z.number().int().min(1).max(25).default(10),
  }),
  async execute({ team, from: rawFrom, to: rawTo, kind, limit }, { supabase }) {
    const from = rawFrom?.slice(0, 10);
    const to = rawTo?.slice(0, 10);
    const fromDate = from ?? utcToLocalInput(new Date()).slice(0, 10);
    let query = supabase
      .from("sessions")
      .select("id, title, kind, starts_at, ends_at, location, status, teams!inner(name)")
      .gte("starts_at", localToUtc(`${fromDate}T00:00`).toISOString())
      .order("starts_at")
      .limit(limit);
    if (to) query = query.lte("starts_at", localToUtc(`${to}T23:59`).toISOString());
    if (kind) query = query.eq("kind", kind);
    if (team) query = query.ilike("teams.name", `%${escapeLike(team)}%`);
    const { data, error } = await query;
    fail(error);

    type Row = { id: string; title: string; kind: string; starts_at: string; ends_at: string; location: string; status: string; teams: { name: string } };
    const sessions = ((data ?? []) as unknown as Row[]).map((s) => ({
      session_id: s.id,
      title: s.title,
      kind: s.kind,
      team: s.teams.name,
      starts: utcToLocalInput(s.starts_at),
      ends: utcToLocalInput(s.ends_at),
      location: s.location,
      status: s.status,
    }));
    // Small models often pass to=today for "the next practice". Nudge a retry
    // instead of letting them tell the user nothing is scheduled.
    if (sessions.length === 0 && to) {
      return { sessions, hint: "No sessions in that date range. Call find_sessions again without 'to' to search all upcoming sessions." };
    }
    return { sessions };
  },
});

const draftParentEmail = defineTool({
  name: "draft_parent_email",
  description:
    "Draft an email to guardians. Returns subject/body with {{guardian_name}} and {{player_first_name}} placeholders that are filled in per family when sent. Does not send anything.",
  kind: "read",
  schema: z
    .object({
      purpose: z.enum(["payment_reminder", "schedule_change", "general"]),
      player_ids: playerIds.optional(),
      session_id: z.uuid().optional().describe("Required for schedule_change"),
      note: z.string().trim().max(500).optional().describe("Extra details to include"),
    })
    .refine((a) => a.purpose !== "schedule_change" || Boolean(a.session_id), { message: "schedule_change needs session_id", path: ["session_id"] })
    .refine((a) => a.purpose === "schedule_change" || Boolean(a.player_ids?.length), { message: "player_ids are required", path: ["player_ids"] }),
  async execute({ purpose, player_ids, session_id, note }, { supabase }) {
    const extra = note ? `\n\n${note}` : "";
    const signOff = "\n\nThanks,\nCourtside Basketball";

    if (purpose === "schedule_change") {
      const { data, error } = await supabase
        .from("sessions")
        .select("title, starts_at, location, team_id, teams(name)")
        .eq("id", session_id!)
        .maybeSingle();
      fail(error);
      if (!data) return { error: "Session not found" };
      const session = data as unknown as { title: string; starts_at: string; location: string; team_id: string; teams: { name: string } };
      const { data: members } = await supabase.from("team_members").select("player_id").eq("team_id", session.team_id);
      return {
        subject: `Schedule update: ${session.title}`,
        body: `Hi {{guardian_name}},\n\n${session.teams.name}'s "${session.title}" is now on ${formatDateTime(session.starts_at)} at ${session.location}.${extra}${signOff}`,
        player_ids: (members ?? []).map((m) => m.player_id as string),
        next_step: "Show this draft to the user. If they approve, call send_email with these player_ids, subject and body.",
      };
    }

    const body =
      purpose === "payment_reminder"
        ? `Hi {{guardian_name}},\n\nThis is a friendly reminder that the registration fee for {{player_first_name}} is still outstanding. You can pay online or speak to any coach at the next session.${extra}${signOff}`
        : `Hi {{guardian_name}},${extra || "\n\n(Write your message here.)"}${signOff}`;
    return {
      subject: purpose === "payment_reminder" ? "Registration fee reminder" : "Message from Courtside Basketball",
      body,
      player_ids,
      next_step: "Show this draft to the user. If they approve, call send_email with these player_ids, subject and body.",
    };
  },
});

// ---------------------------------------------------------------------------
// Write tools: the loop only queues these. execute() runs after approval.
// ---------------------------------------------------------------------------

const rescheduleSession = defineTool({
  name: "reschedule_session",
  description: "Request moving a session to a new time. Needs staff approval before it happens.",
  kind: "write",
  schema: z
    .object({
      session_id: z.uuid(),
      new_start: localDateTime,
      new_end: localDateTime,
      // No "reason" field: small models filled it with invented or redundant
      // text. The approval card shows exactly what will change instead.
    })
    .refine((a) => endsAfterStart(a.new_start, a.new_end), {
      message: "new_end must be after new_start",
      path: ["new_end"],
    }),
  async describe({ session_id, new_start }, { supabase }) {
    const { data } = await supabase.from("sessions").select("title, starts_at").eq("id", session_id).maybeSingle();
    if (!data) throw new Error("Session not found");
    return `Move "${data.title}" from ${formatDateTime(data.starts_at)} to ${formatDateTime(localToUtc(new_start))}`;
  },
  async execute({ session_id, new_start, new_end }, { supabase }) {
    const { data, error } = await supabase
      .from("sessions")
      .update({ starts_at: localToUtc(new_start).toISOString(), ends_at: localToUtc(new_end).toISOString() })
      .eq("id", session_id)
      .select("id, title, location, starts_at, ends_at, calendar_event_id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Session not found");
    const calendar = await syncSessionToCalendar(data);
    if (calendar.synced && calendar.eventId !== data.calendar_event_id) {
      await supabase.from("sessions").update({ calendar_event_id: calendar.eventId }).eq("id", session_id);
    }
    return { updated: true, title: data.title, calendar };
  },
});

const sendEmailTool = defineTool({
  name: "send_email",
  description:
    "Request sending an email to the guardians of the given players. Addresses are looked up on the server. Needs staff approval before it is sent.",
  kind: "write",
  schema: z.object({
    player_ids: playerIds,
    subject: z.string().trim().min(1).max(150),
    body: z.string().trim().min(1).max(5000),
  }),
  async describe({ player_ids, subject }, { supabase }) {
    const { data } = await supabase.from("players").select("first_name, last_name").in("id", player_ids);
    const names = ((data ?? []) as { first_name: string; last_name: string }[]).map(shortName);
    if (names.length === 0) throw new Error("None of those players exist");
    return `Email guardians of ${names.join(", ")}: "${subject}"`;
  },
  async execute({ player_ids, subject, body }, { supabase }) {
    const { data, error } = await supabase
      .from("players")
      .select("first_name, guardians(full_name, email)")
      .in("id", player_ids);
    fail(error);

    // One email per guardian, even if they have several kids in the list.
    const byGuardian = new Map<string, { name: string; kids: string[] }>();
    for (const p of (data ?? []) as unknown as { first_name: string; guardians: { full_name: string; email: string } }[]) {
      const g = byGuardian.get(p.guardians.email) ?? { name: p.guardians.full_name, kids: [] };
      g.kids.push(p.first_name);
      byGuardian.set(p.guardians.email, g);
    }

    const counts = { sent: 0, logged: 0, failed: 0 };
    for (const [email, g] of byGuardian) {
      const fill = (s: string) =>
        s.replaceAll("{{guardian_name}}", g.name.split(" ")[0]).replaceAll("{{player_first_name}}", g.kids.join(" and "));
      const result = await sendEmail(supabase, { to: email, subject: fill(subject), text: fill(body) });
      counts[result.status] += 1;
    }
    return counts;
  },
});

export const agentTools: AgentTool[] = [
  listTeams,
  listUnpaidPlayers,
  getTeamRoster,
  getAttendanceSummary,
  findSessions,
  draftParentEmail,
  rescheduleSession,
  sendEmailTool,
];

export function getTool(name: string): AgentTool | undefined {
  return agentTools.find((t) => t.name === name);
}
