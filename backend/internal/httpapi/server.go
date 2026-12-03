// Package httpapi expone la API JSON y sirve el frontend compilado.
package httpapi

import (
	"encoding/json"
	"errors"
	"io/fs"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"worldbuilding/internal/auth"
	"worldbuilding/internal/db"
	"worldbuilding/internal/rules"
)

const (
	sessionTTL      = 14 * 24 * time.Hour
	maxSessions     = 5 // sesiones simultáneas por perfil
	maxBodySize     = 4 << 10
	maxBcryptJobs   = 4 // verificaciones de contraseña en paralelo (protege la CPU)
	bcryptWaitLimit = 3 * time.Second
)

type Config struct {
	// CookieSecure marca la cookie como Secure, usa el prefijo __Host- y activa HSTS.
	// Debe ser true siempre que el sitio se sirva por HTTPS.
	CookieSecure bool
	// TrustedProxyHops: cuántos proxies de confianza hay delante (0 = ninguno).
	// Con n>0 la IP del cliente es la n-ésima desde la derecha de X-Forwarded-For,
	// que es la que agregó nuestro propio proxy y no se puede falsificar.
	TrustedProxyHops int
	// RedirectHTTPS redirige a https:// cuando el proxy avisa (X-Forwarded-Proto) que llegó por http.
	// Requiere TrustedProxyHops > 0.
	RedirectHTTPS bool
	// ArtDir: carpeta donde el DM guarda las ilustraciones (vacío = deshabilitadas).
	ArtDir string
}

type Server struct {
	store      *db.Store
	cfg        Config
	limiter    *auth.Limiter
	static     fs.FS // frontend compilado; puede ser nil
	cookieName string
	bcryptSlot chan struct{}
	rules      *rules.Ruleset
}

func New(store *db.Store, cfg Config, static fs.FS) http.Handler {
	rs, err := rules.Default()
	if err != nil {
		panic(err) // los datos embebidos están verificados en los tests
	}
	s := &Server{store: store, cfg: cfg, rules: rs, limiter: auth.NewLimiter(store), static: static,
		cookieName: "wb_session", bcryptSlot: make(chan struct{}, maxBcryptJobs)}
	if cfg.CookieSecure {
		// __Host-: el navegador exige Secure, Path=/ y sin Domain → no se puede pisar desde subdominios.
		s.cookieName = "__Host-wb_session"
	}
	r := chi.NewRouter()
	r.Use(middleware.Recoverer)
	r.Use(s.httpsRedirect)
	r.Use(s.securityHeaders)

	r.Route("/api", func(r chi.Router) {
		r.Group(func(r chi.Router) {
			r.Use(requireJSON)
			r.Get("/profiles", s.listProfiles)
			r.Post("/auth/login", s.login)
			r.Post("/auth/logout", s.logout)
			r.Get("/me", s.me)
			r.Post("/auth/change-password", s.changePassword)

			r.Get("/rules", s.getRules)
			r.Get("/characters", s.listCharacters)
			r.Post("/characters", s.createCharacter)
			r.Post("/characters/preview", s.previewCharacter)
			r.Get("/characters/{id}", s.getCharacter)
			r.Put("/characters/{id}", s.updateCharacter)
			r.Delete("/characters/{id}", s.deleteCharacter)
			r.Delete("/characters/{id}/portrait", s.deletePortrait)
			r.Get("/dm/characters", s.listAllCharacters)

			r.Get("/settings", s.getSettings)
			r.Put("/dm/settings", s.putSettings)

			r.Get("/art", s.listArt)
			r.Delete("/dm/art/{kind}/{ref}", s.deleteArt)
		})
		// Imágenes: la descarga es cacheable y la subida es multipart (protegida con X-Requested-With).
		r.Get("/art/{kind}/{ref}", s.getArt)
		r.Get("/characters/{id}/portrait", s.getPortrait)
		r.Post("/characters/{id}/portrait", s.putPortrait)
		r.Post("/dm/art/{kind}/{ref}", s.putArt)
	})
	if static != nil {
		r.NotFound(s.serveSPA)
	}
	return r
}

// ---- middleware ----

func (s *Server) securityHeaders(next http.Handler) http.Handler {
	csp := "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
	if s.cfg.CookieSecure {
		csp += "; upgrade-insecure-requests"
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
		h.Set("Content-Security-Policy", csp)
		if s.cfg.CookieSecure {
			h.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		next.ServeHTTP(w, r)
	})
}

// httpsRedirect manda a https:// las peticiones que el proxy de confianza recibió por http.
func (s *Server) httpsRedirect(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.cfg.RedirectHTTPS && s.cfg.TrustedProxyHops > 0 && strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "http") {
			http.Redirect(w, r, "https://"+r.Host+r.URL.RequestURI(), http.StatusPermanentRedirect)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// requireJSON es una defensa CSRF adicional: los POST deben ser application/json
// (un formulario cruzado no puede enviar ese content-type sin preflight CORS).
func requireJSON(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if (r.Method == http.MethodPost || r.Method == http.MethodPut) && !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
			writeErr(w, http.StatusUnsupportedMediaType, "Content-Type debe ser application/json")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// ---- helpers ----

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxBodySize)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeErr(w, http.StatusBadRequest, "Solicitud inválida")
		return false
	}
	return true
}

// clientIP devuelve la IP del cliente normalizada para usar como clave de límite.
// Sin proxies de confianza solo cuenta la dirección de la conexión; X-Forwarded-For se ignora.
func (s *Server) clientIP(r *http.Request) string {
	remote := r.RemoteAddr
	if host, _, err := net.SplitHostPort(remote); err == nil {
		remote = host
	}
	ip, _ := netip.ParseAddr(remote)
	if hops := s.cfg.TrustedProxyHops; hops > 0 {
		var parts []string
		for _, v := range r.Header.Values("X-Forwarded-For") {
			for _, p := range strings.Split(v, ",") {
				parts = append(parts, strings.TrimSpace(p))
			}
		}
		if len(parts) >= hops {
			if c, err := netip.ParseAddr(parts[len(parts)-hops]); err == nil {
				ip = c
			}
		}
	}
	return normalizeIP(ip)
}

// normalizeIP agrupa IPv6 por /64 (un atacante controla todo el prefijo) y desenvuelve IPv4-mapeadas.
func normalizeIP(ip netip.Addr) string {
	if !ip.IsValid() {
		return "unknown"
	}
	ip = ip.Unmap()
	if ip.Is6() {
		if p, err := ip.Prefix(64); err == nil {
			return p.Masked().String()
		}
	}
	return ip.String()
}

func (s *Server) setCookie(w http.ResponseWriter, token string, expires time.Time) {
	http.SetCookie(w, &http.Cookie{
		Name: s.cookieName, Value: token, Path: "/", Expires: expires, MaxAge: int(sessionTTL.Seconds()),
		HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteStrictMode,
	})
}

func (s *Server) clearCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name: s.cookieName, Value: "", Path: "/", MaxAge: -1,
		HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteStrictMode,
	})
}

// checkPassword verifica con bcrypt limitando la concurrencia; ok=false con busy=true si hay saturación.
func (s *Server) checkPassword(hash, pw string) (ok, busy bool) {
	select {
	case s.bcryptSlot <- struct{}{}:
		defer func() { <-s.bcryptSlot }()
		return auth.CheckPassword(hash, pw), false
	case <-time.After(bcryptWaitLimit):
		return false, true
	}
}

// current devuelve el perfil de la sesión y el hash del token.
func (s *Server) current(r *http.Request) (*db.Profile, string) {
	c, err := r.Cookie(s.cookieName)
	if err != nil || c.Value == "" {
		return nil, ""
	}
	h := auth.HashToken(c.Value)
	p, err := s.store.ProfileBySession(h)
	if err != nil {
		return nil, ""
	}
	return p, h
}

// ---- handlers ----

func (s *Server) listProfiles(w http.ResponseWriter, r *http.Request) {
	ps, err := s.store.ListProfiles()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	// Solo lo necesario para dibujar la mesa: ni hashes ni estado de la cuenta.
	type publicProfile struct {
		ID    int64  `json:"id"`
		Name  string `json:"name"`
		Role  string `json:"role"`
		Color string `json:"color"`
		Sigil string `json:"sigil"`
	}
	out := make([]publicProfile, len(ps))
	for i, p := range ps {
		out[i] = publicProfile{p.ID, p.Name, p.Role, p.Color, p.Sigil}
	}
	writeJSON(w, http.StatusOK, out)
}

type loginReq struct {
	ProfileID int64  `json:"profileId"`
	Password  string `json:"password"`
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	var req loginReq
	if !decode(w, r, &req) {
		return
	}
	id := strconv.FormatInt(req.ProfileID, 10)
	ip := s.clientIP(r)
	keys := []string{"pair|" + id + "|" + ip, "ip|" + ip, "profile|" + id}
	if wait, blocked := s.limiter.Blocked(keys...); blocked {
		secs := int(wait.Seconds()) + 1
		w.Header().Set("Retry-After", strconv.Itoa(secs))
		writeJSON(w, http.StatusTooManyRequests, map[string]any{
			"error": "Demasiados intentos. Esperá un momento.", "retryAfter": secs,
		})
		return
	}
	p, err := s.store.GetProfile(req.ProfileID)
	if err != nil && !errors.Is(err, db.ErrNotFound) {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	// Mismo costo de bcrypt exista o no el perfil, y mismo mensaje de error.
	hash := dummyHash
	if p != nil {
		hash = p.PasswordHash
	}
	ok, busy := s.checkPassword(hash, req.Password)
	if busy {
		w.Header().Set("Retry-After", "3")
		writeErr(w, http.StatusServiceUnavailable, "El servidor está ocupado. Probá de nuevo en unos segundos.")
		return
	}
	if !ok || p == nil {
		s.limiter.Fail(keys...)
		writeErr(w, http.StatusUnauthorized, "Contraseña incorrecta")
		return
	}
	s.limiter.Reset(keys[0]) // los contadores globales (ip/profile) solo decaen con el tiempo
	if err := s.startSession(w, p.ID); err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (s *Server) startSession(w http.ResponseWriter, profileID int64) error {
	token, hash, err := auth.NewToken()
	if err != nil {
		return err
	}
	exp := time.Now().Add(sessionTTL)
	if err := s.store.CreateSession(hash, profileID, exp); err != nil {
		return err
	}
	s.store.LimitSessions(profileID, maxSessions)
	s.setCookie(w, token, exp)
	return nil
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request) {
	if _, h := s.current(r); h != "" {
		s.store.DeleteSession(h)
	}
	s.clearCookie(w)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) me(w http.ResponseWriter, r *http.Request) {
	p, _ := s.current(r)
	if p == nil {
		writeErr(w, http.StatusUnauthorized, "No autenticado")
		return
	}
	writeJSON(w, http.StatusOK, p)
}

type changePwReq struct {
	CurrentPassword string `json:"currentPassword"`
	NewPassword     string `json:"newPassword"`
}

func (s *Server) changePassword(w http.ResponseWriter, r *http.Request) {
	p, h := s.current(r)
	if p == nil {
		writeErr(w, http.StatusUnauthorized, "No autenticado")
		return
	}
	var req changePwReq
	if !decode(w, r, &req) {
		return
	}
	key := "pw|" + strconv.FormatInt(p.ID, 10)
	if _, blocked := s.limiter.Blocked(key); blocked {
		writeErr(w, http.StatusTooManyRequests, "Demasiados intentos. Esperá un momento.")
		return
	}
	ok, busy := s.checkPassword(p.PasswordHash, req.CurrentPassword)
	if busy {
		writeErr(w, http.StatusServiceUnavailable, "El servidor está ocupado. Probá de nuevo en unos segundos.")
		return
	}
	if !ok {
		s.limiter.Fail(key)
		writeErr(w, http.StatusUnauthorized, "La contraseña actual es incorrecta")
		return
	}
	if err := auth.ValidateNewPassword(req.NewPassword, p.Name); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	if req.NewPassword == req.CurrentPassword {
		writeErr(w, http.StatusBadRequest, "La nueva contraseña debe ser distinta de la actual")
		return
	}
	newHash, err := auth.HashPassword(req.NewPassword)
	if err != nil || s.store.SetPassword(p.ID, newHash, false) != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	s.limiter.Reset(key)
	s.store.DeleteOtherSessions(p.ID, h)
	p.MustChangePassword = false
	writeJSON(w, http.StatusOK, p)
}

// dummyHash iguala el tiempo de respuesta cuando el perfil no existe.
var dummyHash, _ = auth.HashPassword("dummy-password-not-used")

// ---- SPA ----

func (s *Server) serveSPA(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/api/") {
		writeErr(w, http.StatusNotFound, "No encontrado")
		return
	}
	name := strings.TrimPrefix(r.URL.Path, "/")
	if name != "" {
		if f, err := s.static.Open(name); err == nil {
			st, serr := f.Stat()
			f.Close()
			if serr == nil && !st.IsDir() {
				if strings.HasPrefix(name, "assets/") {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				}
				http.ServeFileFS(w, r, s.static, name)
				return
			}
		}
	}
	if _, err := fs.Stat(s.static, "index.html"); err != nil {
		http.Error(w, "Frontend no compilado. Ejecutá la compilación del frontend.", http.StatusNotFound)
		return
	}
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFileFS(w, r, s.static, "index.html")
}
