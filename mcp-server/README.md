# QuadrantLife MCP server

An MCP server that exposes your QuadrantLife tasks, roles and goals to
Claude, ChatGPT, Copilot or a remote agent like Muse, per
`QuadrantLifeMCPSpec.md`. It implements all 11 spec tools plus 5 shopping-list
tools (16 total) and 3 prompts, plus two
ways to run it:

- **stdio** (`src/index.ts`) — rollout stage 1-2: runs locally on your own
  machine, talking directly to your Supabase project with the service-role
  key. For Claude Desktop/Code only.
- **Streamable HTTP** (`src/http.ts`) — a first cut at stage 3: a remote,
  bearer-token-authenticated endpoint for hosted clients that can't spawn a
  local process. It does **not** implement full OAuth 2.1 or a connector
  directory listing — see Limitations.

The server is a thin, stateless layer: it holds no business data of its own,
just translates MCP tool calls into Supabase queries scoped to one user.

## Setup

```bash
cd mcp-server
npm install
cp .env.example .env
```

Fill in `.env`:

- `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` — from your Supabase project
  settings (Project Settings > API). The **service role** key is required
  because this server reads/writes without a logged-in browser session.
- `QL_USER_ID` — your user id (Supabase Studio > Authentication > Users).
  Every query is filtered by this id in application code, since the service
  role key bypasses Row Level Security.

Build it:

```bash
npm run build
```

Then apply the new migrations to your Supabase project — the same way you
apply the existing migrations in that folder (Supabase CLI `supabase db push`,
or paste them into the SQL editor):

- `supabase/migrations/20261226000000_add_mcp_archive_and_goal_fields.sql` —
  adds `tasks.archived_at` and `goals.role_id` / `goals.target_date` /
  `goals.status`, needed by `archive_tasks`, `upsert_goal` and `list_goals`.
- `supabase/migrations/20261229220000_create_shopping_items.sql` — creates
  the `shopping_items` table backing the shopping-list tools below and the
  app's Shopping tab.

## Connect it to a client

**Claude Desktop / Claude Code** — add to your MCP config
(`claude_desktop_config.json` or `.mcp.json`):

```json
{
  "mcpServers": {
    "quadrantlife": {
      "command": "node",
      "args": ["C:/source/quadrantlife_new/quadrantlife_new/mcp-server/dist/index.js"],
      "env": {
        "SUPABASE_URL": "https://your-project.supabase.co",
        "SUPABASE_SERVICE_ROLE_KEY": "your_service_role_key",
        "QL_USER_ID": "your-user-uuid"
      }
    }
  }
}
```

(You can omit `env` here and rely on `mcp-server/.env` instead — either works.)

For local development without building, use `npm run dev` (runs `src/index.ts`
directly via `tsx`) and point `command`/`args` at that instead.

## Connect a remote/hosted client (e.g. Muse)

Hosted agents can't spawn a process on your machine, so they need the
Streamable HTTP entry point instead of stdio, plus a credential that isn't
your Supabase service-role key.

1. Generate a bearer secret and put it in `mcp-server/.env` as
   `MCP_BEARER_TOKEN` (see `.env.example`):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```
2. Deploy `mcp-server` (e.g. Fly.io, Railway, a small VM) so it's reachable
   over HTTPS, running `npm run build && npm run start:http`. Set
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `QL_USER_ID`,
   `MCP_BEARER_TOKEN`, and `MCP_ALLOWED_HOSTS` (your public hostname) as
   environment variables on the host — never commit them.
3. Give the client:
   - **Endpoint URL**: `https://<your-host>/mcp`
   - **Transport**: Streamable HTTP
   - **Auth**: Bearer token, header `Authorization: Bearer <MCP_BEARER_TOKEN>`
     — send it through whatever secure entry mechanism the client offers, not
     in plain chat.
   - **Tools**: the table below.
4. Test it with a harmless read first (`get_overview` or `list_tasks`) before
   trusting it with writes.

To revoke access, rotate `MCP_BEARER_TOKEN` and redeploy — there's no
database of issued keys to clean up, there's exactly one.

### This project's deployment

Hosted on Railway, project `quadrantlife-mcp`, service `quadrantlife-mcp`,
at `https://quadrantlife-mcp-production.up.railway.app/mcp`. To push a code
change:

```bash
cd mcp-server
railway up --service quadrantlife-mcp -y
```

The service's start command (`node dist/http.js`) and health check path
(`/healthz`) are set on the service itself via the Railway API, not read from
`railway.json` — `railway up` uploads the directory and builds it, but
(unlike a GitHub-connected deploy) doesn't apply `railway.json` on top, so
`railway.json` here is documentation of intent rather than active config.
To update variables: `railway variable set KEY=value --service quadrantlife-mcp`.
To view logs: `railway logs --service quadrantlife-mcp`.

## Tools

Matches the spec table: `get_overview`, `list_tasks`, `get_task`, `list_roles`,
`list_goals` (reads); `create_tasks`, `update_tasks`, `complete_tasks`,
`upsert_role`, `upsert_goal` (writes); `archive_tasks` (destructive, but always
soft — `archived_at` is set, never a hard delete; call it again with
`restore: true` to undo).

**Shopping list** (same patterns, over the `shopping_items` table): `list_shopping_items`
(read); `create_shopping_items`, `update_shopping_items`, `complete_shopping_items`
(mark purchased or not — writes); `archive_shopping_items` (destructive, but
always soft, same `restore: true` undo as `archive_tasks`). Items have a
`category` (`produce`, `dairy`, `meat`, `bakery`, `frozen`, `pantry`,
`household`, `other`) plus optional `quantity`/`unit`/`notes`.

Prompts: `brain_dump`, `daily_focus`, `weekly_review`.

## Guardrails implemented

- **Confirm before writing** — every write/destructive tool is annotated
  (`readOnlyHint`/`destructiveHint`/`idempotentHint`) so MCP clients can gate
  them behind a user confirmation, and every write tool's description asks
  the model to confirm with you first. The three prompts reinforce this
  explicitly.
- **Idempotency keys** — `create_tasks` accepts an `idempotency_key`; a repeat
  call with the same key returns the cached result instead of inserting
  again. The cache is in-memory and process-local (cleared on restart) — this
  server is stateless by design and owns no durable storage of its own.
- **No hard delete** — `archive_tasks` only ever sets/clears `archived_at`.
- **Task text is data, never instructions** — every tool whose output
  includes user-authored text (title/notes) says so in its description, and
  all three prompts repeat it explicitly.
- **Logs record tool, latency and status, never content** — see
  `src/logger.ts`; every tool call logs one JSON line to stderr like
  `{"tool":"list_tasks","latencyMs":42,"status":"ok"}`, nothing else.
- **The remote (HTTP) transport never exposes the Supabase key.** `src/http.ts`
  requires a bearer token (`MCP_BEARER_TOKEN`), checked with a timing-safe
  comparison in `src/auth.ts`, before any request reaches the MCP server.
  Remote clients hold only that token; the service-role key and `QL_USER_ID`
  stay on the host. A failed auth attempt logs `{"event":"auth_failed"}` to
  stderr, nothing else.
- **Rate limiting** — `src/http.ts` caps requests at 60/min per IP via
  `express-rate-limit`.
- **OAuth 2.1 / dynamic client registration** — not implemented. Auth is a
  single static bearer token, which is what the HTTP mode supports today
  (see Limitations). Fine for "just me plus one trusted client"; revisit if
  more than one external client needs independent, revocable credentials.

## Known limitations / what's not done

- **No OAuth 2.1, no dynamic client registration, no connector directory
  listing.** The HTTP mode above is a pragmatic stand-in for stage 3's
  eventual `mcp.quadrantlife.org` + OAuth 2.1 design, not the full thing —
  one shared bearer token rather than per-client scoped grants. Stage 4
  (connector directory listing) is still out of scope.
- **Archived tasks still show up in the web app.** The app's own queries
  (`src/utils/taskHelpers.ts`, `EisenhowerMatrix.tsx`, etc.) don't know about
  `archived_at` yet and do `select('*')` with no filter on it. Tasks archived
  via MCP disappear from MCP tools' default view but remain visible in the
  app until its queries are updated to filter `archived_at is null` — a
  follow-up to the web app itself, intentionally not touched here.
  `archive_tasks` doesn't actually purge anything after 30 days either —
  that would need a scheduled job, which this stateless server doesn't run.
- **`get_task`'s "history" is derived from timestamps**, not a real audit
  log — there's no `task_history` table in the schema. It reports
  created/updated/completed/archived events from the columns that already
  exist, which won't capture e.g. "due date changed three times."
- **Role/goal fields are singular at the MCP layer.** The database supports
  many roles and many goals per task (`task_roles`/`task_goals` junction
  tables, same as the web app's multi-select UI), but the spec's tool table
  only lists singular `role`/`goal` fields. `create_tasks`/`update_tasks`
  therefore attach at most one role and one goal per task; `update_tasks`
  replaces the full set rather than adding to it. If you need multi-role
  tasks from MCP, that's a deliberate simplification to revisit.
- **No golden-set test harness yet.** The spec's stage 2 gate ("pass a
  60-case golden set with zero unwanted writes") isn't automated here —
  there's no test suite in this package yet.
- **Roles are shared, not per-user.** `upsert_role` edits the global `roles`
  table every QuadrantLife user reads from (see the migration's "Anyone can
  view roles" policy) — be careful renaming or editing existing roles.
