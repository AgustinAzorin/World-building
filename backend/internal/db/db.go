// Package db encapsula PostgreSQL (pgx) y el acceso a datos.
package db

import (
	"context"
	"crypto/rand"
	"database/sql"
	"embed"
	"encoding/hex"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

var ErrNotFound = errors.New("no encontrado")

// Open abre (y migra) la base. url es una cadena de conexión de Postgres
// (postgres://usuario:clave@host:5432/base). Con el prefijo "test:" crea un esquema
// aislado y vacío dentro de esa base (para tests).
func Open(url string) (*sql.DB, error) {
	schema := ""
	if rest, ok := strings.CutPrefix(url, "test:"); ok {
		url = rest
		b := make([]byte, 6)
		rand.Read(b)
		schema = "t_" + hex.EncodeToString(b)
	}
	cfg, err := pgx.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	// Protocolo simple: funciona igual con conexión directa y con los pooler (pgbouncer / Supabase).
	cfg.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	if schema != "" {
		boot, err := sql.Open("pgx", stdlib.RegisterConnConfig(cfg))
		if err != nil {
			return nil, err
		}
		_, err = boot.Exec("CREATE SCHEMA " + schema)
		boot.Close()
		if err != nil {
			return nil, err
		}
		if cfg.RuntimeParams == nil {
			cfg.RuntimeParams = map[string]string{}
		}
		cfg.RuntimeParams["search_path"] = schema
	}
	d := stdlib.OpenDB(*cfg)
	d.SetMaxOpenConns(10)
	d.SetConnMaxLifetime(30 * time.Minute)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	if err := d.PingContext(ctx); err != nil {
		d.Close()
		return nil, fmt.Errorf("no se pudo conectar a la base: %w", err)
	}
	if err := migrate(d); err != nil {
		d.Close()
		return nil, err
	}
	return d, nil
}

// rebind convierte los "?" de las consultas en $1, $2… (estilo Postgres).
func rebind(q string) string {
	if !strings.Contains(q, "?") {
		return q
	}
	var b strings.Builder
	n := 0
	for i := 0; i < len(q); i++ {
		if q[i] == '?' {
			n++
			b.WriteString("$" + strconv.Itoa(n))
		} else {
			b.WriteByte(q[i])
		}
	}
	return b.String()
}

func (s *Store) exec(q string, args ...any) (sql.Result, error) { return s.DB.Exec(rebind(q), args...) }
func (s *Store) query(q string, args ...any) (*sql.Rows, error) {
	return s.DB.Query(rebind(q), args...)
}
func (s *Store) queryRow(q string, args ...any) *sql.Row { return s.DB.QueryRow(rebind(q), args...) }

func migrate(d *sql.DB) error {
	// Un candado de sesión evita que dos instancias migren a la vez.
	ctx := context.Background()
	conn, err := d.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	if _, err := conn.ExecContext(ctx, `SELECT pg_advisory_lock(727274)`); err != nil {
		return err
	}
	defer conn.ExecContext(ctx, `SELECT pg_advisory_unlock(727274)`)

	if _, err := conn.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)`); err != nil {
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
		if err := conn.QueryRowContext(ctx, `SELECT COUNT(*) FROM schema_migrations WHERE name = $1`, name).Scan(&done); err != nil {
			return err
		}
		if done > 0 {
			continue
		}
		body, err := migrationsFS.ReadFile("migrations/" + name)
		if err != nil {
			return err
		}
		tx, err := conn.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(string(body)); err != nil {
			tx.Rollback()
			return fmt.Errorf("migración %s: %w", name, err)
		}
		if _, err := tx.Exec(`INSERT INTO schema_migrations(name) VALUES ($1)`, name); err != nil {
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
	rows, err := s.query(`SELECT ` + profileCols + ` FROM profiles ORDER BY (role = 'dm') DESC, id`)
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
	return scanProfile(s.queryRow(`SELECT `+profileCols+` FROM profiles WHERE id = ?`, id))
}

func (s *Store) GetProfileByName(name string) (*Profile, error) {
	return scanProfile(s.queryRow(`SELECT `+profileCols+` FROM profiles WHERE lower(name) = lower(?)`, strings.TrimSpace(name)))
}

func (s *Store) CreateProfile(name, role, color, sigil, hash string) error {
	_, err := s.exec(`INSERT INTO profiles(name, role, color, sigil, password_hash, must_change_password) VALUES (?,?,?,?,?,1)`,
		name, role, color, sigil, hash)
	return err
}

// SetPassword actualiza el hash. temporary=true obliga a cambiarla en el próximo login.
func (s *Store) SetPassword(id int64, hash string, temporary bool) error {
	must := 0
	if temporary {
		must = 1
	}
	_, err := s.exec(`UPDATE profiles SET password_hash = ?, must_change_password = ? WHERE id = ?`, hash, must, id)
	return err
}

func (s *Store) CreateSession(tokenHash string, profileID int64, expires time.Time) error {
	_, err := s.exec(`INSERT INTO sessions(token_hash, profile_id, expires_at) VALUES (?,?,?)`,
		tokenHash, profileID, expires.UTC().Format(time.RFC3339))
	return err
}

// ProfileBySession resuelve la sesión vigente; borra las vencidas.
func (s *Store) ProfileBySession(tokenHash string) (*Profile, error) {
	now := time.Now().UTC().Format(time.RFC3339)
	s.exec(`DELETE FROM sessions WHERE expires_at <= ?`, now)
	return scanProfile(s.queryRow(`SELECT p.id, p.name, p.role, p.color, p.sigil, p.must_change_password, p.password_hash
		FROM sessions s JOIN profiles p ON p.id = s.profile_id WHERE s.token_hash = ? AND s.expires_at > ?`, tokenHash, now))
}

func (s *Store) DeleteSession(tokenHash string) error {
	_, err := s.exec(`DELETE FROM sessions WHERE token_hash = ?`, tokenHash)
	return err
}

// DeleteOtherSessions cierra todas las sesiones del perfil salvo la indicada.
func (s *Store) DeleteOtherSessions(profileID int64, keepHash string) error {
	_, err := s.exec(`DELETE FROM sessions WHERE profile_id = ? AND token_hash <> ?`, profileID, keepHash)
	return err
}

func (s *Store) DeleteProfileSessions(profileID int64) error {
	_, err := s.exec(`DELETE FROM sessions WHERE profile_id = ?`, profileID)
	return err
}
