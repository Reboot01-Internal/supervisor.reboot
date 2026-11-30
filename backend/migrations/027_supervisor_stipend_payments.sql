CREATE TABLE IF NOT EXISTS supervisor_stipend_payments (
  month TEXT NOT NULL,
  supervisor_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  approved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (month, supervisor_user_id)
);
