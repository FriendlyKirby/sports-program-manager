-- One-paste setup for the Supabase SQL Editor.
-- Create your login first (Authentication > Users > Add user, auto-confirm),
-- then run this whole file once. Generated from supabase/migrations + seed.sql.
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


-- Row-level security: only signed-in users who are listed in public.staff can
-- read or write anything. Anonymous users (and authenticated non-staff) see
-- nothing, even if they call the Supabase REST API directly with the public key.

-- SECURITY DEFINER lets the function read public.staff without itself being
-- blocked by RLS; search_path is pinned so it can't be hijacked.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()));
$$;

revoke execute on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

-- Enable RLS and add one "staff can do everything" policy per table.
do $$
declare
  t text;
begin
  foreach t in array array[
    'guardians', 'players', 'teams', 'team_members', 'sessions', 'attendance',
    'payments', 'stripe_events', 'email_outbox', 'agent_pending_actions', 'agent_tool_calls'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "staff full access" on public.%I for all to authenticated
         using ((select public.is_staff())) with check ((select public.is_staff()))',
      t
    );
  end loop;
end
$$;

-- Staff can see the staff list but can't promote themselves or others from the
-- app: add staff rows from the SQL editor (see README).
alter table public.staff enable row level security;
create policy "staff can read staff" on public.staff
  for select to authenticated using ((select public.is_staff()));

-- Table privileges. RLS above decides WHICH rows; these grants decide whether
-- the role may touch the table at all. Anonymous visitors get nothing.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
revoke all on all tables in schema public from anon;

-- Note: the Stripe webhook runs without a user session, so it uses the
-- server-only secret key, which bypasses RLS by design.


-- Fictional demo data. Every name, email and phone number below is made up.
-- Run AFTER both migrations. Session dates are relative to "today" so the
-- dashboard always has upcoming and past sessions.

insert into public.guardians (id, full_name, email, phone) values
  ('11111111-0000-4000-8000-000000000001', 'Priya Sharma',    'priya.sharma@example.com',    '905-555-0101'),
  ('11111111-0000-4000-8000-000000000002', 'Marcus Bell',     'marcus.bell@example.com',     '905-555-0102'),
  ('11111111-0000-4000-8000-000000000003', 'Elena Rossi',     'elena.rossi@example.com',     '905-555-0103'),
  ('11111111-0000-4000-8000-000000000004', 'Daniel Okafor',   'daniel.okafor@example.com',   '905-555-0104'),
  ('11111111-0000-4000-8000-000000000005', 'Mei Chen',        'mei.chen@example.com',        '905-555-0105'),
  ('11111111-0000-4000-8000-000000000006', 'Omar Haddad',     'omar.haddad@example.com',     '905-555-0106'),
  ('11111111-0000-4000-8000-000000000007', 'Sofia Alvarez',   'sofia.alvarez@example.com',   '905-555-0107'),
  ('11111111-0000-4000-8000-000000000008', 'Liam Murphy',     'liam.murphy@example.com',     '905-555-0108');

insert into public.players (id, guardian_id, first_name, last_name, age_group, date_of_birth, medical_notes) values
  ('22222222-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Arjun',  'Sharma',  'U10', '2017-03-14', null),
  ('22222222-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000002', 'Jaylen', 'Bell',    'U10', '2017-07-02', 'Asthma - carries inhaler'),
  ('22222222-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000003', 'Luca',   'Rossi',   'U10', '2016-11-21', null),
  ('22222222-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000004', 'Ada',    'Okafor',  'U10', '2017-01-30', 'Peanut allergy - EpiPen in bag'),
  ('22222222-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000005', 'Kevin',  'Chen',    'U12', '2015-05-09', null),
  ('22222222-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000006', 'Yusuf',  'Haddad',  'U12', '2015-09-17', null),
  ('22222222-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000007', 'Isabel', 'Alvarez', 'U12', '2014-12-03', null),
  ('22222222-0000-4000-8000-000000000008', '11111111-0000-4000-8000-000000000008', 'Finn',   'Murphy',  'U12', '2015-02-25', 'Wears glasses'),
  ('22222222-0000-4000-8000-000000000009', '11111111-0000-4000-8000-000000000005', 'Grace',  'Chen',    'U14', '2013-04-11', null),
  ('22222222-0000-4000-8000-000000000010', '11111111-0000-4000-8000-000000000003', 'Marco',  'Rossi',   'U14', '2012-08-19', null),
  ('22222222-0000-4000-8000-000000000011', '11111111-0000-4000-8000-000000000006', 'Layla',  'Haddad',  'U14', '2013-06-06', null),
  ('22222222-0000-4000-8000-000000000012', '11111111-0000-4000-8000-000000000002', 'Tre',    'Bell',    'U14', '2012-10-28', null);

insert into public.teams (id, name, age_group, season, coach_name) values
  ('33333333-0000-4000-8000-000000000001', 'U10 Hawks',   'U10', 'Winter 2027', 'Coach Taylor'),
  ('33333333-0000-4000-8000-000000000002', 'U12 Falcons', 'U12', 'Winter 2027', 'Coach Singh'),
  ('33333333-0000-4000-8000-000000000003', 'U14 Comets',  'U14', 'Winter 2027', 'Coach Moreau');

insert into public.team_members (team_id, player_id, jersey_number) values
  ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 4),
  ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 7),
  ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000003', 11),
  ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000004', 23),
  ('33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000005', 3),
  ('33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000006', 8),
  ('33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000007', 12),
  ('33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000008', 30),
  ('33333333-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000009', 5),
  ('33333333-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000010', 10),
  ('33333333-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000011', 14),
  ('33333333-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000012', 21);

-- Helper: local Mississauga time -> timestamptz.
-- (current_date + N + time 'HH:MM') builds a local timestamp; "at time zone"
-- interprets it as America/Toronto wall-clock time.
insert into public.sessions (id, team_id, kind, title, starts_at, ends_at, location) values
  -- past (for attendance history)
  ('44444444-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000001', 'practice', 'Hawks practice',
     (current_date - 7 + time '18:00') at time zone 'America/Toronto', (current_date - 7 + time '19:00') at time zone 'America/Toronto', 'Westside Community Gym - Court 1'),
  ('44444444-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000002', 'practice', 'Falcons practice',
     (current_date - 6 + time '18:30') at time zone 'America/Toronto', (current_date - 6 + time '20:00') at time zone 'America/Toronto', 'Lakeview Rec Centre - Court 2'),
  ('44444444-0000-4000-8000-000000000003', '33333333-0000-4000-8000-000000000003', 'game', 'Comets vs. Northfield',
     (current_date - 3 + time '10:00') at time zone 'America/Toronto', (current_date - 3 + time '11:30') at time zone 'America/Toronto', 'Lakeview Rec Centre - Court 1'),
  -- upcoming
  ('44444444-0000-4000-8000-000000000004', '33333333-0000-4000-8000-000000000001', 'practice', 'Hawks practice',
     (current_date + 1 + time '18:00') at time zone 'America/Toronto', (current_date + 1 + time '19:00') at time zone 'America/Toronto', 'Westside Community Gym - Court 1'),
  ('44444444-0000-4000-8000-000000000005', '33333333-0000-4000-8000-000000000002', 'game', 'Falcons vs. Riverside',
     (current_date + 3 + time '11:00') at time zone 'America/Toronto', (current_date + 3 + time '12:30') at time zone 'America/Toronto', 'Lakeview Rec Centre - Court 1'),
  ('44444444-0000-4000-8000-000000000006', '33333333-0000-4000-8000-000000000003', 'practice', 'Comets practice',
     (current_date + 4 + time '19:00') at time zone 'America/Toronto', (current_date + 4 + time '20:30') at time zone 'America/Toronto', 'Westside Community Gym - Court 2');

insert into public.attendance (session_id, player_id, status) values
  ('44444444-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'present'),
  ('44444444-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'present'),
  ('44444444-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000003', 'absent'),
  ('44444444-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000004', 'present'),
  ('44444444-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000005', 'present'),
  ('44444444-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000006', 'excused'),
  ('44444444-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000007', 'present'),
  ('44444444-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000008', 'absent'),
  ('44444444-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000009', 'present'),
  ('44444444-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000010', 'present'),
  ('44444444-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000011', 'present'),
  ('44444444-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000012', 'absent');

insert into public.payments (player_id, description, amount_cents, status, paid_at) values
  ('22222222-0000-4000-8000-000000000001', 'Winter 2027 registration', 18500, 'paid',   now() - interval '20 days'),
  ('22222222-0000-4000-8000-000000000002', 'Winter 2027 registration', 18500, 'unpaid', null),
  ('22222222-0000-4000-8000-000000000003', 'Winter 2027 registration', 18500, 'paid',   now() - interval '18 days'),
  ('22222222-0000-4000-8000-000000000004', 'Winter 2027 registration', 18500, 'unpaid', null),
  ('22222222-0000-4000-8000-000000000005', 'Winter 2027 registration', 21000, 'paid',   now() - interval '15 days'),
  ('22222222-0000-4000-8000-000000000006', 'Winter 2027 registration', 21000, 'unpaid', null),
  ('22222222-0000-4000-8000-000000000007', 'Winter 2027 registration', 21000, 'paid',   now() - interval '14 days'),
  ('22222222-0000-4000-8000-000000000008', 'Winter 2027 registration', 21000, 'refunded', null),
  ('22222222-0000-4000-8000-000000000009', 'Winter 2027 registration', 23500, 'paid',   now() - interval '12 days'),
  ('22222222-0000-4000-8000-000000000010', 'Winter 2027 registration', 23500, 'unpaid', null),
  ('22222222-0000-4000-8000-000000000011', 'Winter 2027 registration', 23500, 'paid',   now() - interval '10 days'),
  ('22222222-0000-4000-8000-000000000012', 'Winter 2027 registration', 23500, 'paid',   now() - interval '9 days');

-- Make every existing login a staff member (demo project: just you).
insert into public.staff (user_id, display_name)
select id, 'Coach Demo' from auth.users
on conflict (user_id) do nothing;

