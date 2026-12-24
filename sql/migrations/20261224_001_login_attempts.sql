-- Multi-process safe login rate limiting.
-- Persists login failures so the lockout is shared across worker processes and
-- survives restarts.
CREATE TABLE IF NOT EXISTS finvue_login_attempts (
    attempt_key VARCHAR(255) NOT NULL PRIMARY KEY,
    fail_count INT NOT NULL DEFAULT 0,
    last_failed_at DATETIME NOT NULL,
    locked_until DATETIME NULL,
    KEY idx_finvue_login_attempts_locked_until (locked_until)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
