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
