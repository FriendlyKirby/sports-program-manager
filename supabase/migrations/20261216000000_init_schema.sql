-- Courtside: core schema for a youth basketball program.
-- Apply in the Supabase SQL editor (or `supabase db push` if you use the CLI).

create extension if not exists pgcrypto; -- gen_random_uuid()

-- Staff who may use the app. Having a Supabase Auth account is NOT enough:
-- a row here is what grants access (see RLS migration).
create table public.staff (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  created_at   timestamptz not null default now()
);

create table public.guardians (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null,
  email      text not null,          -- contact data: redacted from AI agent output
  phone      text,                   -- contact data: redacted from AI agent output
  created_at timestamptz not null default now()
);

-- Keep child data minimal. Two columns are SENSITIVE and must never leave the
-- server through the AI agent (see src/lib/agent/privacy.ts).
create table public.players (
  id            uuid primary key default gen_random_uuid(),
  guardian_id   uuid not null references public.guardians (id) on delete restrict,
  first_name    text not null,
  last_name     text not null,
  age_group     text not null,       -- e.g. 'U10'; used instead of exact age
  date_of_birth date,                -- SENSITIVE
  medical_notes text,                -- SENSITIVE (allergies, inhaler, etc.)
  created_at    timestamptz not null default now()
);
comment on column public.players.date_of_birth is 'SENSITIVE: child date of birth. Never expose to the AI agent.';
comment on column public.players.medical_notes is 'SENSITIVE: child medical notes. Never expose to the AI agent.';

create table public.teams (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  age_group  text not null,
  season     text not null,          -- e.g. 'Winter 2027'
  coach_name text,
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id       uuid not null references public.teams (id) on delete cascade,
  player_id     uuid not null references public.players (id) on delete cascade,
  jersey_number smallint check (jersey_number between 0 and 99),
  joined_at     timestamptz not null default now(),
  primary key (team_id, player_id)
);

create table public.sessions (
  id                uuid primary key default gen_random_uuid(),
  team_id           uuid not null references public.teams (id) on delete cascade,
  kind              text not null check (kind in ('practice', 'game')),
  title             text not null,
  starts_at         timestamptz not null,
  ends_at           timestamptz not null,
  location          text not null,
  status            text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  calendar_event_id text,            -- set when synced to Google Calendar
  created_at        timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index sessions_starts_at_idx on public.sessions (starts_at);

create table public.attendance (
  session_id  uuid not null references public.sessions (id) on delete cascade,
  player_id   uuid not null references public.players (id) on delete cascade,
  status      text not null check (status in ('present', 'absent', 'excused')),
  recorded_by uuid references auth.users (id),
  recorded_at timestamptz not null default now(),
  primary key (session_id, player_id)
);

create table public.payments (
  id                         uuid primary key default gen_random_uuid(),
  player_id                  uuid not null references public.players (id) on delete cascade,
  description                text not null,
  amount_cents               integer not null check (amount_cents > 0),
  currency                   text not null default 'cad',
  status                     text not null default 'unpaid' check (status in ('unpaid', 'paid', 'refunded')),
  stripe_checkout_session_id text unique,
  paid_at                    timestamptz,
  created_at                 timestamptz not null default now()
);
create index payments_status_idx on public.payments (status);

-- Stripe retries webhooks; remembering event ids makes handling idempotent.
create table public.stripe_events (
  event_id     text primary key,
  type         text not null,
  processed_at timestamptz not null default now()
);

-- Every email the app sends (or would send) is recorded here. With no
-- RESEND_API_KEY the row is the only output ("logged" status).
create table public.email_outbox (
  id                  uuid primary key default gen_random_uuid(),
  to_email            text not null,
  subject             text not null,
  body                text not null,
  provider            text not null check (provider in ('resend', 'log')),
  status              text not null check (status in ('sent', 'logged', 'failed')),
  provider_message_id text,
  error               text,
  created_at          timestamptz not null default now()
);

-- Write actions proposed by the AI agent wait here for a human decision.
create table public.agent_pending_actions (
  id           uuid primary key default gen_random_uuid(),
  tool_name    text not null,
  args         jsonb not null,
  summary      text not null,
  status       text not null default 'pending'
               check (status in ('pending', 'approved', 'rejected', 'executed', 'failed')),
  result       jsonb,
  requested_by uuid references auth.users (id),
  decided_by   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  decided_at   timestamptz
);
create index agent_pending_actions_status_idx on public.agent_pending_actions (status);

-- Audit log: one row per tool call the agent attempted.
create table public.agent_tool_calls (
  id          uuid primary key default gen_random_uuid(),
  tool_name   text not null,
  args        jsonb not null,
  outcome     text not null check (outcome in ('ok', 'error', 'queued_for_approval', 'blocked')),
  detail      text,
  duration_ms integer,
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now()
);
