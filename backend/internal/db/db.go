// Package db encapsula SQLite (driver puro Go, sin CGO) y el acceso a datos.
package db

import (
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync/atomic"
	"time"

	_ "modernc.org/sqlite"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

var memCounter atomic.Int64

var ErrNotFound = errors.New("no encontrado")

// Open abre (y migra) la base. path ":memory:" sirve para tests.
func Open(path string) (*sql.DB, error) {
	dsn := path
	if path == ":memory:" {
		dsn = fmt.Sprintf("file:mem%d?mode=memory&cache=shared&_pragma=foreign_keys(1)", memCounter.Add(1))
	} else {
		dsn = "file:" + path + "?_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)"
	}
	d, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	// SQLite admite un único escritor; una conexión evita "database is locked".
	d.SetMaxOpenConns(1)
	if err := migrate(d); err != nil {
		d.Close()
		return nil, err
	}
	return d, nil
}

func migrate(d *sql.DB) error {
	if _, err := d.Exec(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)`); err != nil {
		return err
	}
	entries, err := migrationsFS.ReadDir("migrations")
	if err != nil {
		return err
	}
	names := make([]string, 0, len(entries))
	for _, e := range entries {
		names = append(names, e.Name())
	}
	sort.Strings(names)
	for _, name := range names {
		var done int
		if err := d.QueryRow(`SELECT COUNT(*) FROM schema_migrations WHERE name = ?`, name).Scan(&done); err != nil {
			return err
		}
		if done > 0 {
			continue
		}
		body, err := migrationsFS.ReadFile("migrations/" + name)
		if err != nil {
			return err
		}
		tx, err := d.Begin()
		if err != nil {
			return err
		}
		if _, err := tx.Exec(string(body)); err != nil {
			tx.Rollback()
			return fmt.Errorf("migración %s: %w", name, err)
		}
		if _, err := tx.Exec(`INSERT INTO schema_migrations(name) VALUES (?)`, name); err != nil {
			tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	return nil
}

type Profile struct {
	ID                 int64  `json:"id"`
	Name               string `json:"name"`
	Role               string `json:"role"`
	Color              string `json:"color"`
	Sigil              string `json:"sigil"`
	MustChangePassword bool   `json:"mustChangePassword"`
	PasswordHash       string `json:"-"`
}

type Store struct{ DB *sql.DB }

func NewStore(d *sql.DB) *Store { return &Store{DB: d} }

const profileCols = `id, name, role, color, sigil, must_change_password, password_hash`

func scanProfile(row interface{ Scan(...any) error }) (*Profile, error) {
	var p Profile
	var must int
	if err := row.Scan(&p.ID, &p.Name, &p.Role, &p.Color, &p.Sigil, &must, &p.PasswordHash); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	p.MustChangePassword = must == 1
	return &p, nil
}

// ListProfiles devuelve primero al DM y luego a los jugadores por orden de alta.
func (s *Store) ListProfiles() ([]Profile, error) {
	rows, err := s.DB.Query(`SELECT ` + profileCols + ` FROM profiles ORDER BY (role = 'dm') DESC, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Profile{}
	for rows.Next() {
		p, err := scanProfile(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *p)
	}
	return out, rows.Err()
}

func (s *Store) GetProfile(id int64) (*Profile, error) {
	return scanProfile(s.DB.QueryRow(`SELECT `+profileCols+` FROM profiles WHERE id = ?`, id))
}

func (s *Store) GetProfileByName(name string) (*Profile, error) {
	return scanProfile(s.DB.QueryRow(`SELECT `+profileCols+` FROM profiles WHERE lower(name) = lower(?)`, strings.TrimSpace(name)))
}

func (s *Store) CreateProfile(name, role, color, sigil, hash string) error {
	_, err := s.DB.Exec(`INSERT INTO profiles(name, role, color, sigil, password_hash, must_change_password) VALUES (?,?,?,?,?,1)`,
		name, role, color, sigil, hash)
	return err
}

// SetPassword actualiza el hash. temporary=true obliga a cambiarla en el próximo login.
func (s *Store) SetPassword(id int64, hash string, temporary bool) error {
	must := 0
	if temporary {
		must = 1
	}
	_, err := s.DB.Exec(`UPDATE profiles SET password_hash = ?, must_change_password = ? WHERE id = ?`, hash, must, id)
	return err
}

func (s *Store) CreateSession(tokenHash string, profileID int64, expires time.Time) error {
	_, err := s.DB.Exec(`INSERT INTO sessions(token_hash, profile_id, expires_at) VALUES (?,?,?)`,
		tokenHash, profileID, expires.UTC().Format(time.RFC3339))
	return err
}

// ProfileBySession resuelve la sesión vigente; borra las vencidas.
func (s *Store) ProfileBySession(tokenHash string) (*Profile, error) {
	now := time.Now().UTC().Format(time.RFC3339)
	s.DB.Exec(`DELETE FROM sessions WHERE expires_at <= ?`, now)
	return scanProfile(s.DB.QueryRow(`SELECT p.id, p.name, p.role, p.color, p.sigil, p.must_change_password, p.password_hash
		FROM sessions s JOIN profiles p ON p.id = s.profile_id WHERE s.token_hash = ? AND s.expires_at > ?`, tokenHash, now))
}

func (s *Store) DeleteSession(tokenHash string) error {
	_, err := s.DB.Exec(`DELETE FROM sessions WHERE token_hash = ?`, tokenHash)
	return err
}

// DeleteOtherSessions cierra todas las sesiones del perfil salvo la indicada.
func (s *Store) DeleteOtherSessions(profileID int64, keepHash string) error {
	_, err := s.DB.Exec(`DELETE FROM sessions WHERE profile_id = ? AND token_hash <> ?`, profileID, keepHash)
	return err
}

func (s *Store) DeleteProfileSessions(profileID int64) error {
	_, err := s.DB.Exec(`DELETE FROM sessions WHERE profile_id = ?`, profileID)
	return err
}
