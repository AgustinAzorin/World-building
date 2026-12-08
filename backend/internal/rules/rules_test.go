package rules

import (
	"encoding/json"
	"strings"
	"testing"
)

func mustRules(t *testing.T) *Ruleset {
	t.Helper()
	rs, err := Default()
	if err != nil {
		t.Fatal(err)
	}
	return rs
}

func TestDataLoads(t *testing.T) {
	rs := mustRules(t)
	if len(rs.Races) < 9 || len(rs.Classes) != 12 || len(rs.Skills) != 18 {
		t.Fatalf("faltan datos: %d razas, %d clases, %d habilidades", len(rs.Races), len(rs.Classes), len(rs.Skills))
	}
}

func fighter() Choices {
	return Choices{
		Name: "Brenna", RaceID: "humano", ClassID: "guerrero", BackgroundID: "soldado", Method: "standard",
		Base:        map[string]int{"str": 15, "dex": 13, "con": 14, "int": 8, "wis": 12, "cha": 10},
		ClassSkills: []string{"percepcion", "supervivencia"},
		Picks:       map[string]string{"estilo": "defensa"},
		Equip:       map[string]string{"armadura": "mallas", "armas": "marcial-escudo", "secundaria": "hachas", "paquete": "explorador"},
		Weapons:     map[string]string{"armas/0": "espada-larga"},
	}
}

func TestFighterSheet(t *testing.T) {
	rs := mustRules(t)
	sh, probs := rs.Compute(fighter())
	if len(probs) != 0 {
		t.Fatalf("problemas inesperados: %v", probs)
	}
	// Humano suma +1 a todo: Con 14 → 15 (mod +2). PG = 10 + 2 = 12.
	if sh.HP != 12 {
		t.Errorf("PG = %d, quiero 12", sh.HP)
	}
	// Cota de mallas 16 + escudo 2 + Defensa 1 = 19.
	if sh.AC != 19 {
		t.Errorf("CA = %d, quiero 19", sh.AC)
	}
	if sh.Abilities["str"].Total != 16 || sh.Abilities["str"].Mod != 3 {
		t.Errorf("Fuerza: %+v", sh.Abilities["str"])
	}
	if !sh.Saves["str"].Prof || sh.Saves["str"].Bonus != 5 {
		t.Errorf("salvación de Fuerza: %+v", sh.Saves["str"])
	}
	var atk *AttackOut
	for i := range sh.Attacks {
		if sh.Attacks[i].Name == "Espada larga" {
			atk = &sh.Attacks[i]
		}
	}
	// +3 Fue +2 competencia = +5.
	if atk == nil || atk.Bonus != 5 {
		t.Errorf("ataque con espada larga: %+v", atk)
	}
}

func TestMissingChoicesAreProblems(t *testing.T) {
	rs := mustRules(t)
	_, probs := rs.Compute(Choices{})
	steps := map[string]bool{}
	for _, p := range probs {
		steps[p.Step] = true
	}
	for _, s := range []string{"name", "race", "class", "background", "abilities"} {
		if !steps[s] {
			t.Errorf("falta problema para el paso %s", s)
		}
	}
}

func TestAbilityMethods(t *testing.T) {
	rs := mustRules(t)
	c := fighter()
	c.Base = map[string]int{"str": 15, "dex": 15, "con": 15, "int": 8, "wis": 8, "cha": 8} // estándar inválido
	if _, probs := rs.Compute(c); !hasStep(probs, "abilities") {
		t.Error("la serie estándar repetida debería fallar")
	}
	c.Method = "pointbuy" // 9+9+9 = 27 → válido
	if _, probs := rs.Compute(c); hasStep(probs, "abilities") {
		t.Errorf("27 puntos exactos deberían valer: %v", probs)
	}
	c.Base["int"] = 15 // 36 puntos
	if _, probs := rs.Compute(c); !hasStep(probs, "abilities") {
		t.Error("más de 27 puntos debería fallar")
	}
	c.Method = "roll"
	c.Base["int"] = 19
	if _, probs := rs.Compute(c); !hasStep(probs, "abilities") {
		t.Error("19 tirado debería fallar")
	}
}

func TestRogueExpertiseAndSkillConflicts(t *testing.T) {
	rs := mustRules(t)
	c := Choices{
		Name: "Sombra", RaceID: "elfo-alto", ClassID: "picaro", BackgroundID: "criminal", Method: "standard",
		Base:        map[string]int{"str": 8, "dex": 15, "con": 12, "int": 13, "wis": 10, "cha": 14},
		ClassSkills: []string{"sigilo", "percepcion", "persuasion", "juego-manos"}, // sigilo ya viene del trasfondo, percepción de la raza
		Expertise:   []string{"sigilo", "juego-manos"},
		Equip:       map[string]string{"arma": "estoque", "distancia": "arco", "paquete": "ladron"},
		Spells:      Spells{RaceCantrip: "fire-bolt"},
	}
	if _, probs := rs.Compute(c); !hasStep(probs, "skills") {
		t.Error("elegir una habilidad repetida debería ser un problema")
	}
	c.ClassSkills = []string{"acrobacias", "perspicacia", "persuasion", "juego-manos"}
	sh, probs := rs.Compute(c)
	if len(probs) != 0 {
		t.Fatalf("problemas: %v", probs)
	}
	for _, s := range sh.Skills {
		// Des 15+2 = 17 → +3; competencia +2; pericia +2 = 7
		if s.ID == "sigilo" && s.Bonus != 7 {
			t.Errorf("Sigilo = %d, quiero 7", s.Bonus)
		}
	}
}

func TestFeatPrereqAndVariantHuman(t *testing.T) {
	rs := mustRules(t)
	c := fighter()
	c.RaceID = "humano-variante"
	c.RaceAsi = []string{"str", "con"}
	c.RaceSkills = []string{"historia"}
	c.Feat = "luchador"
	if sh, probs := rs.Compute(c); len(probs) != 0 || sh.Abilities["str"].Total != 16 {
		t.Fatalf("humano variante: %v %+v", probs, sh.Abilities["str"])
	}
	c.Base["str"] = 8
	c.Base["wis"] = 15
	if _, probs := rs.Compute(c); !hasStep(probs, "skills") {
		t.Error("Luchador con Fuerza 9 debería fallar el requisito")
	}
}

func TestInvalidPickRejected(t *testing.T) {
	rs := mustRules(t)
	c := fighter()
	c.Weapons["armas/0"] = "daga" // no es arma marcial
	if _, probs := rs.Compute(c); !hasStep(probs, "equipment") {
		t.Error("un arma que no es marcial no debería aceptarse")
	}
}

func TestSorcererDraconicAC(t *testing.T) {
	rs := mustRules(t)
	c := Choices{
		Name: "Ember", RaceID: "draconido", ClassID: "hechicero", BackgroundID: "noble", Method: "standard",
		Base:        map[string]int{"str": 8, "dex": 14, "con": 13, "int": 10, "wis": 12, "cha": 15},
		ClassSkills: []string{"arcanos", "intimidacion"},
		Picks:       map[string]string{"origen": "draconico", "linaje-draconico": "rojo"},
		Equip:       map[string]string{"arma": "ballesta", "foco": "arcano", "paquete": "explorador"},
		Spells:      Spells{Cantrips: []string{"fire-bolt", "ray-of-frost", "mage-hand", "prestidigitation"}, List: []string{"magic-missile", "shield"}},
	}
	sh, probs := rs.Compute(c)
	if len(probs) != 0 {
		t.Fatalf("problemas: %v", probs)
	}
	// 13 + Des(+2) = 15; PG = 6 + Con(+1) + 1 = 8.
	if sh.AC != 15 || sh.HP != 8 {
		t.Errorf("CA %d (15) PG %d (8)", sh.AC, sh.HP)
	}
}

func TestStoryValidation(t *testing.T) {
	rs := mustRules(t)
	c := fighter()
	c.Story = Bio{Alignment: "lb", Age: "25", Backstory: "Soldado retirado."}
	sh, probs := rs.Compute(c)
	if len(probs) != 0 || sh.Alignment != "Legal bueno" {
		t.Fatalf("historia válida: %v %q", probs, sh.Alignment)
	}
	c.Story.Alignment = "inventado"
	if _, probs := rs.Compute(c); !hasStep(probs, "story") {
		t.Error("un alineamiento inexistente debería fallar")
	}
	c.Story = Bio{Age: "veinte"}
	if _, probs := rs.Compute(c); !hasStep(probs, "look") {
		t.Error("una edad con letras debería fallar")
	}
	c.Story = Bio{Age: "27", Height: "175", Weight: "70"}
	if _, probs := rs.Compute(c); len(probs) != 0 {
		t.Errorf("medidas numéricas deberían valer: %v", probs)
	}
	c.Story = Bio{Backstory: strings.Repeat("á", 3001)}
	if _, probs := rs.Compute(c); !hasStep(probs, "story") {
		t.Error("una historia de más de 3000 caracteres debería fallar")
	}
}

func TestMod(t *testing.T) {
	for score, want := range map[int]int{8: -1, 9: -1, 10: 0, 11: 0, 12: 1, 15: 2, 16: 3, 7: -2, 1: -5, 20: 5} {
		if got := mod(score); got != want {
			t.Errorf("mod(%d)=%d, quiero %d", score, got, want)
		}
	}
}

func hasStep(probs []Problem, step string) bool {
	for _, p := range probs {
		if p.Step == step {
			return true
		}
	}
	return false
}

func wizard() Choices {
	return Choices{
		Name: "Ilyra", RaceID: "humano", ClassID: "mago", BackgroundID: "sabio", Method: "standard",
		Base:        map[string]int{"str": 8, "dex": 14, "con": 13, "int": 15, "wis": 12, "cha": 10},
		ClassSkills: []string{"investigacion", "medicina"},
		Equip:       map[string]string{"arma": "baston", "foco": "arcano", "paquete": "erudito"},
		Spells: Spells{
			Cantrips: []string{"fire-bolt", "mage-hand", "light"},
			List:     []string{"magic-missile", "shield", "mage-armor", "sleep", "detect-magic", "identify"},
			Prepared: []string{"magic-missile", "shield", "mage-armor", "sleep"},
		},
	}
}

func TestWizardSpells(t *testing.T) {
	rs := mustRules(t)
	c := wizard()
	sh, probs := rs.Compute(c)
	if len(probs) != 0 {
		t.Fatalf("mago válido: %v", probs)
	}
	sc := sh.Spellcasting
	// Humano: Int 15+1 = 16 (+3). CD = 8 + 2 + 3 = 13, ataque +5, prepara 3+1 = 4.
	if sc == nil || sc.DC != 13 || sc.Attack != 5 || sc.Slots != 2 || sc.PrepareMax != 4 || len(sc.Cantrips) != 3 || len(sc.Spells) != 6 {
		t.Fatalf("hoja de hechizos: %+v", sc)
	}

	c.Spells.Prepared = []string{"magic-missile", "shield", "sleep"} // 3 de 4
	if _, probs := rs.Compute(c); !hasStep(probs, "spells") {
		t.Error("preparar menos hechizos de los permitidos debería avisar")
	}
	c = wizard()
	c.Spells.Prepared = []string{"magic-missile", "shield", "mage-armor", "fog-cloud"}
	if _, probs := rs.Compute(c); !hasStep(probs, "spells") {
		t.Error("preparar un hechizo que no está en el libro debería fallar")
	}
	c = wizard()
	c.Spells.Cantrips = []string{"fire-bolt", "mage-hand", "sacred-flame"} // truco de clérigo
	if _, probs := rs.Compute(c); !hasStep(probs, "spells") {
		t.Error("un truco fuera de la lista de la clase debería fallar")
	}
	c = wizard()
	c.Spells.List[0] = "sleep" // repetido
	if _, probs := rs.Compute(c); !hasStep(probs, "spells") {
		t.Error("un hechizo repetido debería fallar")
	}
	c = wizard()
	c.Spells.List[0] = "fire-bolt" // truco donde va un hechizo de nivel 1
	if _, probs := rs.Compute(c); !hasStep(probs, "spells") {
		t.Error("un truco no cuenta como hechizo de nivel 1")
	}
}

func TestClericAndWarlockSpellExtras(t *testing.T) {
	rs := mustRules(t)
	c := Choices{
		Name: "Mara", RaceID: "humano", ClassID: "clerigo", BackgroundID: "acolito", Method: "standard",
		Base:        map[string]int{"str": 10, "dex": 8, "con": 13, "int": 12, "wis": 15, "cha": 14},
		ClassSkills: []string{"medicina", "persuasion"},
		Picks:       map[string]string{"dominio": "vida"},
		Equip:       map[string]string{"arma": "maza", "armadura": "escamas", "distancia": "ballesta", "paquete": "sacerdote"},
		Spells: Spells{
			Cantrips: []string{"sacred-flame", "guidance", "light"},
			// Sab 15+1 = 16 (+3): prepara 4, más Bendecir y Curar heridas siempre preparados.
			List: []string{"healing-word", "guiding-bolt", "shield-of-faith", "sanctuary"},
		},
	}
	sh, probs := rs.Compute(c)
	if len(probs) != 0 {
		t.Fatalf("clérigo válido: %v", probs)
	}
	if n := len(sh.Spellcasting.Spells); n != 6 || !sh.Spellcasting.Spells[0].Always {
		t.Errorf("el dominio debería sumar 2 hechizos siempre preparados: %d", n)
	}
	c.Spells.List[0] = "bless" // ya lo tiene por el dominio
	if _, probs := rs.Compute(c); !hasStep(probs, "spells") {
		t.Error("elegir un hechizo que el dominio ya da debería avisar")
	}

	lock := Choices{
		Name: "Vex", RaceID: "humano", ClassID: "brujo", BackgroundID: "noble", Method: "standard",
		Base:        map[string]int{"str": 8, "dex": 13, "con": 14, "int": 10, "wis": 12, "cha": 15},
		ClassSkills: []string{"arcanos", "enganio"},
		Picks:       map[string]string{"patron": "infernal"},
		Equip:       map[string]string{"arma": "ballesta", "foco": "arcano", "paquete": "erudito", "extra": "simple"}, Weapons: map[string]string{"extra/0": "daga"},
		Spells: Spells{Cantrips: []string{"eldritch-blast", "mage-hand"}, List: []string{"hex", "burning-hands"}},
	}
	sh, probs = rs.Compute(lock)
	if len(probs) != 0 {
		t.Fatalf("brujo válido (Manos ardientes viene del patrón infernal): %v", probs)
	}
	if !sh.Spellcasting.Pact || sh.Spellcasting.Slots != 1 {
		t.Errorf("el brujo tiene 1 espacio de pacto: %+v", sh.Spellcasting)
	}
	lock.Picks["patron"] = ""
	if _, probs := rs.Compute(lock); !hasStep(probs, "spells") {
		t.Error("sin patrón infernal, Manos ardientes no está en la lista del brujo")
	}
}

func TestRaceCantripAndNonCasters(t *testing.T) {
	rs := mustRules(t)
	// Un guerrero sin magia no pide nada y la hoja no trae bloque de hechizos.
	if sh, probs := rs.Compute(fighter()); len(probs) != 0 || sh.Spellcasting != nil {
		t.Fatalf("guerrero: %v %+v", probs, sh.Spellcasting)
	}
	// Elfo alto guerrero: el truco de mago es obligatorio y no puede repetir el de la clase.
	c := fighter()
	c.RaceID = "elfo-alto"
	c.ClassSkills = []string{"acrobacias", "supervivencia"}
	if _, probs := rs.Compute(c); !hasStep(probs, "spells") {
		t.Fatal("el elfo alto debería tener que elegir un truco")
	}
	c.Spells.RaceCantrip = "sacred-flame" // no es de mago
	if _, probs := rs.Compute(c); !hasStep(probs, "spells") {
		t.Error("el truco de elfo alto tiene que ser de la lista de mago")
	}
	c.Spells.RaceCantrip = "light"
	sh, probs := rs.Compute(c)
	if len(probs) != 0 || sh.Spellcasting == nil || sh.Spellcasting.Mode != "race" || len(sh.Spellcasting.Cantrips) != 1 {
		t.Fatalf("elfo alto con truco: %v %+v", probs, sh.Spellcasting)
	}
	// Tiefling: Taumaturgia viene fija, no hay que elegir.
	c = fighter()
	c.RaceID = "tiefling"
	if sh, probs := rs.Compute(c); len(probs) != 0 || sh.Spellcasting == nil || sh.Spellcasting.Cantrips[0].ID != "thaumaturgy" {
		t.Fatalf("tiefling: %v %+v", probs, sh.Spellcasting)
	}
	// Las elecciones de hechizos de una clase sin magia se ignoran.
	c = fighter()
	c.Spells = Spells{Cantrips: []string{"fire-bolt"}, List: []string{"sleep"}}
	if sh, probs := rs.Compute(c); len(probs) != 0 || sh.Spellcasting != nil {
		t.Errorf("hechizos ignorados en una clase sin magia: %v", probs)
	}
}

// Una hoja a medio armar (solo la raza) no debe serializar listas como null:
// el frontend les hace .length y la página se rompía al elegir raza.
func TestPartialSheetHasNoNullLists(t *testing.T) {
	rs := mustRules(t)
	for _, r := range rs.Races {
		sh, _ := rs.Compute(Choices{RaceID: r.ID})
		b, err := json.Marshal(sh)
		if err != nil {
			t.Fatal(err)
		}
		var m map[string]any
		json.Unmarshal(b, &m)
		for _, k := range []string{"features", "attacks", "items", "skills"} {
			if m[k] == nil {
				t.Errorf("raza %s: %q es null", r.ID, k)
			}
		}
	}
}
