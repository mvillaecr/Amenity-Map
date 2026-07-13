
CREATE TABLE IF NOT EXISTS saved_maps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  address text NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  active_categories text[] NOT NULL DEFAULT '{}',
  radius_miles double precision NOT NULL DEFAULT 0.5,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE saved_maps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "select_saved_maps" ON saved_maps FOR SELECT
  TO anon, authenticated USING (true);
CREATE POLICY "insert_saved_maps" ON saved_maps FOR INSERT
  TO anon, authenticated WITH CHECK (true);
CREATE POLICY "update_saved_maps" ON saved_maps FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "delete_saved_maps" ON saved_maps FOR DELETE
  TO anon, authenticated USING (true);
