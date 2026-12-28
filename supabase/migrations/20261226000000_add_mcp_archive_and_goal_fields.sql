/*
  # Add fields needed by the QuadrantLife MCP server

  1. Changes
    - Add `archived_at` to `tasks` — soft-delete timestamp for the MCP
      `archive_tasks` tool. Archived tasks are excluded from MCP reads but
      are NOT currently filtered by the web app's own queries (see
      mcp-server/README.md for that follow-up).
    - Add `role_id`, `target_date`, `status` to `goals` so a goal can belong
      to a single Covey role and carry the richer lifecycle the MCP spec's
      `upsert_goal` / `list_goals` tools expect, beyond the existing
      `is_active` flag the web app already reads.

  2. Notes
    - All changes are additive and nullable/defaulted, so the existing web
      app keeps working unmodified.
    - A trigger keeps `goals.is_active` in sync with the new `status` column
      so the web app (which filters on `is_active`) continues to behave
      sensibly for goals created or edited via MCP.
*/

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_tasks_archived_at ON tasks(archived_at) WHERE archived_at IS NOT NULL;

ALTER TABLE goals ADD COLUMN IF NOT EXISTS role_id uuid REFERENCES roles(id) ON DELETE SET NULL;
ALTER TABLE goals ADD COLUMN IF NOT EXISTS target_date date;
ALTER TABLE goals ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'completed', 'archived'));

UPDATE goals SET status = CASE WHEN is_active THEN 'active' ELSE 'archived' END;

CREATE INDEX IF NOT EXISTS idx_goals_role_id ON goals(role_id);
CREATE INDEX IF NOT EXISTS idx_goals_status ON goals(status);

CREATE OR REPLACE FUNCTION sync_goal_is_active_from_status()
RETURNS TRIGGER AS $$
BEGIN
  NEW.is_active = (NEW.status <> 'archived');
  RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS sync_goal_is_active ON goals;
CREATE TRIGGER sync_goal_is_active
  BEFORE INSERT OR UPDATE OF status ON goals
  FOR EACH ROW
  EXECUTE FUNCTION sync_goal_is_active_from_status();
