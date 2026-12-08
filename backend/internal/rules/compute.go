package rules

import (
	"fmt"
	"sort"
	"strings"
	"unicode/utf8"
)

// Choices son las decisiones del jugador. Todo lo demás (modificadores, PG, CA…) lo calcula el servidor.
type Choices struct {
	Name         string            `json:"name"`
	RaceID       string            `json:"raceId"`
	ClassID      string            `json:"classId"`
	BackgroundID string            `json:"backgroundId"`
	Method       string            `json:"method"` // standard | pointbuy | roll
	Base         map[string]int    `json:"base"`   // atributos antes de bonos de raza
	RaceAsi      []string          `json:"raceAsi"`
	RaceSkills   []string          `json:"raceSkills"`
	ClassSkills  []string          `json:"classSkills"`
	Expertise    []string          `json:"expertise"`
	Feat         string            `json:"feat"`
	Picks        map[string]string `json:"choices"` // choiceId -> optionId (raza y clase)
	Equip        map[string]string `json:"equip"`   // equipChoiceId -> optionId
	Weapons      map[string]string `json:"weapons"` // "equipChoiceId/idx" -> id de arma elegida
	Story        Bio               `json:"story"`   // apariencia, personalidad e historia (opcional)
	Spells       Spells            `json:"spells"`  // trucos y hechizos (solo clases y razas con magia)
}

// Bio es la parte 2 de la hoja. Todo es texto libre y opcional: las tablas solo ayudan a rellenarlo.
type Bio struct {
	Alignment string `json:"alignment"` // id de alineamiento o vacío
	Age       string `json:"age"`
	Height    string `json:"height"`
	Weight    string `json:"weight"`
	Eyes      string `json:"eyes"`
	Hair      string `json:"hair"`
	Skin      string `json:"skin"`
	Build     string `json:"build"`
	Features  string `json:"features"`
	Traits    string `json:"traits"`
	Ideal     string `json:"ideal"`
	Bond      string `json:"bond"`
	Flaw      string `json:"flaw"`
	Motive    string `json:"motive"`
	Backstory string `json:"backstory"`
	Allies    string `json:"allies"`
}

// bioFields: cada campo de texto, el paso del asistente al que pertenece y su máximo de caracteres.
type bioField struct {
	step, name string
	v          *string
	max        int
}

func bioFields(b *Bio) []bioField {
	return []bioField{
		{"look", "Edad", &b.Age, 20}, {"look", "Altura", &b.Height, 20}, {"look", "Peso", &b.Weight, 20},
		{"look", "Ojos", &b.Eyes, 60}, {"look", "Pelo", &b.Hair, 60}, {"look", "Piel", &b.Skin, 60},
		{"look", "Complexión", &b.Build, 60}, {"look", "Rasgos distintivos", &b.Features, 300},
		{"story", "Rasgos de personalidad", &b.Traits, 400},
		{"story", "Ideal", &b.Ideal, 300}, {"story", "Vínculo", &b.Bond, 300}, {"story", "Defecto", &b.Flaw, 300},
		{"story", "Motivación", &b.Motive, 300}, {"story", "Historia", &b.Backstory, 3000},
		{"story", "Aliados y organizaciones", &b.Allies, 600},
	}
}

type Problem struct {
	Step string `json:"step"`
	Msg  string `json:"msg"`
}

type AbilityOut struct {
	Base   int `json:"base"`
	Racial int `json:"racial"`
	Total  int `json:"total"`
	Mod    int `json:"mod"`
}

type SaveOut struct {
	Prof  bool `json:"prof"`
	Bonus int  `json:"bonus"`
}

type SkillOut struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Ability   string `json:"ability"`
	Prof      bool   `json:"prof"`
	Expertise bool   `json:"expertise"`
	Bonus     int    `json:"bonus"`
}

type AttackOut struct {
	Name   string   `json:"name"`
	Bonus  int      `json:"bonus"`
	Damage string   `json:"damage"`
	Props  []string `json:"props"`
	Prof   bool     `json:"prof"`
}

type ItemOut struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Qty  int    `json:"qty"`
	Desc string `json:"desc,omitempty"`
}

type Sheet struct {
	Name              string                `json:"name"`
	Level             int                   `json:"level"`
	Race              string                `json:"race"`
	Class             string                `json:"class"`
	Background        string                `json:"background"`
	Size              string                `json:"size"`
	Speed             int                   `json:"speed"`
	Abilities         map[string]AbilityOut `json:"abilities"`
	ProfBonus         int                   `json:"profBonus"`
	Saves             map[string]SaveOut    `json:"saves"`
	Skills            []SkillOut            `json:"skills"`
	HP                int                   `json:"hp"`
	HitDie            string                `json:"hitDie"`
	AC                int                   `json:"ac"`
	ACNote            string                `json:"acNote,omitempty"`
	Initiative        int                   `json:"initiative"`
	PassivePerception int                   `json:"passivePerception"`
	Languages         string                `json:"languages"`
	ArmorProf         string                `json:"armorProf"`
	WeaponProf        string                `json:"weaponProf"`
	ToolProf          string                `json:"toolProf"`
	Features          []Trait               `json:"features"`
	Attacks           []AttackOut           `json:"attacks"`
	Items             []ItemOut             `json:"items"`
	BackgroundGear    string                `json:"backgroundGear"`
	Gold              int                   `json:"gold"`
	Alignment         string                `json:"alignment,omitempty"`
	Spellcasting      *SpellcastingOut      `json:"spellcasting,omitempty"`
}

var pointCost = map[int]int{8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9}

func mod(score int) int {
	// división hacia abajo también para negativos
	d := score - 10
	if d >= 0 {
		return d / 2
	}
	return -((-d + 1) / 2)
}

func onlyDigits(s string, max int) bool {
	if len(s) > max {
		return false
	}
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

func distinct(list []string) bool {
	seen := map[string]bool{}
	for _, x := range list {
		if seen[x] {
			return false
		}
		seen[x] = true
	}
	return true
}

func signed(n int) string {
	if n >= 0 {
		return fmt.Sprintf("+%d", n)
	}
	return fmt.Sprintf("%d", n)
}

// Compute valida las elecciones y arma la hoja. Con elecciones incompletas devuelve la hoja parcial
// y la lista de problemas (el wizard la usa como vista previa); crear exige que no haya problemas.
func (rs *Ruleset) Compute(c Choices) (Sheet, []Problem) {
	var probs []Problem
	add := func(step, msg string) { probs = append(probs, Problem{step, msg}) }

	sh := Sheet{Level: 1, ProfBonus: 2, Abilities: map[string]AbilityOut{}, Saves: map[string]SaveOut{}}
	sh.Name = strings.TrimSpace(c.Name)
	switch n := utf8.RuneCountInString(sh.Name); {
	case n == 0:
		add("name", "Poné un nombre para tu personaje")
	case n > 40:
		add("name", "El nombre es demasiado largo (máximo 40 caracteres)")
	}

	race, class, bg := rs.Race(c.RaceID), rs.Class(c.ClassID), rs.Background(c.BackgroundID)
	if race == nil {
		add("race", "Elegí una raza")
	}
	if class == nil {
		add("class", "Elegí una clase")
	}
	if bg == nil {
		add("background", "Elegí un trasfondo")
	}

	// ---- atributos base ----
	base := map[string]int{}
	for _, k := range AbilityKeys {
		base[k] = 10
		if v, ok := c.Base[k]; ok {
			base[k] = v
		}
	}
	rs.checkAbilities(c, base, add)

	// ---- bonos de raza ----
	racial := map[string]int{}
	if race != nil {
		sh.Race, sh.Size, sh.Speed = race.Name, race.Size, race.Speed
		for k, v := range race.Asi {
			racial[k] += v
		}
		if ac := race.AsiChoice; ac != nil {
			ok := len(c.RaceAsi) == ac.Count && distinct(c.RaceAsi)
			for _, k := range c.RaceAsi {
				if _, valid := abilityNames[k]; !valid || contains(ac.Exclude, k) {
					ok = false
				}
			}
			if ok {
				for _, k := range c.RaceAsi {
					racial[k] += ac.Amount
				}
			} else {
				add("race", fmt.Sprintf("Elegí %d atributos distintos para tu bono de +%d", ac.Count, ac.Amount))
			}
		}
	}
	for _, k := range AbilityKeys {
		t := base[k] + racial[k]
		sh.Abilities[k] = AbilityOut{Base: base[k], Racial: racial[k], Total: t, Mod: mod(t)}
	}

	// ---- elecciones con opciones (raza y clase) ----
	var effects []Effects
	var features []Trait
	pickChoices := func(owner string, chs []Choice) {
		for _, ch := range chs {
			id := c.Picks[ch.ID]
			var found *Option
			for i := range ch.Options {
				if ch.Options[i].ID == id {
					found = &ch.Options[i]
				}
			}
			step := "class"
			if owner == "race" {
				step = "race"
			}
			if found == nil {
				add(step, "Elegí: "+ch.Label)
				continue
			}
			effects = append(effects, found.Effects)
			features = append(features, Trait{Name: ch.Label + ": " + found.Name, Desc: found.Desc})
		}
	}

	// ---- competencias ----
	profSkills := map[string]bool{}
	grant := func(src string, ids []string, step string) {
		for _, id := range ids {
			if rs.Skill(id) == nil {
				add(step, "Habilidad desconocida: "+id)
				continue
			}
			if profSkills[id] {
				add(step, fmt.Sprintf("%s: ya sos competente en %s por otra fuente, elegí otra", src, rs.Skill(id).Name))
				continue
			}
			profSkills[id] = true
		}
	}
	if race != nil {
		grant("Raza", race.Skills, "race")
	}
	if bg != nil {
		grant("Trasfondo", bg.Skills, "background")
	}
	if race != nil && race.SkillChoices > 0 {
		if len(c.RaceSkills) != race.SkillChoices || !distinct(c.RaceSkills) {
			add("skills", fmt.Sprintf("Elegí %d habilidad(es) por tu raza", race.SkillChoices))
		} else {
			grant("Raza", c.RaceSkills, "skills")
		}
	}
	if class != nil {
		valid := len(c.ClassSkills) == class.SkillCount && distinct(c.ClassSkills)
		for _, s := range c.ClassSkills {
			if rs.Skill(s) == nil || (!contains(class.SkillFrom, "*") && !contains(class.SkillFrom, s)) {
				valid = false
			}
		}
		if !valid {
			add("skills", fmt.Sprintf("Elegí %d habilidades de la lista de tu clase", class.SkillCount))
		} else {
			grant("Clase", c.ClassSkills, "skills")
		}
	}
	expert := map[string]bool{}
	if class != nil && class.Expertise > 0 {
		ok := len(c.Expertise) == class.Expertise && distinct(c.Expertise)
		for _, s := range c.Expertise {
			if !profSkills[s] {
				ok = false
			}
		}
		if !ok {
			add("skills", fmt.Sprintf("Elegí %d habilidades en las que ya seas competente para tu Pericia", class.Expertise))
		} else {
			for _, s := range c.Expertise {
				expert[s] = true
			}
		}
	}

	// ---- dote ----
	var feat *Feat
	if race != nil && race.FeatChoice {
		feat = rs.Feat(c.Feat)
		switch {
		case feat == nil:
			add("skills", "Elegí una dote")
		case feat.Prereq != nil && sh.Abilities[feat.Prereq.Ability].Total < feat.Prereq.Min:
			add("skills", fmt.Sprintf("La dote %s pide %s %d o más", feat.Name, AbilityName(feat.Prereq.Ability), feat.Prereq.Min))
			feat = nil
		}
	}

	// ---- rasgos ----
	if race != nil {
		features = append(features, race.Traits...)
		pickChoices("race", race.Choices)
	}
	if class != nil {
		sh.Class = class.Name
		sh.HitDie = fmt.Sprintf("1d%d", class.HitDie)
		features = append(features, class.Features...)
		pickChoices("class", class.Choices)
	}
	if bg != nil {
		sh.Background = bg.Name
		features = append(features, Trait{Name: "Trasfondo: " + bg.Feature.Name, Desc: bg.Feature.Desc})
	}
	if feat != nil {
		features = append(features, Trait{Name: "Dote: " + feat.Name, Desc: feat.Desc})
	}
	sh.Features = features

	// ---- salvaciones y habilidades ----
	for _, k := range AbilityKeys {
		p := class != nil && contains(class.Saves, k)
		b := sh.Abilities[k].Mod
		if p {
			b += sh.ProfBonus
		}
		sh.Saves[k] = SaveOut{Prof: p, Bonus: b}
	}
	for _, s := range rs.Skills {
		b := sh.Abilities[s.Ability].Mod
		prof, ex := profSkills[s.ID], expert[s.ID]
		if prof {
			b += sh.ProfBonus
		}
		if ex {
			b += sh.ProfBonus
		}
		sh.Skills = append(sh.Skills, SkillOut{ID: s.ID, Name: s.Name, Ability: s.Ability, Prof: prof, Expertise: ex, Bonus: b})
		if s.ID == "percepcion" {
			sh.PassivePerception = 10 + b
		}
	}

	// ---- equipo ----
	items := rs.resolveEquipment(c, class, add)
	sh.Items = items
	if bg != nil {
		sh.BackgroundGear = bg.Equipment
		sh.Gold = bg.Gold
	}

	// ---- derivados ----
	conMod, dexMod := sh.Abilities["con"].Mod, sh.Abilities["dex"].Mod
	hpBonus := 0
	for _, e := range effects {
		hpBonus += e.HPPerLevel
	}
	if race != nil {
		hpBonus += race.HPPerLevel
	}
	if feat != nil {
		hpBonus += feat.HPPerLevel
	}
	if class != nil {
		sh.HP = class.HitDie + conMod + hpBonus
		if sh.HP < 1 {
			sh.HP = 1
		}
	}
	sh.Initiative = dexMod
	if feat != nil {
		sh.Initiative += feat.Initiative
	}
	sh.AC, sh.ACNote = rs.armorClass(sh, class, effects, items)

	// ---- ataques ----
	sh.Attacks = rs.attacks(sh, class, race, effects, items)

	// ---- textos de competencias / idiomas ----
	if class != nil {
		sh.ArmorProf, sh.WeaponProf, sh.ToolProf = class.ArmorText, class.WeaponsText, class.ToolsText
	}
	if race != nil {
		if len(race.Weapons) > 0 {
			names := make([]string, len(race.Weapons))
			for i, w := range race.Weapons {
				names[i] = strings.ToLower(rs.Item(w).Name)
			}
			sh.WeaponProf = strings.TrimSpace(sh.WeaponProf + "; " + strings.Join(names, ", ") + " (raza)")
			sh.WeaponProf = strings.TrimPrefix(sh.WeaponProf, "; ")
		}
		sh.Languages = race.Languages
	}
	if bg != nil {
		if bg.Tools != "" {
			if sh.ToolProf != "" {
				sh.ToolProf += "; "
			}
			sh.ToolProf += bg.Tools
		}
		if bg.Languages > 0 {
			sh.Languages += fmt.Sprintf(" (+%d idioma(s) a elección por tu trasfondo)", bg.Languages)
		}
	}
	// ---- hechizos ----
	sh.Spellcasting = rs.spellcasting(c, race, class, sh, add)

	// ---- apariencia, personalidad e historia (opcional, solo se validan largo y alineamiento) ----
	if c.Story.Alignment != "" {
		found := false
		for _, a := range rs.Story.Alignments {
			if a.ID == c.Story.Alignment {
				sh.Alignment, found = a.Name, true
			}
		}
		if !found {
			add("story", "Alineamiento inválido")
		}
	}
	bio := c.Story
	for _, f := range []bioField{{"look", "Edad", &bio.Age, 4}, {"look", "Altura", &bio.Height, 4}, {"look", "Peso", &bio.Weight, 4}} {
		if *f.v != "" && !onlyDigits(*f.v, f.max) {
			add(f.step, fmt.Sprintf("%s: poné solo números (máximo %d cifras)", f.name, f.max))
		}
	}
	for _, f := range bioFields(&bio) {
		if utf8.RuneCountInString(*f.v) > f.max {
			add(f.step, fmt.Sprintf("%s: máximo %d caracteres", f.name, f.max))
		}
	}

	// Los slices nil se serializarían como null y el frontend les hace .length: siempre listas vacías.
	if sh.Features == nil {
		sh.Features = []Trait{}
	}
	if sh.Attacks == nil {
		sh.Attacks = []AttackOut{}
	}
	for i := range sh.Attacks {
		if sh.Attacks[i].Props == nil {
			sh.Attacks[i].Props = []string{}
		}
	}
	if sh.Items == nil {
		sh.Items = []ItemOut{}
	}
	return sh, probs
}

func (rs *Ruleset) checkAbilities(c Choices, base map[string]int, add func(step, msg string)) {
	for _, k := range AbilityKeys {
		if _, ok := c.Base[k]; !ok {
			add("abilities", "Asigná los seis atributos")
			return
		}
	}
	vals := make([]int, 0, 6)
	for _, k := range AbilityKeys {
		vals = append(vals, base[k])
	}
	switch c.Method {
	case "standard":
		sorted := append([]int{}, vals...)
		sort.Sort(sort.Reverse(sort.IntSlice(sorted)))
		want := []int{15, 14, 13, 12, 10, 8}
		for i := range want {
			if sorted[i] != want[i] {
				add("abilities", "Con la serie estándar tenés que usar 15, 14, 13, 12, 10 y 8, una vez cada uno")
				return
			}
		}
	case "pointbuy":
		total := 0
		for _, v := range vals {
			cost, ok := pointCost[v]
			if !ok {
				add("abilities", "Con compra de puntos cada atributo va de 8 a 15")
				return
			}
			total += cost
		}
		if total > 27 {
			add("abilities", fmt.Sprintf("Gastaste %d puntos y el máximo es 27", total))
		}
	case "roll":
		for _, v := range vals {
			if v < 3 || v > 18 {
				add("abilities", "Los atributos tirados van de 3 a 18")
				return
			}
		}
	default:
		add("abilities", "Elegí cómo generar tus atributos")
	}
}

// resolveEquipment expande las elecciones de equipo de la clase a una lista de objetos.
func (rs *Ruleset) resolveEquipment(c Choices, class *Class, add func(step, msg string)) []ItemOut {
	if class == nil {
		return nil
	}
	var refs []string
	refs = append(refs, class.Fixed...)
	for _, ec := range class.Equipment {
		var opt *EquipOption
		for i := range ec.Options {
			if ec.Options[i].ID == c.Equip[ec.ID] {
				opt = &ec.Options[i]
			}
		}
		if opt == nil {
			add("equipment", "Elegí: "+ec.Prompt)
			continue
		}
		for i, r := range opt.Items {
			id, qty := ParseItemRef(r)
			if !strings.HasPrefix(id, "@") {
				refs = append(refs, r)
				continue
			}
			pick := c.Weapons[fmt.Sprintf("%s/%d", ec.ID, i)]
			if !MatchesFilter(rs.Item(pick), id) {
				add("equipment", "Elegí el arma para: "+ec.Prompt)
				continue
			}
			refs = append(refs, fmt.Sprintf("%s*%d", pick, qty))
		}
	}
	// Agrupa objetos repetidos (p. ej. dos armas iguales).
	order := []string{}
	qtys := map[string]int{}
	for _, r := range refs {
		id, q := ParseItemRef(r)
		if _, ok := qtys[id]; !ok {
			order = append(order, id)
		}
		qtys[id] += q
	}
	out := make([]ItemOut, 0, len(order))
	for _, id := range order {
		it := rs.Item(id)
		out = append(out, ItemOut{ID: id, Name: it.Name, Qty: qtys[id], Desc: it.Desc})
	}
	return out
}

func (rs *Ruleset) armorClass(sh Sheet, class *Class, effects []Effects, items []ItemOut) (int, string) {
	dex := sh.Abilities["dex"].Mod
	var armor *Item
	shield := false
	for _, io := range items {
		it := rs.Item(io.ID)
		switch it.Kind {
		case "armor":
			if armor == nil || it.AC > armor.AC {
				armor = it
			}
		case "shield":
			shield = true
		}
	}
	var ac int
	note := ""
	if armor != nil {
		switch armor.Cat {
		case "light":
			ac = armor.AC + dex
		case "medium":
			ac = armor.AC + min(dex, 2)
		default:
			ac = armor.AC
		}
		note = armor.Name
		if armor.StealthDis {
			note += " (desventaja en Sigilo)"
		}
		for _, e := range effects {
			ac += e.ACArmored
		}
	} else {
		ac = 10 + dex
		note = "Sin armadura"
		if class != nil {
			switch class.Unarmored {
			case "con":
				ac += sh.Abilities["con"].Mod
				note = "Defensa sin armadura (Constitución)"
			case "wis":
				ac += sh.Abilities["wis"].Mod
				note = "Defensa sin armadura (Sabiduría)"
			}
		}
		for _, e := range effects {
			if e.UnarmoredBase > 0 && e.UnarmoredBase+dex > ac {
				ac = e.UnarmoredBase + dex
				note = "Resistencia dracónica"
			}
		}
	}
	if shield {
		ac += 2
		note += " + escudo"
	}
	return ac, note
}

func (rs *Ruleset) attacks(sh Sheet, class *Class, race *Race, effects []Effects, items []ItemOut) []AttackOut {
	var out []AttackOut
	str, dex := sh.Abilities["str"].Mod, sh.Abilities["dex"].Mod
	for _, io := range items {
		it := rs.Item(io.ID)
		if it.Kind != "weapon" {
			continue
		}
		m := str
		switch {
		case it.Ranged:
			m = dex
		case it.Finesse && dex > str:
			m = dex
		}
		prof := class != nil && (contains(class.Weapons, it.Cat) || contains(class.Weapons, it.ID))
		if race != nil && contains(race.Weapons, it.ID) {
			prof = true
		}
		bonus, dmgBonus := m, m
		if prof {
			bonus += sh.ProfBonus
		}
		twoHanded := contains(it.Props, "a dos manos")
		for _, e := range effects {
			if it.Ranged {
				bonus += e.RangedAttack
			}
			if it.Melee && !twoHanded {
				dmgBonus += e.DmgOneHanded
			}
		}
		dmg := it.Dmg
		if dmgBonus != 0 {
			dmg += " " + signed(dmgBonus)
		}
		out = append(out, AttackOut{Name: it.Name, Bonus: bonus, Damage: dmg + " " + it.DmgType, Props: it.Props, Prof: prof})
	}
	return out
}
