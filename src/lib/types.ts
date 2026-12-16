// Row shapes used by the UI. They mirror supabase/migrations/*.sql.
// (A next step would be generating these with `supabase gen types`.)

export type PaymentStatus = "unpaid" | "paid" | "refunded";
export type SessionKind = "practice" | "game";
export type AttendanceStatus = "present" | "absent" | "excused";
export type PendingActionStatus = "pending" | "approved" | "rejected" | "executed" | "failed";

export interface Guardian {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
}

export interface Player {
  id: string;
  guardian_id: string;
  first_name: string;
  last_name: string;
  age_group: string;
  date_of_birth: string | null; // SENSITIVE
  medical_notes: string | null; // SENSITIVE
}

export interface Team {
  id: string;
  name: string;
  age_group: string;
  season: string;
  coach_name: string | null;
}

export interface Session {
  id: string;
  team_id: string;
  kind: SessionKind;
  title: string;
  starts_at: string;
  ends_at: string;
  location: string;
  status: "scheduled" | "cancelled";
  calendar_event_id: string | null;
}

export interface Payment {
  id: string;
  player_id: string;
  description: string;
  amount_cents: number;
  currency: string;
  status: PaymentStatus;
  stripe_checkout_session_id: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface PendingAction {
  id: string;
  tool_name: string;
  args: Record<string, unknown>;
  summary: string;
  status: PendingActionStatus;
  result: unknown;
  created_at: string;
  decided_at: string | null;
}

export interface ToolCallLog {
  id: string;
  tool_name: string;
  args: Record<string, unknown>;
  outcome: "ok" | "error" | "queued_for_approval" | "blocked";
  detail: string | null;
  duration_ms: number | null;
  created_at: string;
}

/** Return shape shared by every form server action (used with useActionState). */
export interface FormState {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

export const initialFormState: FormState = { ok: false };
