CREATE TABLE IF NOT EXISTS monthly_winners (
    month TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    story TEXT NOT NULL,
    portrait BLOB NOT NULL,
    portrait_type TEXT NOT NULL
);
