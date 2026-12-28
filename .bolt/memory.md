# Project memory

## Product intent & audience

- Personal productivity tool: tasks, goals, roles, task-goal/task-role links, weekly plans, user preferences, and feedback (8 tables).
- Single-user-per-account model; all data isolated to the signed-in user's own records.
- Audience: individuals managing their own tasks/goals; not a multi-tenant/shared workspace.
- Recent addition: a read-only "Data" browser view for inspecting tasks, goals, and weekly plans tables directly in the app.

## Brand personality & voice

- No explicit brand direction inferred yet.

## Visual design & UX direction

- Vite + React, JSX, Tailwind CSS, lucide-react icons (per global instructions); no extra UI/icon packages unless requested.
- Top navigation uses tabs; the data browser lives under a "Data" tab.
- Data browser patterns: tab switcher per table with row counts inline, type-to-search across all fields, explicit Refresh button, clickable rows that expand to full field detail (including IDs hidden in the table view).
- Humanized formatting conventions: quadrants as "Q1 · Urgent & Important", Done/Open and Active/Archived badges, fully spelled-out dates.
- Data browser is read-only by design and only rendered when signed in.

## Decisions, constraints & rationale

- Supabase is the backend; auto-provisioned and wired by Bolt — no manual config or separate Supabase sign-in needed. Connection credentials are managed securely and never exposed in code or chat.
- Schema uses relational links: tasks ↔ goals and tasks ↔ roles (many-to-many via link tables).
- Row-level security enforced per user on all 8 tables.
- Data inspection was deliberately built read-only inside the app rather than requiring Supabase dashboard access.
- App data (IDs, counts, etc.) may be referenced in chat; auth secrets never are.

## Open questions & assumptions

- Exact product scope unclear: relationship between weekly plans and tasks/goals, and what "roles" represent — unconfirmed.
- Whether the feedback table captures user-submitted feedback or self-reflection entries.
- No visual/brand direction captured yet; first design work should establish one.
- Data browser currently limited to tasks, goals, and weekly plans; roles, preferences, and feedback tables are not browsable yet — user may request expansion.