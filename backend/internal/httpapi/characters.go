package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"worldbuilding/internal/db"
	"worldbuilding/internal/rules"
)

const (
	maxCharBody       = 32 << 10
	maxCharsPerPlayer = 12
)

type characterOut struct {
	ID        int64           `json:"id"`
	OwnerID   int64           `json:"ownerId"`
	Owner     string          `json:"owner"`
	Name      string          `json:"name"`
	Choices   rules.Choices   `json:"choices"`
	Sheet     rules.Sheet     `json:"sheet"`
	Problems  []rules.Problem `json:"problems"`
	Portrait  string          `json:"portrait"` // versión del retrato; vacío si no tiene
	CreatedAt string          `json:"createdAt"`
	UpdatedAt string          `json:"updatedAt"`
}

// user devuelve el perfil con sesión (y contraseña ya elegida) o responde el error y devuelve nil.
func (s *Server) user(w http.ResponseWriter, r *http.Request) *db.Profile {
	p, _ := s.current(r)
	if p == nil {
		writeErr(w, http.StatusUnauthorized, "No autenticado")
		return nil
	}
	if p.MustChangePassword {
		writeErr(w, http.StatusForbidden, "Primero elegí tu contraseña")
		return nil
	}
	return p
}

func (s *Server) dm(w http.ResponseWriter, r *http.Request) *db.Profile {
	p := s.user(w, r)
	if p != nil && p.Role != "dm" {
		writeErr(w, http.StatusForbidden, "Solo el Dungeon Master puede hacer esto")
		return nil
	}
	return p
}

func (s *Server) present(c *db.Character) characterOut {
	var ch rules.Choices
	json.Unmarshal([]byte(c.Data), &ch)
	sheet, probs := s.rules.Compute(ch)
	if probs == nil {
		probs = []rules.Problem{}
	}
	return characterOut{ID: c.ID, OwnerID: c.ProfileID, Owner: c.Owner, Name: sheet.Name, Choices: ch,
		Sheet: sheet, Problems: probs, Portrait: c.Portrait, CreatedAt: c.CreatedAt, UpdatedAt: c.UpdatedAt}
}

func (s *Server) getRules(w http.ResponseWriter, r *http.Request) {
	if s.user(w, r) == nil {
		return
	}
	writeJSON(w, http.StatusOK, s.rules)
}

func (s *Server) listCharacters(w http.ResponseWriter, r *http.Request) {
	p := s.user(w, r)
	if p == nil {
		return
	}
	s.writeCharacters(w, p.ID)
}

// listAllCharacters: todos los personajes de la mesa, solo para el DM.
func (s *Server) listAllCharacters(w http.ResponseWriter, r *http.Request) {
	if s.dm(w, r) == nil {
		return
	}
	s.writeCharacters(w, 0)
}

func (s *Server) writeCharacters(w http.ResponseWriter, profileID int64) {
	cs, err := s.store.ListCharacters(profileID)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	out := make([]characterOut, len(cs))
	for i := range cs {
		out[i] = s.present(&cs[i])
	}
	writeJSON(w, http.StatusOK, out)
}

func decodeLimit(w http.ResponseWriter, r *http.Request, v any, limit int64) bool {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeErr(w, http.StatusBadRequest, "Solicitud inválida")
		return false
	}
	return true
}

// previewCharacter calcula la hoja para el asistente sin guardar nada.
func (s *Server) previewCharacter(w http.ResponseWriter, r *http.Request) {
	p := s.user(w, r)
	if p == nil {
		return
	}
	var ch rules.Choices
	if !decodeLimit(w, r, &ch, maxCharBody) {
		return
	}
	sheet, probs := s.rules.Compute(ch)
	keep := ""
	if id, err := strconv.ParseInt(r.URL.Query().Get("id"), 10, 64); err == nil {
		if c, err := s.store.GetCharacter(id); err == nil && c.ProfileID == p.ID {
			keep = storedMethod(c)
		}
	}
	if mp := s.methodProblem(ch.Method, keep); mp != nil {
		probs = append(probs, *mp)
	}
	if probs == nil {
		probs = []rules.Problem{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"sheet": sheet, "problems": probs})
}

func (s *Server) createCharacter(w http.ResponseWriter, r *http.Request) {
	p := s.user(w, r)
	if p == nil {
		return
	}
	if p.Role == "dm" {
		writeErr(w, http.StatusForbidden, "El Dungeon Master no crea personajes jugadores")
		return
	}
	var ch rules.Choices
	if !decodeLimit(w, r, &ch, maxCharBody) {
		return
	}
	sheet, probs := s.rules.Compute(ch)
	if mp := s.methodProblem(ch.Method, ""); mp != nil {
		probs = append(probs, *mp)
	}
	if len(probs) > 0 {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]any{"error": probs[0].Msg, "problems": probs})
		return
	}
	if n, err := s.store.CountCharacters(p.ID); err == nil && n >= maxCharsPerPlayer {
		writeErr(w, http.StatusConflict, "Llegaste al máximo de personajes")
		return
	}
	data, _ := json.Marshal(ch)
	id, err := s.store.CreateCharacter(p.ID, sheet.Name, string(data))
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	c, err := s.store.GetCharacter(id)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	writeJSON(w, http.StatusCreated, s.present(c))
}

// loadCharacter busca el personaje y comprueba permisos (dueño o DM para ver; solo dueño para cambiar).
func (s *Server) loadCharacter(w http.ResponseWriter, r *http.Request, write bool) (*db.Profile, *db.Character) {
	p := s.user(w, r)
	if p == nil {
		return nil, nil
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		writeErr(w, http.StatusNotFound, "No encontrado")
		return nil, nil
	}
	c, err := s.store.GetCharacter(id)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "No encontrado")
		} else {
			writeErr(w, http.StatusInternalServerError, "Error interno")
		}
		return nil, nil
	}
	owner := c.ProfileID == p.ID
	if (write && !owner) || (!write && !owner && p.Role != "dm") {
		writeErr(w, http.StatusNotFound, "No encontrado") // no revela que existe
		return nil, nil
	}
	return p, c
}

func (s *Server) getCharacter(w http.ResponseWriter, r *http.Request) {
	if _, c := s.loadCharacter(w, r, false); c != nil {
		writeJSON(w, http.StatusOK, s.present(c))
	}
}

func (s *Server) updateCharacter(w http.ResponseWriter, r *http.Request) {
	_, c := s.loadCharacter(w, r, true)
	if c == nil {
		return
	}
	var ch rules.Choices
	if !decodeLimit(w, r, &ch, maxCharBody) {
		return
	}
	sheet, probs := s.rules.Compute(ch)
	if mp := s.methodProblem(ch.Method, storedMethod(c)); mp != nil {
		probs = append(probs, *mp)
	}
	if len(probs) > 0 {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]any{"error": probs[0].Msg, "problems": probs})
		return
	}
	data, _ := json.Marshal(ch)
	if err := s.store.UpdateCharacter(c.ID, sheet.Name, string(data)); err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	c, _ = s.store.GetCharacter(c.ID)
	writeJSON(w, http.StatusOK, s.present(c))
}

func (s *Server) deleteCharacter(w http.ResponseWriter, r *http.Request) {
	_, c := s.loadCharacter(w, r, true)
	if c == nil {
		return
	}
	pt, _ := s.store.GetPortrait(c.ID)
	if err := s.store.DeleteCharacter(c.ID); err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	if pt != nil {
		s.removeImage(pt.File)
	}
	w.WriteHeader(http.StatusNoContent)
}

func storedMethod(c *db.Character) string {
	var ch rules.Choices
	json.Unmarshal([]byte(c.Data), &ch)
	return ch.Method
}
