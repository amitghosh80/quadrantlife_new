/*
  # Create Shopping List

  1. New Tables
    - `shopping_items`
      - `id` (uuid, primary key)
      - `user_id` (uuid) - references auth.users, owner of the item
      - `name` (text) - item name, e.g. "Milk"
      - `quantity` (numeric) - how many/much, defaults to 1
      - `unit` (text) - free-text unit, e.g. "lbs", "boxes" (optional)
      - `category` (text) - grocery aisle grouping, constrained to a fixed set
      - `notes` (text) - optional free-text notes (brand, size, etc.)
      - `purchased` (boolean) - checked off the list
      - `purchased_at` (timestamptz) - when it was checked off
      - `archived_at` (timestamptz) - soft-delete timestamp
      - `created_at` / `updated_at` (timestamptz)

  2. Security
    - Enable RLS on `shopping_items`
    - Users can only select/insert/update/delete their own items

  3. Notes
    - `archived_at` mirrors the soft-delete pattern already used on `tasks`,
      so the MCP server's shopping-list tools can "delete" without losing
      history, and bulk "clear purchased" can be a soft-delete too.
*/

CREATE TABLE IF NOT EXISTS shopping_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  quantity numeric DEFAULT 1 NOT NULL CHECK (quantity > 0),
  unit text DEFAULT '' NOT NULL,
  category text NOT NULL DEFAULT 'other'
    CHECK (category IN ('produce', 'dairy', 'meat', 'bakery', 'frozen', 'pantry', 'household', 'other')),
  notes text DEFAULT '' NOT NULL,
  purchased boolean DEFAULT false NOT NULL,
  purchased_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);

ALTER TABLE shopping_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own shopping items" ON shopping_items;
CREATE POLICY "Users can view own shopping items"
  ON shopping_items FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert own shopping items" ON shopping_items;
CREATE POLICY "Users can insert own shopping items"
  ON shopping_items FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own shopping items" ON shopping_items;
CREATE POLICY "Users can update own shopping items"
  ON shopping_items FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own shopping items" ON shopping_items;
CREATE POLICY "Users can delete own shopping items"
  ON shopping_items FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE INDEX IF NOT EXISTS idx_shopping_items_user_id ON shopping_items(user_id);
CREATE INDEX IF NOT EXISTS idx_shopping_items_open ON shopping_items(user_id) WHERE purchased = false AND archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_shopping_items_archived_at ON shopping_items(archived_at) WHERE archived_at IS NOT NULL;

DROP TRIGGER IF EXISTS update_shopping_items_updated_at ON shopping_items;
CREATE TRIGGER update_shopping_items_updated_at
  BEFORE UPDATE ON shopping_items
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
