-- Keep status transitions independently of the current account status.
CREATE TABLE IF NOT EXISTS user_status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_active INTEGER NOT NULL CHECK(is_active IN (0,1)),
  changed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_status_history ON user_status_history(user_id,id);
-- Existing active accounts keep their previous reporting eligibility. Existing
-- inactive accounts have no reliable deactivation date, so don't invent one.
INSERT INTO user_status_history(user_id,is_active,changed_at)
SELECT id,is_active,created_at FROM users u
WHERE NOT EXISTS(SELECT 1 FROM user_status_history h WHERE h.user_id=u.id);
CREATE TRIGGER IF NOT EXISTS user_status_history_insert AFTER INSERT ON users
BEGIN
  INSERT INTO user_status_history(user_id,is_active,changed_at) VALUES(NEW.id,NEW.is_active,NEW.created_at);
END;
CREATE TRIGGER IF NOT EXISTS user_status_history_update AFTER UPDATE OF is_active ON users
WHEN OLD.is_active <> NEW.is_active
BEGIN
  INSERT INTO user_status_history(user_id,is_active,changed_at)
  VALUES(NEW.id,NEW.is_active,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;

-- One milestone per talent, with supervisor attribution captured at award time.
CREATE TABLE IF NOT EXISTS rust_completion_achievements (
  student_user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  source TEXT NOT NULL CHECK(source IN ('manual','verified')),
  passed_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS rust_completion_supervisors (
  student_user_id INTEGER NOT NULL REFERENCES rust_completion_achievements(student_user_id) ON DELETE CASCADE,
  supervisor_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(student_user_id,supervisor_user_id)
);
-- Reactivation is an explicit override, including for legacy inactive accounts.
CREATE TABLE IF NOT EXISTS rust_completion_overrides (
  student_user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
);
