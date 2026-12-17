# Courtside

A program manager for youth basketball staff, with an **AI operations assistant** that can look things up, draft parent emails and propose schedule changes, while every action that changes data or contacts a family **waits for a staff member to approve it**.

Built with Next.js (App Router) + TypeScript, Supabase (Postgres, Auth, row-level security), Stripe (test mode), Resend, Google Calendar and a local Ollama model. Every integration is optional: without its keys the app falls back to a safe mock, so it runs with zero paid accounts.

> All data in this repo is fictional.

## Screenshots

**AI assistant:** the agent looked up the session with `find_sessions`, then queued the move for approval. Every tool call is in the audit log.

![AI assistant with a pending approval and the tool-call audit log](docs/screenshots/agent.png)

**Dashboard** and **Sessions**:

![Dashboard with unpaid registrations, attendance rate and upcoming sessions](docs/screenshots/dashboard.png)

![Sessions list with the new-session form](docs/screenshots/sessions.png)

## Features

- **Dashboard**: unpaid registrations and amount outstanding, attendance rate (last 30 days), this week's sessions, actions awaiting approval.
- **Players**: create/edit/delete players with their guardian. Sensitive child fields (date of birth, medical notes) are optional, visually marked, never listed, and never available to the AI.
- **Teams & rosters**: create teams, add/remove players with jersey numbers.
- **Sessions & attendance**: schedule practices/games (Mississauga time, DST-safe), take attendance with accessible radio groups, optional Google Calendar sync.
- **Payments**: record fees, collect them with Stripe Checkout (test mode). A signed, idempotent webhook marks them paid.
- **AI assistant** (`/agent`):
  - Hand-written tool-calling loop over Ollama's `/api/chat` (no agent framework).
  - Read tools: `list_teams`, `list_unpaid_players`, `get_team_roster`, `get_attendance_summary`, `find_sessions`, `draft_parent_email`.
  - Write tools: `reschedule_session`, `send_email`. These only create a **pending action** that staff approve or reject in the UI.
  - Zod-validated tool arguments, a privacy guard, a capped number of iterations, and an audit log of every tool call.
- **Security**: Supabase email/password auth, a `proxy.ts` gate plus a server-side `requireStaff()` check, and Postgres RLS so only listed staff can read or write anything.
- **Accessibility**: labelled inputs, `aria-invalid` + `aria-describedby` errors, live regions for results, fieldsets/legends, a skip link, visible focus styles.

## Tech stack

| Concern | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Components, Server Actions), React 19 |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS 4 |
| Database / auth | Supabase (`@supabase/ssr`, `@supabase/supabase-js`), RLS |
| Validation | Zod 4 (forms, route bodies, AI tool arguments) |
| Payments | Stripe Checkout, test mode only |
| Email | Resend REST API (free tier) |
| Calendar | Google Calendar REST API with a service account |
| AI | Ollama running locally (default model `qwen2.5:7b`) |
| Tests | Vitest |

## Project layout

```
src/
  proxy.ts                    # Next 16 "middleware": session refresh + redirect to /login
  app/
    login/, setup/            # public pages
    (app)/                    # signed-in pages: dashboard, players, teams, sessions, payments, agent
    api/agent/route.ts        # chat endpoint -> agent loop
    api/webhooks/stripe/      # Stripe webhook (signature verified)
  components/                 # small UI + accessible form controls
  lib/
    agent/                    # loop, tools, privacy guard, Ollama client, approval flow
    integrations/             # stripe.ts, email.ts, calendar.ts (each with a fallback)
    payments/                 # webhook logic (pure) + Supabase-backed helpers
    supabase/                 # server, admin and proxy clients
    auth.ts                   # requireStaff() data-access guard
    validators.ts, time.ts, env.ts, types.ts
supabase/
  migrations/                 # schema + RLS
  seed.sql                    # fictional demo data
docs/architecture.md          # diagrams, data model, agent loop, approval flow
```

## Getting started

Requirements: Node.js 20.9+ and npm.

```bash
npm install
cp .env.example .env.local   # then fill in values (see below)
npm run dev                  # http://localhost:3000
```

Without any env vars the app still builds and starts; it shows a setup page until Supabase is configured.

### 1. Supabase (free)

1. Create a project at [supabase.com](https://supabase.com) (free plan).
2. Open **SQL Editor** and run, in order:
   1. `supabase/migrations/20261216000000_init_schema.sql`
   2. `supabase/migrations/20261216000100_row_level_security.sql`
   3. `supabase/seed.sql` (optional demo data)

   Shortcut: create your login first (step 4), then run `supabase/setup-all.sql` once. It contains all three files and also makes every existing login a staff member (step 5).
3. **Project Settings → API Keys**: copy the Project URL (the base URL, `https://<project-ref>.supabase.co`, without `/rest/v1/`) and the publishable key into `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Copy the secret key into `SUPABASE_SECRET_KEY` (only needed for the Stripe webhook).
4. **Authentication → Users → Add user**: create a staff login (email + password, tick "Auto confirm").
5. Give that user staff access (signing up alone grants nothing) by running this in the SQL editor:

   ```sql
   insert into public.staff (user_id, display_name)
   select id, 'Coach Demo' from auth.users where email = 'you@example.com';
   ```

6. Restart `npm run dev` and sign in.

### 2. AI assistant with Ollama (free, local)

1. Install Ollama from [ollama.com/download](https://ollama.com/download) (Windows/macOS/Linux).
2. Pull a model that supports tool calling:

   ```bash
   ollama pull qwen2.5:7b      # about 4.7 GB; needs roughly 8 GB of RAM
   # smaller alternative: ollama pull qwen2.5:3b, then set OLLAMA_MODEL=qwen2.5:3b
   ```

3. Make sure Ollama is running (the desktop app starts it; or run `ollama serve`).
4. Open `/agent`. If Ollama isn't reachable, the page tells you exactly what to do.

Try: "Who still hasn't paid?", "How has U10 Hawks attendance been this month?", "Draft a payment reminder for the unpaid U14 Comets families, then send it", "Move the next Hawks practice one hour later". Approve or reject the resulting actions in the right-hand panel.

> The assistant runs on your machine, so it works with `npm run dev` locally. A Vercel deployment can't reach `localhost:11434`; see "Deploy" below.

### 3. Stripe test mode (optional)

Without keys, "Collect payment" uses a mock checkout that marks the fee paid immediately.

1. Create a free Stripe account and stay in **Test mode**. Copy the `sk_test_...` key into `STRIPE_SECRET_KEY`. (Live keys are refused by the app.)
2. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli) and run:

   ```bash
   stripe login
   stripe listen --forward-to localhost:3000/api/webhooks/stripe
   ```

   Copy the printed `whsec_...` into `STRIPE_WEBHOOK_SECRET` and restart the dev server.
3. On **Payments**, click "Collect payment" and pay with test card `4242 4242 4242 4242`, any future date, any CVC. The webhook marks the fee paid. Replaying it (`stripe events resend <evt_id>`) is a no-op thanks to idempotency.

### 4. Resend email (optional)

Without a key, emails are written to the `email_outbox` table and the server console.

1. Create a free Resend account and an API key; set `RESEND_API_KEY`.
2. Set `EMAIL_REDIRECT_TO` to your own address. The seed data uses fictional `example.com` addresses, and Resend's test sender (`onboarding@resend.dev`) can only deliver to your own inbox anyway.
3. Optional: set `EMAIL_FROM` to send from your own verified domain. It defaults to `Courtside <onboarding@resend.dev>`.

### 5. Google Calendar (optional)

Without these variables, calendar sync is a logged no-op.

1. In Google Cloud Console, create a project, enable the **Google Calendar API**, create a **service account** and download a JSON key.
2. In Google Calendar, share the calendar with the service account's email ("Make changes to events") and copy the **Calendar ID** from its settings.
3. Set `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` (the `private_key` field, keeping the `\n` sequences) and `GOOGLE_CALENDAR_ID`.

New sessions, and sessions moved by an approved `reschedule_session`, are then created/updated on that calendar.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run lint` | ESLint (Next.js config) |
| `npm run typecheck` | Generates Next route types, then `tsc --noEmit` |
| `npm test` | Vitest unit tests |
| `npm run build` | Production build (works with no env vars) |

CI (`.github/workflows/ci.yml`) runs all four checks on every push and pull request.

## Deploy to Vercel (Hobby, free)

1. Push the repo to GitHub and import it in Vercel.
2. Add the env vars from `.env.example` in **Project Settings → Environment Variables**. Set `NEXT_PUBLIC_APP_URL` to your Vercel URL.
3. For Stripe, add a webhook endpoint in the Stripe dashboard (test mode) pointing to `https://<your-app>.vercel.app/api/webhooks/stripe` with the `checkout.session.completed` event, and use its signing secret as `STRIPE_WEBHOOK_SECRET`.
4. The AI assistant needs an Ollama server the deployment can reach. Locally that's `localhost`; for a public demo, either record a short video of the local flow or point `OLLAMA_BASE_URL` at an Ollama instance you host. The rest of the app works without it, and `/agent` shows a clear "can't reach Ollama" message.

## Privacy notes

- Child data is minimal: name, age group, guardian. Date of birth and medical notes are optional and marked **SENSITIVE** in the schema.
- The AI never receives sensitive fields or contact details: tools select safe columns only, all results pass through `sanitizeToolResult()`, and players appear as "Ada O.".
- Emails are addressed on the server at send time; the model only passes player IDs.
- Bulk-export and sensitive-data requests are refused before the model is called.

See [`docs/architecture.md`](docs/architecture.md) for the full design.
