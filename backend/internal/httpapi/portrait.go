package httpapi

import (
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"worldbuilding/internal/db"
)

// Retrato del personaje: lo sube su dueño; lo ven el dueño y el DM.

func (s *Server) getPortrait(w http.ResponseWriter, r *http.Request) {
	_, c := s.loadCharacter(w, r, false)
	if c == nil {
		return
	}
	pt, err := s.store.GetPortrait(c.ID)
	if err != nil || s.cfg.ArtDir == "" {
		writeErr(w, http.StatusNotFound, "No encontrado")
		return
	}
	s.serveImage(w, r, pt.File, pt.Mime)
}

func (s *Server) putPortrait(w http.ResponseWriter, r *http.Request) {
	if !requireXHR(w, r) {
		return
	}
	_, c := s.loadCharacter(w, r, true)
	if c == nil {
		return
	}
	if s.cfg.ArtDir == "" {
		writeErr(w, http.StatusServiceUnavailable, "Las imágenes no están habilitadas")
		return
	}
	name, mime, ok := s.receiveImage(w, r)
	if !ok {
		return
	}
	old, err := s.store.PutPortrait(c.ID, name, mime)
	if err != nil {
		os.Remove(filepath.Join(s.cfg.ArtDir, name))
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	s.removeImage(old)
	writeJSON(w, http.StatusOK, map[string]string{"v": time.Now().UTC().Format(time.RFC3339Nano)})
}

func (s *Server) deletePortrait(w http.ResponseWriter, r *http.Request) {
	_, c := s.loadCharacter(w, r, true)
	if c == nil {
		return
	}
	old, err := s.store.DeletePortrait(c.ID)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "No hay retrato")
		} else {
			writeErr(w, http.StatusInternalServerError, "Error interno")
		}
		return
	}
	s.removeImage(old)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) removeImage(file string) {
	if file != "" && s.cfg.ArtDir != "" {
		os.Remove(filepath.Join(s.cfg.ArtDir, filepath.Base(file)))
	}
}
