package httpapi

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"worldbuilding/internal/db"
)

const maxArtSize = 2 << 20 // 2 MB

var artMime = map[string]bool{"image/png": true, "image/jpeg": true, "image/webp": true}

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
	if err != nil {
		writeErr(w, http.StatusNotFound, "No encontrado")
		return
	}
	s.serveImage(w, r, a.Data, a.Mime, a.UpdatedAt)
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
	data, mime, ok := s.receiveImage(w, r)
	if !ok {
		return
	}
	v, err := s.store.PutArt(kind, ref, data, mime)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"kind": kind, "refId": ref, "v": v})
}

// receiveImage lee la imagen subida (multipart, campo "file") y valida su tipo real.
// Si falla, ya respondió el error y devuelve ok=false.
func (s *Server) receiveImage(w http.ResponseWriter, r *http.Request) (data []byte, mime string, ok bool) {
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
	data, err = io.ReadAll(io.LimitReader(file, maxArtSize+1))
	if err != nil || len(data) > maxArtSize {
		writeErr(w, http.StatusRequestEntityTooLarge, "La imagen es demasiado pesada (máximo 2 MB)")
		return
	}
	// El tipo se decide por el contenido real, no por el nombre ni la cabecera del cliente. SVG queda afuera.
	mime = http.DetectContentType(data)
	if !artMime[mime] {
		writeErr(w, http.StatusUnsupportedMediaType, "Subí una imagen PNG, JPG o WebP")
		return
	}
	return data, mime, true
}

// serveImage sirve una ilustración/retrato con cabeceras seguras.
func (s *Server) serveImage(w http.ResponseWriter, r *http.Request, data []byte, mime, version string) {
	h := w.Header()
	h.Set("Content-Type", mime)
	h.Set("Cache-Control", "private, max-age=86400")
	h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
	h.Set("ETag", `"`+version+`"`)
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
}

func (s *Server) deleteArt(w http.ResponseWriter, r *http.Request) {
	if s.dm(w, r) == nil {
		return
	}
	err := s.store.DeleteArt(chi.URLParam(r, "kind"), chi.URLParam(r, "ref"))
	if err != nil {
		if errors.Is(err, db.ErrNotFound) {
			writeErr(w, http.StatusNotFound, "No hay ilustración")
		} else {
			writeErr(w, http.StatusInternalServerError, "Error interno")
		}
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
