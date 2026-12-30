-- Links a Games account to a "Sign in with Multiport" account. The callback also adds this
-- on first use, so running this by hand is optional.
ALTER TABLE users ADD COLUMN multiport_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_multiport_id ON users(multiport_id);
