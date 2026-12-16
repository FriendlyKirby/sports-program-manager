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
