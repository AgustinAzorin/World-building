package db

import (
	"database/sql"
	"errors"
	"time"
)

// Character guarda las elecciones (JSON) de un personaje; la hoja se recalcula al leerlo.
type Character struct {
	ID        int64
	ProfileID int64
	Owner     string // nombre del dueño (solo en listados)
	Name      string
	Data      string
	Portrait  string // versión del retrato (vacío si no tiene)
	CreatedAt string
	UpdatedAt string
}

const charCols = `c.id, c.profile_id, p.name, c.name, c.data, COALESCE(pt.updated_at, ''), c.created_at, c.updated_at`

const charFrom = ` FROM characters c JOIN profiles p ON p.id = c.profile_id LEFT JOIN character_portraits pt ON pt.character_id = c.id`

func scanChar(row interface{ Scan(...any) error }) (*Character, error) {
	var c Character
	if err := row.Scan(&c.ID, &c.ProfileID, &c.Owner, &c.Name, &c.Data, &c.Portrait, &c.CreatedAt, &c.UpdatedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &c, nil
}

func (s *Store) CreateCharacter(profileID int64, name, data string) (int64, error) {
	var id int64
	err := s.queryRow(`INSERT INTO characters(profile_id, name, data) VALUES (?,?,?) RETURNING id`, profileID, name, data).Scan(&id)
	return id, err
}

func (s *Store) UpdateCharacter(id int64, name, data string) error {
	_, err := s.exec(`UPDATE characters SET name = ?, data = ?, updated_at = ? WHERE id = ?`,
		name, data, time.Now().UTC().Format(time.RFC3339), id)
	return err
}

func (s *Store) GetCharacter(id int64) (*Character, error) {
	return scanChar(s.queryRow(`SELECT `+charCols+charFrom+` WHERE c.id = ?`, id))
}

// ListCharacters: con profileID > 0 devuelve solo los de ese perfil; con 0, todos.
func (s *Store) ListCharacters(profileID int64) ([]Character, error) {
	q := `SELECT ` + charCols + charFrom
	args := []any{}
	if profileID > 0 {
		q += ` WHERE c.profile_id = ?`
		args = append(args, profileID)
	}
	rows, err := s.query(q+` ORDER BY p.id, c.id`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Character{}
	for rows.Next() {
		c, err := scanChar(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *c)
	}
	return out, rows.Err()
}

func (s *Store) CountCharacters(profileID int64) (int, error) {
	var n int
	err := s.queryRow(`SELECT COUNT(*) FROM characters WHERE profile_id = ?`, profileID).Scan(&n)
	return n, err
}

func (s *Store) DeleteCharacter(id int64) error {
	_, err := s.exec(`DELETE FROM characters WHERE id = ?`, id)
	return err
}

// ---- ilustraciones (los bytes viven en la base) ----

type Art struct {
	Kind, RefID, Mime, UpdatedAt string
	Data                         []byte // solo lo llena GetArt
}

func (s *Store) ListArt() ([]Art, error) {
	rows, err := s.query(`SELECT kind, ref_id, mime, updated_at FROM character_art`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Art{}
	for rows.Next() {
		var a Art
		if err := rows.Scan(&a.Kind, &a.RefID, &a.Mime, &a.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (s *Store) GetArt(kind, refID string) (*Art, error) {
	var a Art
	err := s.queryRow(`SELECT kind, ref_id, data, mime, updated_at FROM character_art WHERE kind = ? AND ref_id = ?`, kind, refID).
		Scan(&a.Kind, &a.RefID, &a.Data, &a.Mime, &a.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	return &a, err
}

// PutArt reemplaza la ilustración y devuelve su nueva versión.
func (s *Store) PutArt(kind, refID string, data []byte, mime string) (version string, err error) {
	version = time.Now().UTC().Format(time.RFC3339Nano)
	_, err = s.exec(`INSERT INTO character_art(kind, ref_id, data, mime, updated_at) VALUES (?,?,?,?,?)
		ON CONFLICT(kind, ref_id) DO UPDATE SET data = excluded.data, mime = excluded.mime, updated_at = excluded.updated_at`,
		kind, refID, data, mime, version)
	return version, err
}

func (s *Store) DeleteArt(kind, refID string) error {
	res, err := s.exec(`DELETE FROM character_art WHERE kind = ? AND ref_id = ?`, kind, refID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// ---- ajustes de la mesa (los define el DM) ----

func (s *Store) GetSetting(key string) (string, error) {
	var v string
	err := s.queryRow(`SELECT value FROM settings WHERE key = ?`, key).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	return v, err
}

func (s *Store) SetSetting(key, value string) error {
	_, err := s.exec(`INSERT INTO settings(key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, value)
	return err
}

// ---- retratos de personajes ----

type Portrait struct {
	Data            []byte
	Mime, UpdatedAt string
}

func (s *Store) GetPortrait(characterID int64) (*Portrait, error) {
	var p Portrait
	err := s.queryRow(`SELECT data, mime, updated_at FROM character_portraits WHERE character_id = ?`, characterID).
		Scan(&p.Data, &p.Mime, &p.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	return &p, err
}

// PutPortrait reemplaza el retrato y devuelve su nueva versión.
func (s *Store) PutPortrait(characterID int64, data []byte, mime string) (version string, err error) {
	version = time.Now().UTC().Format(time.RFC3339Nano)
	_, err = s.exec(`INSERT INTO character_portraits(character_id, data, mime, updated_at) VALUES (?,?,?,?)
		ON CONFLICT(character_id) DO UPDATE SET data = excluded.data, mime = excluded.mime, updated_at = excluded.updated_at`,
		characterID, data, mime, version)
	return version, err
}

func (s *Store) DeletePortrait(characterID int64) error {
	res, err := s.exec(`DELETE FROM character_portraits WHERE character_id = ?`, characterID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}
