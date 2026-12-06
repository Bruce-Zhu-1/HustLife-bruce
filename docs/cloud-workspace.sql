-- Run as the database owner in the dedicated HustLife Supabase project.
-- Keep application snapshots and metered spending outside the public Data API.
CREATE SCHEMA IF NOT EXISTS hustlife;
REVOKE ALL ON SCHEMA hustlife FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS hustlife.workspace (
  id text PRIMARY KEY, image bytea, updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO hustlife.workspace(id) VALUES ('demo'), ('members') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS hustlife.budget (
  id integer PRIMARY KEY CHECK (id=1), used_nano bigint NOT NULL DEFAULT 0 CHECK (used_nano >= 0)
);
INSERT INTO hustlife.budget(id) VALUES (1) ON CONFLICT DO NOTHING;
