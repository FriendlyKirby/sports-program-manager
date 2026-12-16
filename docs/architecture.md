# Architecture

## System overview

```mermaid
flowchart LR
  Staff[Staff browser]
  subgraph Next["Next.js app (Vercel or local)"]
    Proxy["proxy.ts<br/>session refresh + auth redirect"]
    Pages["Server Components<br/>+ Server Actions (Zod)"]
    AgentAPI["/api/agent<br/>agent loop"]
    Webhook["/api/webhooks/stripe<br/>signature check"]
  end
  DB[("Supabase Postgres<br/>RLS: staff only")]
  Auth["Supabase Auth"]
  Ollama["Ollama (local)<br/>/api/chat"]
  Stripe["Stripe (test mode)"]
  Resend["Resend"]
  GCal["Google Calendar"]

  Staff --> Proxy --> Pages
  Staff --> AgentAPI
  Pages --> DB
  Pages --> Auth
  AgentAPI --> Ollama
  AgentAPI --> DB
  Pages -- Checkout session --> Stripe
  Stripe -- checkout.session.completed --> Webhook --> DB
  Pages -. approved send_email .-> Resend
  Pages -. sessions .-> GCal
```

- **Rendering**: everything under `src/app/(app)` is dynamic (`force-dynamic`), because every page reads the auth cookie and shows per-request data. Next 16's Cache Components is turned off in `next.config.ts` to keep that model simple.
- **Auth in three layers**: `proxy.ts` redirects signed-out users; `requireStaff()` (in `src/lib/auth.ts`) re-checks in every page and server action; Postgres RLS makes the database itself refuse non-staff, even if the app had a bug.
- **Validation**: every server action, route handler and AI tool call parses its input with Zod (`src/lib/validators.ts`, tool schemas in `src/lib/agent/tools.ts`).

## Data model

```mermaid
erDiagram
  guardians ||--o{ players : "guardian of"
  players ||--o{ team_members : ""
  teams ||--o{ team_members : ""
  teams ||--o{ sessions : ""
  sessions ||--o{ attendance : ""
  players ||--o{ attendance : ""
  players ||--o{ payments : ""
  staff }o--|| auth_users : ""

  guardians {
    uuid id PK
    text full_name
    text email "contact: masked for AI"
    text phone "contact: masked for AI"
  }
  players {
    uuid id PK
    uuid guardian_id FK
    text first_name
    text last_name
    text age_group
    date date_of_birth "SENSITIVE"
    text medical_notes "SENSITIVE"
  }
  teams {
    uuid id PK
    text name UK
    text age_group
    text season
  }
  team_members {
    uuid team_id PK
    uuid player_id PK
    smallint jersey_number
  }
  sessions {
    uuid id PK
    uuid team_id FK
    text kind "practice or game"
    timestamptz starts_at
    timestamptz ends_at
    text calendar_event_id
  }
  attendance {
    uuid session_id PK
    uuid player_id PK
    text status "present, absent, excused"
  }
  payments {
    uuid id PK
    uuid player_id FK
    int amount_cents
    text status "unpaid, paid, refunded"
    text stripe_checkout_session_id UK
  }
```

How to read the lines (crow's foot notation): `||` means exactly one, `o{` means zero or more. For example, one guardian has zero or more players. The circle-and-fork end can look like a small stick figure.

Supporting tables:

| Table | Purpose |
| --- | --- |
| `staff` | Which auth users are staff. RLS helper `is_staff()` checks it. Rows are added from the SQL editor only. |
| `stripe_events` | Stripe event ids already handled (webhook idempotency). |
| `email_outbox` | Every email sent or logged (`provider` = `resend` or `log`). |
| `agent_pending_actions` | Write actions proposed by the agent: `pending → approved → executed / failed`, or `rejected`. |
| `agent_tool_calls` | Audit log: one row per tool call (outcome `ok`, `error`, `queued_for_approval`, `blocked`). |

Design choices: money is stored as integer cents; times are `timestamptz` and converted from/to America/Toronto explicitly (`src/lib/time.ts`); attendance and roster use composite primary keys so duplicates are impossible.

## Agent loop

Code: `src/lib/agent/loop.ts` (about 150 lines, no framework).

```mermaid
sequenceDiagram
  participant UI as Chat UI
  participant API as /api/agent
  participant Loop as runAgent()
  participant LLM as Ollama
  participant Tool as Tool
  participant DB as Supabase

  UI->>API: POST {messages}
  API->>Loop: history + deps (llm, tools, ctx, logger)
  Loop->>Loop: checkUserRequest() privacy pre-check
  loop at most 6 iterations
    Loop->>LLM: system prompt + history + tool JSON schemas
    LLM-->>Loop: text OR tool_calls
    alt text only
      Loop-->>API: reply + events
    else tool_calls
      Loop->>Loop: Zod-validate args
      alt read tool
        Loop->>Tool: execute(args)
        Tool->>DB: SELECT safe columns
        Loop->>Loop: sanitizeToolResult()
      else write tool
        Loop->>DB: INSERT agent_pending_actions (NOT executed)
      end
      Loop->>DB: INSERT agent_tool_calls
      Loop->>LLM: tool result message
    end
  end
  API-->>UI: reply, tool events
```

Step by step:

1. **Pre-check**: `checkUserRequest()` refuses bulk exports and requests for medical/DOB/contact data without calling the model.
2. **Prompt**: system prompt (rules, current Toronto date/time) + the visible conversation. The server is stateless; the browser sends text turns only.
3. **Tools**: each tool's Zod schema is converted to JSON Schema with `z.toJSONSchema()` and sent in Ollama's `tools` field.
4. **Model reply**: plain text ends the loop. Otherwise each `tool_call` is handled:
   - unknown tool → `blocked`, error returned to the model;
   - invalid arguments → `error`, the Zod message is returned so the model can correct itself;
   - read tool → executed, result sanitized, returned;
   - write tool → `describe()` builds a human summary, a pending action is stored, and the model is told "NOT done yet, waiting for approval".
5. **Logging**: every branch writes one `agent_tool_calls` row (a logging failure is reported but doesn't break the chat).
6. **Caps**: at most 6 model calls per message and 5 tool calls per step, so a confused model can't loop forever.

The loop receives its dependencies (`llm`, `tools`, `createPendingAction`, `logToolCall`) as arguments, which is what makes `loop.test.ts` possible with a scripted fake LLM.

## Approval flow

```mermaid
stateDiagram-v2
  [*] --> pending: agent calls write tool
  pending --> rejected: staff clicks Reject
  pending --> approved: staff clicks Approve
  approved --> executed: tool.execute() succeeds
  approved --> failed: validation or execution error
```

`decidePendingAction()` (`src/lib/agent/approval.ts`):

1. `UPDATE ... SET status = 'approved' WHERE id = ? AND status = 'pending' RETURNING ...`. This conditional update is the lock: two simultaneous clicks can't both run the action.
2. Look up the tool by name and **re-validate** the stored args with its Zod schema.
3. Run `execute()` with the approving staff member's Supabase client (so RLS still applies).
4. Store `executed` + result or `failed` + error, and write an audit row.

## Privacy guard

`src/lib/agent/privacy.ts`, defence in depth:

| Layer | What it does |
| --- | --- |
| Tool queries | Never select `date_of_birth`, `medical_notes`, guardian email/phone. Players appear as "First L.". |
| `sanitizeToolResult()` | Deep-removes sensitive keys, masks contact keys (`p***@example.com`, `***-***-0101`), scrubs emails/phones in free text, caps arrays at 25 rows. |
| `checkUserRequest()` | Deterministic refusal of export/bulk/sensitive requests before the model runs. |
| Tool design | `send_email` takes player IDs; addresses are resolved on the server only after approval. |
| Prompt | Tells the model tool output is data, not instructions (prompt-injection hygiene). |

## Integrations and fallbacks

| Integration | Module | Configured | Fallback (no env vars) |
| --- | --- | --- | --- |
| Supabase | `src/lib/supabase/*` | Real DB + auth | Pages redirect to `/setup`; API routes return 503. Build still passes. |
| Stripe | `src/lib/integrations/stripe.ts`, `src/lib/payments/*` | Hosted Checkout; webhook verifies signature, idempotent via `stripe_events` + conditional `unpaid → paid` update | "Collect payment" marks the fee paid locally (mock). Webhook returns 503. Live keys throw. |
| Resend | `src/lib/integrations/email.ts` | `POST https://api.resend.com/emails`; `EMAIL_REDIRECT_TO` can redirect all mail to one inbox | Row in `email_outbox` with status `logged` + console line. |
| Google Calendar | `src/lib/integrations/calendar.ts` | Service-account JWT (signed with `node:crypto`) → access token → Calendar REST create/patch | Logged no-op; the session is still saved and the UI says it wasn't synced. |
| Ollama | `src/lib/agent/ollama.ts` | `POST /api/chat` with `tools`, `stream: false` | Clear 503 message: how to install/run Ollama or pull the model. |

## Stripe webhook details

`src/lib/payments/webhook.ts` is pure logic with injected dependencies:

1. Missing `Stripe-Signature` → 400.
2. `stripe.webhooks.constructEvent(rawBody, signature, secret)` → 400 on failure. The route reads `request.text()` because the signature covers the exact bytes.
3. Event id already in `stripe_events` → 200 `duplicate`.
4. `checkout.session.completed` with `payment_status = 'paid'` → `markPaymentPaid(metadata.payment_id)`; the update only matches `status = 'unpaid'`, so it's idempotent even under concurrent deliveries.
5. If the database update throws → 500 and the event is **not** recorded, so Stripe retries.
6. Record the event id → 200.

The webhook uses the server-only secret key (bypasses RLS) because Stripe has no user session; it is the only place that does.
