-- One-time correction of the historical Rust award credit for @haabbas.
-- Transfer the existing 18 November 2026 (Bahrain time) verified award
-- from @nqasim to @aaburowai. Do not touch assignments or the award itself.
-- Match usernames, not numeric IDs, which differ between databases.
BEGIN IMMEDIATE;

CREATE TEMP TABLE rust_credit_correction_20261221 AS
SELECT talent.id AS talent_id, former.id AS former_id, recipient.id AS recipient_id
FROM users talent
JOIN rust_completion_achievements award ON award.student_user_id = talent.id
JOIN rust_completion_supervisors credit ON credit.student_user_id = talent.id
JOIN users former ON former.id = credit.supervisor_user_id
JOIN users recipient ON LOWER(TRIM(recipient.nickname)) = 'aaburowai'
WHERE LOWER(TRIM(talent.nickname)) = 'haabbas'
  AND LOWER(TRIM(former.nickname)) = 'nqasim'
  AND talent.role = 'student'
  AND (recipient.role = 'supervisor' OR EXISTS (
    SELECT 1 FROM user_roles WHERE user_id = recipient.id AND role = 'supervisor'
  ))
  AND award.source = 'verified'
  AND date(award.passed_at, '+3 hours') = '2026-11-18'
  AND (SELECT COUNT(*) FROM users WHERE LOWER(TRIM(nickname)) = 'haabbas') = 1
  AND (SELECT COUNT(*) FROM users WHERE LOWER(TRIM(nickname)) = 'nqasim') = 1
  AND (SELECT COUNT(*) FROM users WHERE LOWER(TRIM(nickname)) = 'aaburowai') = 1
  AND NOT EXISTS (
    SELECT 1 FROM app_settings WHERE key = 'rust_credit_correction_20261221_haabbas'
  );

-- If the recipient already has credit, don't duplicate it.
INSERT INTO rust_completion_supervisors(student_user_id, supervisor_user_id)
SELECT talent_id, recipient_id FROM rust_credit_correction_20261221 WHERE 1
ON CONFLICT(student_user_id, supervisor_user_id) DO NOTHING;

DELETE FROM rust_completion_supervisors
WHERE (student_user_id, supervisor_user_id) IN (
  SELECT talent_id, former_id FROM rust_credit_correction_20261221
);

-- Migrations run at each startup; record only a successful transfer.
INSERT INTO app_settings(key, value)
SELECT 'rust_credit_correction_20261221_haabbas', 'applied'
FROM rust_credit_correction_20261221;

DROP TABLE rust_credit_correction_20261221;
COMMIT;
