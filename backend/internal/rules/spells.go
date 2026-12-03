package rules

import (
	"fmt"
	"sort"
)

// Spell es un hechizo del SRD (solo trucos y nivel 1: el asistente crea personajes de nivel 1).
type Spell struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	Level   int      `json:"level"`
	School  string   `json:"school"`
	Time    string   `json:"time"`
	Range   string   `json:"range"`
	Comp    string   `json:"comp"`
	Dur     string   `json:"dur"`
	Desc    string   `json:"desc"`
	Ritual  bool     `json:"ritual,omitempty"`
	Conc    bool     `json:"conc,omitempty"`
	Classes []string `json:"classes,omitempty"`
}

// Spellcasting describe cómo lanza hechizos una clase en nivel 1.
//   - known: conoce exactamente Count hechizos.
//   - prepared: prepara (mod. de característica + nivel) hechizos de toda su lista.
//   - book: anota Count hechizos en su libro y prepara (mod. + nivel) de ellos.
type Spellcasting struct {
	Cantrips int    `json:"cantrips"`
	Mode     string `json:"mode"`
	Count    int    `json:"count,omitempty"`
	Slots    int    `json:"slots"`
	Pact     bool   `json:"pact,omitempty"`
}

// RaceSpell es el truco que da una raza: uno fijo, o uno a elegir de la lista de una clase.
type RaceSpell struct {
	Ability string   `json:"ability"`
	Choose  string   `json:"choose,omitempty"`
	Fixed   []string `json:"fixed,omitempty"`
}

// Spells son las elecciones de hechizos del jugador.
type Spells struct {
	Cantrips    []string `json:"cantrips"`
	List        []string `json:"list"`     // conocidos, preparados o libro, según la clase
	Prepared    []string `json:"prepared"` // solo mago: cuáles del libro prepara
	RaceCantrip string   `json:"raceCantrip"`
}

type SpellOut struct {
	Spell
	Source   string `json:"source"`
	Prepared bool   `json:"prepared"`
	Always   bool   `json:"always,omitempty"`
}

type SpellcastingOut struct {
	Ability     string     `json:"ability"`
	AbilityName string     `json:"abilityName"`
	DC          int        `json:"dc"`
	Attack      int        `json:"attack"`
	Mode        string     `json:"mode"` // known | prepared | book | race (solo un truco de raza)
	Slots       int        `json:"slots"`
	Pact        bool       `json:"pact,omitempty"`
	Cantrips    []SpellOut `json:"cantrips"`
	Spells      []SpellOut `json:"spells"`
	PrepareMax  int        `json:"prepareMax,omitempty"`
}

func (rs *Ruleset) Spell(id string) *Spell { return rs.spells[id] }

// SpellCounts dice cuántos hechizos de nivel 1 debe elegir una clase (list) y cuántos preparar (prepare, solo mago).
func SpellCounts(sp *Spellcasting, abilityMod int) (list, prepare int) {
	prep := max(1, abilityMod+1)
	switch sp.Mode {
	case "known":
		return sp.Count, 0
	case "book":
		return sp.Count, prep
	default:
		return prep, 0
	}
}

func selectedOptions(chs []Choice, picks map[string]string) []Option {
	var out []Option
	for _, ch := range chs {
		for _, o := range ch.Options {
			if o.ID == picks[ch.ID] {
				out = append(out, o)
			}
		}
	}
	return out
}

func (rs *Ruleset) spellcasting(c Choices, race *Race, class *Class, sh Sheet, add func(step, msg string)) *SpellcastingOut {
	var sp *Spellcasting
	if class != nil {
		sp = class.Spellcasting
	}
	var rsp *RaceSpell
	if race != nil {
		rsp = race.Spell
	}
	if sp == nil && rsp == nil {
		return nil
	}

	out := &SpellcastingOut{Mode: "race", Cantrips: []SpellOut{}, Spells: []SpellOut{}}
	ability := ""
	if sp != nil {
		ability = class.Caster
		out.Mode, out.Slots, out.Pact = sp.Mode, sp.Slots, sp.Pact
	} else {
		ability = rsp.Ability
	}
	out.Ability, out.AbilityName = ability, AbilityName(ability)
	out.DC = 8 + sh.ProfBonus + sh.Abilities[ability].Mod
	out.Attack = sh.ProfBonus + sh.Abilities[ability].Mod

	var granted, expanded []string
	if class != nil {
		for _, o := range selectedOptions(class.Choices, c.Picks) {
			granted = append(granted, o.Granted...)
			expanded = append(expanded, o.Expanded...)
		}
	}
	inList := func(s *Spell) bool {
		return class != nil && (contains(s.Classes, class.ID) || contains(expanded, s.ID))
	}
	have := map[string]bool{}
	put := func(s *Spell, source string, prepared, always bool) {
		dst := &out.Spells
		if s.Level == 0 {
			dst = &out.Cantrips
		}
		so := s.copyForSheet()
		*dst = append(*dst, SpellOut{Spell: so, Source: source, Prepared: prepared, Always: always})
		have[s.ID] = true
	}

	// pick valida una lista de ids: existen, son del nivel pedido, están en la lista de la clase y no se repiten.
	pick := func(ids []string, level int, label string, ok func(*Spell) bool) []*Spell {
		var res []*Spell
		seen := map[string]bool{}
		for _, id := range ids {
			s := rs.Spell(id)
			switch {
			case s == nil || s.Level != level:
				add("spells", fmt.Sprintf("%s: hechizo inválido", label))
			case !ok(s):
				add("spells", fmt.Sprintf("%s: %s no está en la lista de tu clase", label, s.Name))
			case seen[id]:
				add("spells", fmt.Sprintf("%s: elegiste %s dos veces", label, s.Name))
			default:
				seen[id] = true
				res = append(res, s)
			}
		}
		return res
	}

	if sp != nil {
		sc := c.Spells
		// Trucos.
		if len(sc.Cantrips) != sp.Cantrips {
			add("spells", fmt.Sprintf("Elegí %d trucos (llevás %d)", sp.Cantrips, len(sc.Cantrips)))
		}
		for _, s := range pick(sc.Cantrips, 0, "Trucos", inList) {
			put(s, class.Name, true, false)
		}

		// Hechizos de nivel 1.
		listN, prepN := SpellCounts(sp, sh.Abilities[ability].Mod)
		out.PrepareMax = prepN
		if sp.Mode == "prepared" {
			out.PrepareMax = listN
		}
		for _, id := range granted {
			if s := rs.Spell(id); s != nil {
				put(s, class.Name+" (siempre preparado)", true, true)
			}
		}
		label := map[string]string{"known": "Hechizos conocidos", "prepared": "Hechizos preparados", "book": "Libro de conjuros"}[sp.Mode]
		if len(sc.List) != listN {
			add("spells", fmt.Sprintf("Elegí %d hechizos de nivel 1 (llevás %d)", listN, len(sc.List)))
		}
		chosen := pick(sc.List, 1, label, func(s *Spell) bool {
			if contains(granted, s.ID) {
				return false
			}
			return inList(s)
		})
		prepared := map[string]bool{}
		switch sp.Mode {
		case "book":
			if len(sc.Prepared) != prepN || !distinct(sc.Prepared) {
				add("spells", fmt.Sprintf("Preparás %d hechizos de tu libro (llevás %d)", prepN, len(sc.Prepared)))
			}
			for _, id := range sc.Prepared {
				if !contains(sc.List, id) {
					add("spells", "Solo podés preparar hechizos que estén en tu libro")
					break
				}
				prepared[id] = true
			}
		default:
			for _, s := range chosen {
				prepared[s.ID] = true
			}
		}
		for _, s := range chosen {
			put(s, class.Name, prepared[s.ID], false)
		}
	}

	// Truco de raza.
	if rsp != nil {
		src := "Raza"
		if race != nil {
			src = race.Name
		}
		for _, id := range rsp.Fixed {
			if s := rs.Spell(id); s != nil && !have[id] {
				put(s, src, true, true)
			}
		}
		if rsp.Choose != "" {
			s := rs.Spell(c.Spells.RaceCantrip)
			switch {
			case c.Spells.RaceCantrip == "":
				add("spells", fmt.Sprintf("Elegí el truco de mago que te da tu raza (%s)", src))
			case s == nil || s.Level != 0 || !contains(s.Classes, rsp.Choose):
				add("spells", "El truco de tu raza tiene que ser de la lista de mago")
			case have[s.ID]:
				add("spells", fmt.Sprintf("Ya conocés %s: elegí otro truco para tu raza", s.Name))
			default:
				put(s, src, true, true)
			}
		}
	}

	alwaysFirst := func(l []SpellOut) {
		sort.SliceStable(l, func(i, j int) bool { return l[i].Always && !l[j].Always })
	}
	alwaysFirst(out.Spells)
	return out
}

func (s *Spell) copyForSheet() Spell {
	c := *s
	c.Classes = nil
	return c
}

func (rs *Ruleset) checkSpells() error {
	for i := range rs.Spells {
		s := &rs.Spells[i]
		if s.Level < 0 || s.Level > 1 {
			return fmt.Errorf("hechizo %s: nivel %d fuera de lo que soporta el nivel 1", s.ID, s.Level)
		}
		for _, k := range s.Classes {
			if rs.classes[k] == nil || rs.classes[k].Spellcasting == nil {
				return fmt.Errorf("hechizo %s: clase %q desconocida o sin magia", s.ID, k)
			}
		}
	}
	for _, cl := range rs.Classes {
		if cl.Spellcasting == nil {
			continue
		}
		if !validAbilityKey(cl.Caster) {
			return fmt.Errorf("clase %s: lanza hechizos pero no tiene característica de lanzamiento", cl.ID)
		}
		cantrips, lvl1 := 0, 0
		for _, s := range rs.Spells {
			if contains(s.Classes, cl.ID) {
				if s.Level == 0 {
					cantrips++
				} else {
					lvl1++
				}
			}
		}
		if cantrips < cl.Spellcasting.Cantrips || lvl1 < cl.Spellcasting.Count {
			return fmt.Errorf("clase %s: faltan hechizos en su lista (%d trucos, %d de nivel 1)", cl.ID, cantrips, lvl1)
		}
		for _, ch := range cl.Choices {
			for _, o := range ch.Options {
				for _, id := range append(append([]string{}, o.Granted...), o.Expanded...) {
					if rs.spells[id] == nil {
						return fmt.Errorf("clase %s: hechizo desconocido %q", cl.ID, id)
					}
				}
			}
		}
	}
	for _, r := range rs.Races {
		if r.Spell == nil {
			continue
		}
		for _, id := range r.Spell.Fixed {
			if rs.spells[id] == nil {
				return fmt.Errorf("raza %s: hechizo desconocido %q", r.ID, id)
			}
		}
		if r.Spell.Choose != "" && (rs.classes[r.Spell.Choose] == nil || rs.classes[r.Spell.Choose].Spellcasting == nil) {
			return fmt.Errorf("raza %s: lista de hechizos desconocida %q", r.ID, r.Spell.Choose)
		}
		if !validAbilityKey(r.Spell.Ability) {
			return fmt.Errorf("raza %s: característica de lanzamiento inválida", r.ID)
		}
	}
	return nil
}

func validAbilityKey(k string) bool { _, ok := abilityNames[k]; return ok }
