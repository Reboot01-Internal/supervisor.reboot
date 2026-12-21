-- Approved away periods are separate from account status. Dates are inclusive
-- Bahrain calendar dates; cancelling a mistaken period preserves its audit trail.
CREATE TABLE IF NOT EXISTS user_away_periods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL CHECK(end_date >= start_date),
  reason TEXT NOT NULL CHECK(reason IN ('travel','bereavement','medical','personal','work_study','other')),
  details TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  cancelled_at TEXT NOT NULL DEFAULT '',
  cancelled_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_user_away_periods_user_dates ON user_away_periods(user_id,start_date,end_date) WHERE cancelled_at='';
CREATE INDEX IF NOT EXISTS idx_user_away_periods_dates ON user_away_periods(start_date,end_date) WHERE cancelled_at='';
