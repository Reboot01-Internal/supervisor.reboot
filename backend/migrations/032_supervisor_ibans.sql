CREATE TABLE IF NOT EXISTS supervisor_ibans (
  supervisor_user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  ciphertext BLOB NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1
);
