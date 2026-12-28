# Project memory

## Product intent & audience

- App appears to be a personal productivity tool: tasks, goals, roles, task-goal/task-role links, weekly plans, user preferences, and feedback (8 tables total).
- Single-user-per-account model: data is isolated so signed-in users only see/edit their own records.
- Audience: individuals managing their own tasks/goals; not a multi-tenant/shared workspace.

## Brand personality & voice

- No explicit brand direction inferred yet.

## Visual design & UX direction

- Built with Vite + React, JSX, Tailwind CSS, lucide-react icons (per global instructions).
- Supabase is the backend; data access is authenticated — assume auth flows/screens exist or are needed.

## Decisions, constraints & rationale

- Supabase project is auto-provisioned and wired by Bolt; no manual Supabase configuration or separate Supabase sign-in required. Connection credentials are managed securely and are not exposed in code or chat.
- Schema uses relational links: tasks ↔ goals and tasks ↔ roles (many-to-many via link tables).
- Row-level security enforced per user on all 8 tables (tasks, goals, roles, task-goal links, task-role links, user preferences, weekly plans, feedback).
- No new UI/icon/theme packages beyond the default stack unless the user explicitly requests them.

## Open questions & assumptions

- Exact product scope unclear: relationship between weekly plans and tasks/goals, and what "roles" represent (life roles? team roles?) — unconfirmed.
- Whether feedback captures user-submitted feedback or self-reflection entries.
- No visual/brand direction captured yet; first design work should establish one.
- User may want direct Supabase dashboard access later; if so, point them to the Bolt project's integrations/settings area (plan-dependent).