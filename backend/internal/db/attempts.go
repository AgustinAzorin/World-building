package db

import (
	"database/sql"
	"errors"
	"time"

	"worldbuilding/internal/auth"
)

const tsLayout = time.RFC3339Nano

func parseTS(s string) time.Time {
	t, _ := time.Parse(tsLayout, s)
	return t
}

func (s *Store) GetAttempt(key string) (auth.Attempt, bool, error) {
	var fails int
	var locked, updated string
	err := s.DB.QueryRow(`SELECT fails, locked_until, updated_at FROM login_attempts WHERE key = ?`, key).Scan(&fails, &locked, &updated)
	if errors.Is(err, sql.ErrNoRows) {
		return auth.Attempt{}, false, nil
	}
	if err != nil {
		return auth.Attempt{}, false, err
	}
	return auth.Attempt{Fails: fails, LockedUntil: parseTS(locked), UpdatedAt: parseTS(updated)}, true, nil
}

func (s *Store) PutAttempt(key string, a auth.Attempt) error {
	locked := ""
	if !a.LockedUntil.IsZero() {
		locked = a.LockedUntil.UTC().Format(tsLayout)
	}
	_, err := s.DB.Exec(`INSERT INTO login_attempts(key, fails, locked_until, updated_at) VALUES (?,?,?,?)
		ON CONFLICT(key) DO UPDATE SET fails = excluded.fails, locked_until = excluded.locked_until, updated_at = excluded.updated_at`,
		key, a.Fails, locked, a.UpdatedAt.UTC().Format(tsLayout))
	return err
}

func (s *Store) DeleteAttempt(key string) error {
	_, err := s.DB.Exec(`DELETE FROM login_attempts WHERE key = ?`, key)
	return err
}

// PurgeAttempts borra contadores sin actividad desde olderThan que no estén bloqueando.
func (s *Store) PurgeAttempts(olderThan time.Time) error {
	_, err := s.DB.Exec(`DELETE FROM login_attempts WHERE updated_at < ? AND (locked_until = '' OR locked_until < ?)`,
		olderThan.UTC().Format(tsLayout), time.Now().UTC().Format(tsLayout))
	return err
}

// PurgeExpiredSessions borra sesiones vencidas.
func (s *Store) PurgeExpiredSessions() error {
	_, err := s.DB.Exec(`DELETE FROM sessions WHERE expires_at <= ?`, time.Now().UTC().Format(time.RFC3339))
	return err
}

// LimitSessions deja solo las `keep` sesiones más nuevas del perfil.
func (s *Store) LimitSessions(profileID int64, keep int) error {
	_, err := s.DB.Exec(`DELETE FROM sessions WHERE profile_id = ? AND token_hash NOT IN (
		SELECT token_hash FROM sessions WHERE profile_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)`,
		profileID, profileID, keep)
	return err
}
