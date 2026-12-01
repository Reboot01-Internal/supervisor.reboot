CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires_at ON auth_sessions(expires_at);

-- Preserve the access already granted by the former server-side temporary
-- admin override while making the database the source of truth for roles.
INSERT OR IGNORE INTO user_roles(user_id, role)
SELECT id, role
FROM users
WHERE LOWER(TRIM(IFNULL(nickname, ''))) = 'falmoath'
  AND role IN ('supervisor', 'student');

UPDATE users
SET role = 'admin'
WHERE LOWER(TRIM(IFNULL(nickname, ''))) = 'falmoath'
  AND role <> 'admin';
