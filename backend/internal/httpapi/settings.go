package httpapi

import (
	"net/http"

	"worldbuilding/internal/rules"
)

var abilityMethods = map[string]string{
	"standard": "serie estándar", "pointbuy": "compra de puntos", "roll": "tirada de dados",
}

// abilityMethod devuelve el método que el DM definió para la mesa (por defecto, la serie estándar).
func (s *Server) abilityMethod() string {
	v, err := s.store.GetSetting("ability_method")
	if err != nil || abilityMethods[v] == "" {
		return "standard"
	}
	return v
}

// methodProblem avisa si el personaje usa un método distinto del que fijó el DM.
// Un personaje ya guardado conserva su método (keep) aunque el DM lo cambie después.
func (s *Server) methodProblem(method, keep string) *rules.Problem {
	want := s.abilityMethod()
	if method == want || (keep != "" && method == keep) {
		return nil
	}
	return &rules.Problem{Step: "abilities", Msg: "Tu DM definió que los atributos se eligen con " + abilityMethods[want]}
}

func (s *Server) getSettings(w http.ResponseWriter, r *http.Request) {
	if s.user(w, r) == nil {
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"abilityMethod": s.abilityMethod()})
}

func (s *Server) putSettings(w http.ResponseWriter, r *http.Request) {
	if s.dm(w, r) == nil {
		return
	}
	var req struct {
		AbilityMethod string `json:"abilityMethod"`
	}
	if !decode(w, r, &req) {
		return
	}
	if abilityMethods[req.AbilityMethod] == "" {
		writeErr(w, http.StatusBadRequest, "Método inválido")
		return
	}
	if err := s.store.SetSetting("ability_method", req.AbilityMethod); err != nil {
		writeErr(w, http.StatusInternalServerError, "Error interno")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"abilityMethod": req.AbilityMethod})
}
