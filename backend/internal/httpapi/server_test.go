package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"

	"worldbuilding/internal/auth"
	"worldbuilding/internal/db"
)

func TestMain(m *testing.M) {
	auth.UseFastHashingForTests()
	m.Run()
}

// Contraseñas de prueba generadas en cada corrida: así no hay credenciales literales en el repo.
var tempPw, newPw = mustTemp(), mustTemp() + "-Zq7"

func mustTemp() string {
	pw, err := auth.TempPassword()
	if err != nil {
		panic(err)
	}
	return pw
}

func setupCfg(t *testing.T, cfg Config) (http.Handler, *db.Store) {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("definí TEST_DATABASE_URL (postgres://…) para correr los tests de la API")
	}
	d, err := db.Open("test:" + url) // esquema aislado por test
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	store := db.NewStore(d)
	hash, _ := auth.HashPassword(tempPw)
	if err := store.CreateProfile("Mate", "player", "#5b8c5a", "leaf", hash); err != nil {
		t.Fatal(err)
	}
	if err := store.CreateProfile("Dungeon Master", "dm", "#c9a227", "crown", hash); err != nil {
		t.Fatal(err)
	}
	return New(store, cfg, nil), store
}

func setup(t *testing.T) (http.Handler, *db.Store) { return setupCfg(t, Config{}) }

func req(h http.Handler, from, method, path string, body any, hdr map[string]string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	var buf bytes.Buffer
	if body != nil {
		json.NewEncoder(&buf).Encode(body)
	}
	r := httptest.NewRequest(method, path, &buf)
	r.Header.Set("Content-Type", "application/json")
	r.RemoteAddr = from + ":5555"
	for k, v := range hdr {
		r.Header.Set(k, v)
	}
	for _, c := range cookies {
		r.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	return rec
}

func do(h http.Handler, method, path string, body any, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	return req(h, "1.2.3.4", method, path, body, nil, cookies...)
}

func login(h http.Handler, from string, id int64, pw string, hdr map[string]string) *httptest.ResponseRecorder {
	return req(h, from, "POST", "/api/auth/login", map[string]any{"profileId": id, "password": pw}, hdr)
}

func sessionCookie(rec *httptest.ResponseRecorder) *http.Cookie {
	for _, c := range rec.Result().Cookies() {
		if strings.HasSuffix(c.Name, "wb_session") && c.Value != "" {
			return c
		}
	}
	return nil
}

func TestProfilesPublicFieldsOnly(t *testing.T) {
	h, _ := setup(t)
	rec := do(h, "GET", "/api/profiles", nil)
	if rec.Code != 200 {
		t.Fatal(rec.Code)
	}
	body := strings.ToLower(rec.Body.String())
	for _, bad := range []string{"hash", "$2a$", "mustchange"} {
		if strings.Contains(body, bad) {
			t.Fatalf("filtra %q: %s", bad, body)
		}
	}
	var ps []db.Profile
	json.Unmarshal(rec.Body.Bytes(), &ps)
	if len(ps) != 2 || ps[0].Role != "dm" {
		t.Fatalf("el DM debe ir primero: %+v", ps)
	}
}

func TestLoginFlow(t *testing.T) {
	h, _ := setup(t)
	bad := login(h, "1.2.3.4", 1, "mal", nil)
	if bad.Code != 401 || sessionCookie(bad) != nil {
		t.Fatalf("login malo: %d", bad.Code)
	}
	ok := login(h, "1.2.3.4", 1, tempPw, nil)
	if ok.Code != 200 {
		t.Fatalf("login ok: %d %s", ok.Code, ok.Body)
	}
	c := sessionCookie(ok)
	if c == nil || !c.HttpOnly || c.SameSite != http.SameSiteStrictMode || c.Name != "wb_session" {
		t.Fatalf("cookie insegura: %+v", c)
	}
	me := do(h, "GET", "/api/me", nil, c)
	if me.Code != 200 || !strings.Contains(me.Body.String(), `"mustChangePassword":true`) {
		t.Fatalf("me: %d %s", me.Code, me.Body)
	}
	if do(h, "GET", "/api/me", nil).Code != 401 {
		t.Fatal("me sin cookie debe ser 401")
	}
	do(h, "POST", "/api/auth/logout", nil, c)
	if do(h, "GET", "/api/me", nil, c).Code != 401 {
		t.Fatal("la sesión debe morir tras logout")
	}
}

func TestUnknownProfileSameError(t *testing.T) {
	h, _ := setup(t)
	if rec := login(h, "1.2.3.4", 999, "x", nil); rec.Code != 401 || !strings.Contains(rec.Body.String(), "Contraseña incorrecta") {
		t.Fatal(rec.Code, rec.Body)
	}
}

func TestRateLimitPerPairAndIsolation(t *testing.T) {
	h, _ := setup(t)
	for i := 0; i < 5; i++ {
		login(h, "1.2.3.4", 1, "mal", nil)
	}
	if login(h, "1.2.3.4", 1, tempPw, nil).Code != 429 {
		t.Fatal("esperaba 429 tras 5 fallos")
	}
	// otro perfil desde la misma IP y el mismo perfil desde otra IP siguen entrando
	if login(h, "1.2.3.4", 2, tempPw, nil).Code != 200 {
		t.Fatal("el bloqueo no debe afectar a otros perfiles")
	}
	if login(h, "9.9.9.9", 1, tempPw, nil).Code != 200 {
		t.Fatal("el bloqueo por par no debe afectar a otra IP")
	}
}

func TestRateLimitSurvivesRestart(t *testing.T) {
	h, store := setup(t)
	for i := 0; i < 5; i++ {
		login(h, "1.2.3.4", 1, "mal", nil)
	}
	h2 := New(store, Config{}, nil) // "reinicio": nuevo servidor, misma base
	if login(h2, "1.2.3.4", 1, tempPw, nil).Code != 429 {
		t.Fatal("el bloqueo debe persistir en la base")
	}
}

func TestRateLimitRotatingIPsHitsProfileCap(t *testing.T) {
	h, _ := setup(t)
	for i := 0; i < 30; i++ {
		login(h, "10.0.0."+strconv.Itoa(i+1), 1, "mal", nil) // una IP distinta por intento
	}
	if rec := login(h, "10.0.1.1", 1, tempPw, nil); rec.Code != 429 {
		t.Fatalf("rotar IPs no debe evadir el tope por perfil: %d", rec.Code)
	}
}

func TestRateLimitPerIPAcrossProfiles(t *testing.T) {
	h, _ := setup(t)
	for i := 0; i < 20; i++ {
		login(h, "1.2.3.4", int64(100+i), "mal", nil) // perfiles inexistentes distintos
	}
	if login(h, "1.2.3.4", 1, tempPw, nil).Code != 429 {
		t.Fatal("una IP probando muchos perfiles debe bloquearse")
	}
}

func TestForwardedForIgnoredWithoutTrustedProxy(t *testing.T) {
	h, _ := setup(t)
	for i := 0; i < 5; i++ {
		login(h, "1.2.3.4", 1, "mal", map[string]string{"X-Forwarded-For": "7.7.7." + strconv.Itoa(i)})
	}
	if login(h, "1.2.3.4", 1, tempPw, map[string]string{"X-Forwarded-For": "8.8.8.8"}).Code != 429 {
		t.Fatal("sin proxy de confianza no se debe poder cambiar de IP falsificando X-Forwarded-For")
	}
}

func TestForwardedForUsesRightmostWithTrustedProxy(t *testing.T) {
	h, _ := setupCfg(t, Config{TrustedProxyHops: 1})
	// el atacante antepone IPs falsas; el proxy agrega la real (6.6.6.6) al final
	for i := 0; i < 5; i++ {
		login(h, "10.1.1.1", 1, "mal", map[string]string{"X-Forwarded-For": "7.7.7." + strconv.Itoa(i) + ", 6.6.6.6"})
	}
	if login(h, "10.1.1.1", 1, tempPw, map[string]string{"X-Forwarded-For": "5.5.5.5, 6.6.6.6"}).Code != 429 {
		t.Fatal("debe contar por la IP que agregó el proxy, no por las falsificadas")
	}
	if login(h, "10.1.1.1", 1, tempPw, map[string]string{"X-Forwarded-For": "5.5.5.5, 4.4.4.4"}).Code != 200 {
		t.Fatal("otra IP real no debería estar bloqueada")
	}
}

func TestIPv6GroupedBy64(t *testing.T) {
	h, _ := setup(t)
	for i := 0; i < 5; i++ {
		req(h, "[2001:db8:1:2::"+strconv.Itoa(i+1)+"]", "POST", "/api/auth/login", map[string]any{"profileId": 1, "password": "mal"}, nil)
	}
	rec := req(h, "[2001:db8:1:2:ffff::9]", "POST", "/api/auth/login", map[string]any{"profileId": 1, "password": tempPw}, nil)
	if rec.Code != 429 {
		t.Fatalf("las IPv6 del mismo /64 deben contar juntas: %d", rec.Code)
	}
}

func TestChangePassword(t *testing.T) {
	h, _ := setup(t)
	c := sessionCookie(login(h, "1.2.3.4", 1, tempPw, nil))
	other := sessionCookie(login(h, "1.2.3.4", 1, tempPw, nil))
	change := func(cur, next string) *httptest.ResponseRecorder {
		return do(h, "POST", "/api/auth/change-password", map[string]any{"currentPassword": cur, "newPassword": next}, c)
	}
	for _, weak := range []string{"corta", "123456789012", "aaaaaaaaaaaa", "Mate-es-genial-1", "password1234", "abcdefghijkl"} {
		if change(tempPw, weak).Code != 400 {
			t.Fatalf("debe rechazar %q", weak)
		}
	}
	if change("nope", newPw).Code != 401 {
		t.Fatal("debe exigir la actual")
	}
	rec := change(tempPw, newPw)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"mustChangePassword":false`) {
		t.Fatalf("cambio: %d %s", rec.Code, rec.Body)
	}
	if do(h, "GET", "/api/me", nil, other).Code != 401 {
		t.Fatal("las demás sesiones deben cerrarse")
	}
	if login(h, "1.2.3.4", 1, newPw, nil).Code != 200 {
		t.Fatal("la nueva contraseña debe funcionar")
	}
}

func TestSessionsCappedPerProfile(t *testing.T) {
	h, _ := setup(t)
	var first *http.Cookie
	for i := 0; i < maxSessions+2; i++ {
		c := sessionCookie(login(h, "1.2.3.4", 1, tempPw, nil))
		if i == 0 {
			first = c
		}
	}
	if do(h, "GET", "/api/me", nil, first).Code != 401 {
		t.Fatal("la sesión más vieja debe cerrarse al superar el tope")
	}
}

func TestRequiresJSONContentType(t *testing.T) {
	h, _ := setup(t)
	r := httptest.NewRequest("POST", "/api/auth/login", strings.NewReader("profileId=1&password=x"))
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	if rec.Code != 415 {
		t.Fatalf("esperaba 415, fue %d", rec.Code)
	}
}

func TestSecureModeCookieAndHeaders(t *testing.T) {
	h, _ := setupCfg(t, Config{CookieSecure: true})
	rec := login(h, "1.2.3.4", 1, tempPw, nil)
	c := sessionCookie(rec)
	if c == nil || c.Name != "__Host-wb_session" || !c.Secure || !c.HttpOnly || c.Path != "/" || c.Domain != "" || c.SameSite != http.SameSiteStrictMode {
		t.Fatalf("cookie __Host- mal formada: %+v", c)
	}
	if !strings.Contains(rec.Header().Get("Strict-Transport-Security"), "max-age=") {
		t.Fatal("falta HSTS")
	}
	if !strings.Contains(rec.Header().Get("Content-Security-Policy"), "upgrade-insecure-requests") {
		t.Fatal("falta upgrade-insecure-requests")
	}
	if do(h, "GET", "/api/me", nil, c).Code != 200 {
		t.Fatal("la sesión con cookie __Host- debe funcionar")
	}
}

func TestNoHSTSInPlainMode(t *testing.T) {
	h, _ := setup(t)
	if do(h, "GET", "/api/profiles", nil).Header().Get("Strict-Transport-Security") != "" {
		t.Fatal("HSTS en http plano rompería el desarrollo local")
	}
}

func TestHTTPSRedirectOnlyFromTrustedProxy(t *testing.T) {
	h, _ := setupCfg(t, Config{CookieSecure: true, TrustedProxyHops: 1, RedirectHTTPS: true})
	rec := req(h, "10.1.1.1", "GET", "/api/profiles", nil, map[string]string{"X-Forwarded-Proto": "http", "X-Forwarded-For": "6.6.6.6"})
	if rec.Code != http.StatusPermanentRedirect || !strings.HasPrefix(rec.Header().Get("Location"), "https://") {
		t.Fatalf("debe redirigir a https: %d %s", rec.Code, rec.Header().Get("Location"))
	}
	if rec := req(h, "10.1.1.1", "GET", "/api/profiles", nil, map[string]string{"X-Forwarded-Proto": "https", "X-Forwarded-For": "6.6.6.6"}); rec.Code != 200 {
		t.Fatalf("https no debe redirigir: %d", rec.Code)
	}
	// sin proxy de confianza el header se ignora (no es una forma de provocar redirecciones)
	h2, _ := setupCfg(t, Config{RedirectHTTPS: true})
	if rec := req(h2, "10.1.1.1", "GET", "/api/profiles", nil, map[string]string{"X-Forwarded-Proto": "http"}); rec.Code != 200 {
		t.Fatalf("sin proxy de confianza no se redirige: %d", rec.Code)
	}
}
