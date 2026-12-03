package httpapi

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/go-chi/chi/v5"

	"worldbuilding/internal/db"
)

const maxArtSize = 2 << 20 // 2 MB

var artMime = map[string]string{"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}

// artRefExists valida que "kind/ref" sea una opción real del asistente.
func (s *Server) artRefExists(kind, ref string) bool {
	switch kind {
	case "race":
		return s.rules.Race(ref) != nil
	case "class":
		return s.rules.Class(ref) != nil
	case "background":
		return s.rules.Background(ref) != nil
	}
	return false
}

// requireXHR: las subidas son multipart (no pasan por requireJSON), así que exigimos una cabecera
// personalizada: un formulario de otro sitio no puede enviarla sin pasar por CORS.
func requireXHR(w http.ResponseWriter, r *http.Request) bool {
	if r.Header.Get("X-Requested-With") != "wb" {
		writeErr(w, http.StatusBadRequest, "Solicitud inválida")
		return false
	}
	return true
}

func (s *Server) listArt(w http.ResponseWriter, r *http.Request) {
	if s.user(w, r) == nil {
		return
	}
	list, err := s.store.ListArt()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	type item struct {
		Kind  string `json:"kind"`
		RefID string `json:"refId"`
		V     string `json:"v"`
	}
	out := make([]item, len(list))
	for i, a := range list {
		out[i] = item{a.Kind, a.RefID, a.UpdatedAt}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) getArt(w http.ResponseWriter, r *http.Request) {
	if s.user(w, r) == nil {
		return
	}
	a, err := s.store.GetArt(chi.URLParam(r, "kind"), chi.URLParam(r, "ref"))
	if err != nil || s.cfg.ArtDir == "" {
		writeErr(w, http.StatusNotFound, "No encontrado")
		return
	}
	f, err := os.Open(filepath.Join(s.cfg.ArtDir, filepath.Base(a.File)))
	if err != nil {
		writeErr(w, http.StatusNotFound, "No encontrado")
		return
	}
	defer f.Close()
	st, _ := f.Stat()
	h := w.Header()
	h.Set("Content-Type", a.Mime)
	h.Set("Cache-Control", "private, max-age=86400")
	h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
	h.Set("ETag", `"`+a.File+`"`)
	http.ServeContent(w, r, "", st.ModTime(), f)
}

func (s *Server) putArt(w http.ResponseWriter, r *http.Request) {
	if s.dm(w, r) == nil || !requireXHR(w, r) {
		return
	}
	kind, ref := chi.URLParam(r, "kind"), chi.URLParam(r, "ref")
	if !s.artRefExists(kind, ref) {
		writeErr(w, http.StatusNotFound, "No existe esa opción")
		return
	}
	if s.cfg.ArtDir == "" {
		writeErr(w, http.StatusServiceUnavailable, "Las ilustraciones no están habilitadas")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxArtSize+(64<<10))
	if err := r.ParseMultipartForm(maxArtSize); err != nil {
		writeErr(w, http.StatusRequestEntityTooLarge, "La imagen es demasiado pesada (máximo 2 MB)")
		return
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "Falta la imagen")
		return
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxArtSize+1))
	if err != nil || len(data) > maxArtSize {
		writeErr(w, http.StatusRequestEntityTooLarge, "La imagen es demasiado pesada (máximo 2 MB)")
		return
	}
	// El tipo se decide por el contenido real, no por el nombre ni la cabecera del cliente. SVG queda afuera.
	mime := http.DetectContentType(data)
	ext, ok := artMime[mime]
	if !ok {
		writeErr(w, http.StatusUnsupportedMediaType, "Subí una imagen PNG, JPG o WebP")
		return
	}
	if err := os.MkdirAll(s.cfg.ArtDir, 0o755); err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	rnd := make([]byte, 12)
	rand.Read(rnd)
	name := hex.EncodeToString(rnd) + ext
	if err := os.WriteFile(filepath.Join(s.cfg.ArtDir, name), data, 0o644); err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	old, err := s.store.PutArt(kind, ref, name, mime)
	if err != nil {
		os.Remove(filepath.Join(s.cfg.ArtDir, name))
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	if old != "" {
		os.Remove(filepath.Join(s.cfg.ArtDir, filepath.Base(old)))
	}
	writeJSON(w, http.StatusOK, map[string]string{"kind": kind, "refId": ref, "v": time.Now().UTC().Format(time.RFC3339Nano)})
}

func (s *Server) deleteArt(w http.ResponseWriter, r *http.Request) {
	if s.dm(w, r) == nil {
		return
	}
	old, err := s.store.DeleteArt(chi.URLParam(r, "kind"), chi.URLParam(r, "ref"))
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "No hay ilustración")
		} else {
			writeErr(w, http.StatusInternalServerError, "Error interno")
		}
		return
	}
	if old != "" && s.cfg.ArtDir != "" {
		os.Remove(filepath.Join(s.cfg.ArtDir, filepath.Base(old)))
	}
	w.WriteHeader(http.StatusNoContent)
}
