package httpapi

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"worldbuilding/internal/auth"
	"worldbuilding/internal/db"
)

type env struct {
	h              http.Handler
	store          *db.Store
	mate, euge, dm *http.Cookie
	artDir         string
}

func setupGame(t *testing.T) env {
	t.Helper()
	artDir := t.TempDir()
	h, store := setupCfg(t, Config{ArtDir: artDir})
	hash, _ := auth.HashPassword(tempPw)
	if err := store.CreateProfile("Euge", "player", "#7a6bb0", "moon", hash); err != nil {
		t.Fatal(err)
	}
	e := env{h: h, store: store, artDir: artDir}
	for _, id := range []int64{1, 2, 3} {
		store.SetPassword(id, hash, false) // ya eligieron su contraseña
	}
	ck := func(id int64) *http.Cookie {
		c := sessionCookie(login(h, "9.9.9.9", id, tempPw, nil))
		if c == nil {
			t.Fatalf("login %d falló", id)
		}
		return c
	}
	e.mate, e.dm, e.euge = ck(1), ck(2), ck(3)
	return e
}

func validChars() map[string]any {
	return map[string]any{
		"name": "Brenna", "raceId": "humano", "classId": "guerrero", "backgroundId": "soldado", "method": "standard",
		"base":        map[string]int{"str": 15, "dex": 13, "con": 14, "int": 8, "wis": 12, "cha": 10},
		"classSkills": []string{"percepcion", "supervivencia"},
		"choices":     map[string]string{"estilo": "defensa"},
		"equip":       map[string]string{"armadura": "mallas", "armas": "marcial-escudo", "secundaria": "hachas", "paquete": "explorador"},
		"weapons":     map[string]string{"armas/0": "espada-larga"},
	}
}

func create(t *testing.T, e env, c *http.Cookie) int64 {
	t.Helper()
	rec := do(e.h, "POST", "/api/characters", validChars(), c)
	if rec.Code != http.StatusCreated {
		t.Fatalf("crear: %d %s", rec.Code, rec.Body)
	}
	var out struct{ ID int64 }
	json.Unmarshal(rec.Body.Bytes(), &out)
	return out.ID
}

func TestCharactersRequireLogin(t *testing.T) {
	e := setupGame(t)
	for _, p := range []string{"/api/rules", "/api/characters", "/api/dm/characters", "/api/art"} {
		if rec := do(e.h, "GET", p, nil); rec.Code != 401 {
			t.Errorf("%s sin sesión = %d", p, rec.Code)
		}
	}
}

func TestCreateAndPermissions(t *testing.T) {
	e := setupGame(t)
	id := create(t, e, e.mate)
	path := "/api/characters/" + itoa(id)

	rec := do(e.h, "GET", path, nil, e.mate)
	var got characterOut
	json.Unmarshal(rec.Body.Bytes(), &got)
	if rec.Code != 200 || got.Sheet.HP != 12 || got.Sheet.AC != 19 || len(got.Problems) != 0 {
		t.Fatalf("hoja: %d %+v", rec.Code, got.Sheet)
	}
	if do(e.h, "GET", path, nil, e.euge).Code != 404 {
		t.Error("otro jugador no debería ver el personaje")
	}
	if do(e.h, "GET", path, nil, e.dm).Code != 200 {
		t.Error("el DM debería ver el personaje")
	}
	if do(e.h, "PUT", path, validChars(), e.dm).Code != 404 {
		t.Error("el DM no edita personajes ajenos")
	}
	if do(e.h, "DELETE", path, nil, e.euge).Code != 404 {
		t.Error("otro jugador no borra")
	}
	if do(e.h, "GET", "/api/dm/characters", nil, e.mate).Code != 403 {
		t.Error("un jugador no ve la lista del DM")
	}
	rec = do(e.h, "GET", "/api/dm/characters", nil, e.dm)
	var all []characterOut
	json.Unmarshal(rec.Body.Bytes(), &all)
	if len(all) != 1 || all[0].Owner != "Mate" {
		t.Errorf("lista del DM: %+v", all)
	}
	mine := do(e.h, "GET", "/api/characters", nil, e.euge)
	if mine.Body.String() != "[]\n" {
		t.Errorf("Euge no debería tener personajes: %s", mine.Body)
	}
	if do(e.h, "POST", "/api/characters", validChars(), e.dm).Code != 403 {
		t.Error("el DM no crea personajes jugadores")
	}
	// editar el propio
	c := validChars()
	c["name"] = "Brenna la Fuerte"
	if rec := do(e.h, "PUT", path, c, e.mate); rec.Code != 200 {
		t.Fatalf("editar: %d %s", rec.Code, rec.Body)
	}
	if do(e.h, "DELETE", path, nil, e.mate).Code != 204 || do(e.h, "GET", path, nil, e.mate).Code != 404 {
		t.Error("borrar el propio")
	}
}

func TestInvalidCharacterRejected(t *testing.T) {
	e := setupGame(t)
	c := validChars()
	c["classSkills"] = []string{"percepcion"} // faltan
	rec := do(e.h, "POST", "/api/characters", c, e.mate)
	if rec.Code != 422 {
		t.Fatalf("esperaba 422, vino %d", rec.Code)
	}
	// la vista previa tolera elecciones incompletas
	rec = do(e.h, "POST", "/api/characters/preview", map[string]any{"name": "X"}, e.mate)
	if rec.Code != 200 {
		t.Fatalf("preview: %d", rec.Code)
	}
}

func TestCharacterBodyMustBeJSON(t *testing.T) {
	e := setupGame(t)
	r := httptest.NewRequest("POST", "/api/characters", bytes.NewBufferString("name=x"))
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	r.AddCookie(e.mate)
	rec := httptest.NewRecorder()
	e.h.ServeHTTP(rec, r)
	if rec.Code != 415 {
		t.Errorf("esperaba 415, vino %d", rec.Code)
	}
}

func upload(h http.Handler, path string, data []byte, xhr bool, c *http.Cookie) *httptest.ResponseRecorder {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, _ := mw.CreateFormFile("file", "x.png")
	fw.Write(data)
	mw.Close()
	r := httptest.NewRequest("POST", path, &buf)
	r.Header.Set("Content-Type", mw.FormDataContentType())
	if xhr {
		r.Header.Set("X-Requested-With", "wb")
	}
	r.AddCookie(c)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	return rec
}

// PNG mínimo válido de 1x1.
var tinyPNG = []byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 'I', 'H', 'D', 'R', 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89}

func TestArtUploadFlow(t *testing.T) {
	e := setupGame(t)
	path := "/api/dm/art/race/elfo-alto"

	if upload(e.h, path, tinyPNG, true, e.mate).Code != 403 {
		t.Error("un jugador no sube ilustraciones")
	}
	if upload(e.h, path, tinyPNG, false, e.dm).Code != 400 {
		t.Error("sin X-Requested-With debería rechazarse")
	}
	if upload(e.h, "/api/dm/art/race/no-existe", tinyPNG, true, e.dm).Code != 404 {
		t.Error("opción inexistente")
	}
	if rec := upload(e.h, path, []byte("<svg onload=alert(1)>"), true, e.dm); rec.Code != 415 {
		t.Errorf("SVG/no imagen = %d", rec.Code)
	}
	big := append(append([]byte{}, tinyPNG...), make([]byte, maxArtSize)...)
	if rec := upload(e.h, path, big, true, e.dm); rec.Code != 413 {
		t.Errorf("imagen enorme = %d", rec.Code)
	}
	if rec := upload(e.h, path, tinyPNG, true, e.dm); rec.Code != 200 {
		t.Fatalf("subir: %d %s", rec.Code, rec.Body)
	}
	first, _ := os.ReadDir(e.artDir)
	if len(first) != 1 {
		t.Fatalf("debería haber 1 archivo, hay %d", len(first))
	}
	rec := do(e.h, "GET", "/api/art/race/elfo-alto", nil, e.mate)
	if rec.Code != 200 || rec.Header().Get("Content-Type") != "image/png" || rec.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("descarga: %d %v", rec.Code, rec.Header())
	}
	list := do(e.h, "GET", "/api/art", nil, e.mate)
	if !bytes.Contains(list.Body.Bytes(), []byte("elfo-alto")) {
		t.Errorf("listado: %s", list.Body)
	}
	// reemplazar borra el archivo anterior
	if rec := upload(e.h, path, tinyPNG, true, e.dm); rec.Code != 200 {
		t.Fatal(rec.Code)
	}
	again, _ := os.ReadDir(e.artDir)
	if len(again) != 1 || again[0].Name() == first[0].Name() {
		t.Errorf("el reemplazo debería dejar un solo archivo nuevo: %v", again)
	}
	if do(e.h, "DELETE", "/api/dm/art/race/elfo-alto", nil, e.mate).Code != 403 {
		t.Error("jugador no borra arte")
	}
	if do(e.h, "DELETE", "/api/dm/art/race/elfo-alto", nil, e.dm).Code != 204 {
		t.Error("el DM borra arte")
	}
	if m, _ := filepath.Glob(filepath.Join(e.artDir, "*")); len(m) != 0 {
		t.Errorf("quedó el archivo: %v", m)
	}
	if do(e.h, "GET", "/api/art/race/elfo-alto", nil, e.mate).Code != 404 {
		t.Error("tras borrar debería dar 404")
	}
}

func itoa(n int64) string { b, _ := json.Marshal(n); return string(b) }

func TestDMChoosesAbilityMethod(t *testing.T) {
	e := setupGame(t)
	var got map[string]string
	rec := do(e.h, "GET", "/api/settings", nil, e.mate)
	json.Unmarshal(rec.Body.Bytes(), &got)
	if got["abilityMethod"] != "standard" {
		t.Fatalf("por defecto debería ser la serie estándar: %v", got)
	}
	if do(e.h, "PUT", "/api/dm/settings", map[string]string{"abilityMethod": "roll"}, e.mate).Code != 403 {
		t.Error("un jugador no cambia el método")
	}
	if do(e.h, "PUT", "/api/dm/settings", map[string]string{"abilityMethod": "inventado"}, e.dm).Code != 400 {
		t.Error("método inválido")
	}
	id := create(t, e, e.mate) // creado con la serie estándar

	if do(e.h, "PUT", "/api/dm/settings", map[string]string{"abilityMethod": "pointbuy"}, e.dm).Code != 200 {
		t.Fatal("el DM debería poder cambiarlo")
	}
	// Un personaje nuevo con otro método se rechaza, también en la vista previa.
	if rec := do(e.h, "POST", "/api/characters", validChars(), e.euge); rec.Code != 422 {
		t.Errorf("método distinto al del DM = %d", rec.Code)
	}
	prev := do(e.h, "POST", "/api/characters/preview", validChars(), e.euge)
	if !bytes.Contains(prev.Body.Bytes(), []byte("Tu DM definió")) {
		t.Errorf("la vista previa debería avisar: %s", prev.Body)
	}
	// Compra de puntos válida (27 puntos exactos: 15,15,15,8,8,8).
	c := validChars()
	c["method"] = "pointbuy"
	c["base"] = map[string]int{"str": 15, "dex": 13, "con": 14, "int": 8, "wis": 8, "cha": 8} // 9+5+7 = 21
	if rec := do(e.h, "POST", "/api/characters", c, e.euge); rec.Code != http.StatusCreated {
		t.Errorf("con el método del DM debería crear: %d %s", rec.Code, rec.Body)
	}
	// El personaje viejo conserva su método al editarse.
	if rec := do(e.h, "PUT", "/api/characters/"+itoa(id), validChars(), e.mate); rec.Code != 200 {
		t.Errorf("editar con su método original: %d %s", rec.Code, rec.Body)
	}
}

func TestPortraitFlow(t *testing.T) {
	e := setupGame(t)
	id := create(t, e, e.mate)
	path := "/api/characters/" + itoa(id) + "/portrait"

	if do(e.h, "GET", path, nil, e.mate).Code != 404 {
		t.Error("sin retrato debería dar 404")
	}
	if upload(e.h, path, tinyPNG, true, e.euge).Code != 404 {
		t.Error("otro jugador no sube retratos ajenos")
	}
	if upload(e.h, path, tinyPNG, true, e.dm).Code != 404 {
		t.Error("el DM no sube retratos ajenos")
	}
	if upload(e.h, path, tinyPNG, false, e.mate).Code != 400 {
		t.Error("sin X-Requested-With debería rechazarse")
	}
	if upload(e.h, path, []byte("<svg onload=alert(1)>"), true, e.mate).Code != 415 {
		t.Error("SVG debería rechazarse")
	}
	if rec := upload(e.h, path, tinyPNG, true, e.mate); rec.Code != 200 {
		t.Fatalf("subir: %d %s", rec.Code, rec.Body)
	}
	if rec := upload(e.h, path, tinyPNG, true, e.mate); rec.Code != 200 {
		t.Fatal(rec.Code)
	}
	if m, _ := filepath.Glob(filepath.Join(e.artDir, "*")); len(m) != 1 {
		t.Errorf("el reemplazo debería dejar un solo archivo: %v", m)
	}
	if do(e.h, "GET", path, nil, e.mate).Code != 200 || do(e.h, "GET", path, nil, e.dm).Code != 200 {
		t.Error("dueño y DM ven el retrato")
	}
	if do(e.h, "GET", path, nil, e.euge).Code != 404 {
		t.Error("otro jugador no ve el retrato")
	}
	var got characterOut
	json.Unmarshal(do(e.h, "GET", "/api/characters/"+itoa(id), nil, e.mate).Body.Bytes(), &got)
	if got.Portrait == "" {
		t.Error("el personaje debería informar su retrato")
	}
	if do(e.h, "DELETE", path, nil, e.euge).Code != 404 {
		t.Error("otro jugador no borra el retrato")
	}
	if do(e.h, "DELETE", path, nil, e.mate).Code != 204 {
		t.Error("el dueño borra el retrato")
	}
	if m, _ := filepath.Glob(filepath.Join(e.artDir, "*")); len(m) != 0 {
		t.Errorf("quedó el archivo: %v", m)
	}
	// borrar el personaje limpia el archivo
	upload(e.h, path, tinyPNG, true, e.mate)
	if do(e.h, "DELETE", "/api/characters/"+itoa(id), nil, e.mate).Code != 204 {
		t.Fatal("borrar personaje")
	}
	if m, _ := filepath.Glob(filepath.Join(e.artDir, "*")); len(m) != 0 {
		t.Errorf("quedó el retrato huérfano: %v", m)
	}
}

func TestStoryIsSavedAndValidated(t *testing.T) {
	e := setupGame(t)
	c := validChars()
	c["story"] = map[string]any{"alignment": "nb", "age": "30", "backstory": "Crecí en la frontera."}
	rec := do(e.h, "POST", "/api/characters", c, e.mate)
	if rec.Code != http.StatusCreated {
		t.Fatalf("crear: %d %s", rec.Code, rec.Body)
	}
	var got characterOut
	json.Unmarshal(rec.Body.Bytes(), &got)
	if got.Choices.Story.Backstory != "Crecí en la frontera." || got.Sheet.Alignment != "Neutral bueno" {
		t.Errorf("historia no guardada: %+v", got.Choices.Story)
	}
	c["story"] = map[string]any{"alignment": "xx"}
	if do(e.h, "POST", "/api/characters", c, e.mate).Code != 422 {
		t.Error("alineamiento inválido debería dar 422")
	}
}
