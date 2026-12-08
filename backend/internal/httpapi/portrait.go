package httpapi

import (
	"errors"
	"net/http"

	"worldbuilding/internal/db"
)

// Retrato del personaje: lo sube su dueño; lo ven el dueño y el DM.

func (s *Server) getPortrait(w http.ResponseWriter, r *http.Request) {
	_, c := s.loadCharacter(w, r, false)
	if c == nil {
		return
	}
	pt, err := s.store.GetPortrait(c.ID)
	if err != nil {
		writeErr(w, http.StatusNotFound, "No encontrado")
		return
	}
	s.serveImage(w, r, pt.Data, pt.Mime, pt.UpdatedAt)
}

func (s *Server) putPortrait(w http.ResponseWriter, r *http.Request) {
	if !requireXHR(w, r) {
		return
	}
	_, c := s.loadCharacter(w, r, true)
	if c == nil {
		return
	}
	data, mime, ok := s.receiveImage(w, r)
	if !ok {
		return
	}
	v, err := s.store.PutPortrait(c.ID, data, mime)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"v": v})
}

func (s *Server) deletePortrait(w http.ResponseWriter, r *http.Request) {
	_, c := s.loadCharacter(w, r, true)
	if c == nil {
		return
	}
	err := s.store.DeletePortrait(c.ID)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "No hay retrato")
		} else {
			writeErr(w, http.StatusInternalServerError, "Error interno")
		}
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
