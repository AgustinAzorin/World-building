// Package rules contiene las reglas de D&D 5e (SRD en español) como datos y el cálculo de la hoja de personaje.
// Los datos viven en data/*.json: se pueden corregir o ampliar sin tocar código.
package rules

import (
	"embed"
	"encoding/json"
	"fmt"
	"strings"
)

//go:embed data/*.json
var dataFS embed.FS

var AbilityKeys = []string{"str", "dex", "con", "int", "wis", "cha"}

var abilityNames = map[string]string{
	"str": "Fuerza", "dex": "Destreza", "con": "Constitución", "int": "Inteligencia", "wis": "Sabiduría", "cha": "Carisma",
}

func AbilityName(k string) string { return abilityNames[k] }

type Trait struct {
	Name string `json:"name"`
	Desc string `json:"desc"`
}

// Effects son los pocos efectos mecánicos que el cálculo sabe aplicar.
type Effects struct {
	RangedAttack  int `json:"rangedAttack,omitempty"`  // +N al ataque con armas a distancia
	ACArmored     int `json:"acArmored,omitempty"`     // +N a la CA con armadura
	DmgOneHanded  int `json:"dmgOneHanded,omitempty"`  // +N al daño de armas cuerpo a cuerpo a una mano
	HPPerLevel    int `json:"hpPerLevel,omitempty"`    // +N PG por nivel
	UnarmoredBase int `json:"unarmoredBase,omitempty"` // CA sin armadura = N + Des
}

type Option struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Desc    string  `json:"desc"`
	Effects Effects `json:"effects,omitempty"`
	// Granted: hechizos que siempre tiene preparados (dominio). Expanded: hechizos que se suman a su lista (patrón).
	Granted  []string `json:"granted,omitempty"`
	Expanded []string `json:"expanded,omitempty"`
}

// Choice es una decisión con opciones (estilo de combate, dominio, linaje dracónico…).
type Choice struct {
	ID      string   `json:"id"`
	Label   string   `json:"label"`
	Help    string   `json:"help"`
	Options []Option `json:"options"`
}

type AsiChoice struct {
	Count   int      `json:"count"`
	Amount  int      `json:"amount"`
	Exclude []string `json:"exclude,omitempty"`
}

type Race struct {
	ID           string         `json:"id"`
	Name         string         `json:"name"`
	Desc         string         `json:"desc"`
	Beginner     bool           `json:"beginner,omitempty"`
	Size         string         `json:"size"`
	Speed        int            `json:"speed"`
	Asi          map[string]int `json:"asi,omitempty"`
	AsiChoice    *AsiChoice     `json:"asiChoice,omitempty"`
	Skills       []string       `json:"skills,omitempty"`
	SkillChoices int            `json:"skillChoices,omitempty"`
	FeatChoice   bool           `json:"featChoice,omitempty"`
	HPPerLevel   int            `json:"hpPerLevel,omitempty"`
	Weapons      []string       `json:"weapons,omitempty"`
	Languages    string         `json:"languages"`
	Traits       []Trait        `json:"traits"`
	Choices      []Choice       `json:"choices,omitempty"`
	Spell        *RaceSpell     `json:"spell,omitempty"`
}

type EquipOption struct {
	ID    string   `json:"id"`
	Label string   `json:"label"`
	Items []string `json:"items"`
}

type EquipChoice struct {
	ID      string        `json:"id"`
	Prompt  string        `json:"prompt"`
	Options []EquipOption `json:"options"`
}

type Class struct {
	ID           string        `json:"id"`
	Name         string        `json:"name"`
	Desc         string        `json:"desc"`
	Beginner     bool          `json:"beginner,omitempty"`
	Role         string        `json:"role"`
	HitDie       int           `json:"hitDie"`
	Primary      []string      `json:"primary"`
	Saves        []string      `json:"saves"`
	SkillCount   int           `json:"skillCount"`
	SkillFrom    []string      `json:"skillFrom"`
	ArmorText    string        `json:"armorText"`
	WeaponsText  string        `json:"weaponsText"`
	ToolsText    string        `json:"toolsText"`
	Weapons      []string      `json:"weapons"` // "simple", "martial" o ids de arma
	Unarmored    string        `json:"unarmored,omitempty"`
	Caster       string        `json:"caster,omitempty"`
	Spellcasting *Spellcasting `json:"spellcasting,omitempty"`
	Expertise    int           `json:"expertise,omitempty"`
	Features     []Trait       `json:"features"`
	Choices      []Choice      `json:"choices,omitempty"`
	Equipment    []EquipChoice `json:"equipment"`
	Fixed        []string      `json:"fixed"`
}

type Background struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	Desc      string   `json:"desc"`
	Skills    []string `json:"skills"`
	Tools     string   `json:"tools"`
	Languages int      `json:"languages"`
	Feature   Trait    `json:"feature"`
	Equipment string   `json:"equipment"`
	Gold      int      `json:"gold"`
}

type Skill struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Ability string `json:"ability"`
	Desc    string `json:"desc"`
}

type FeatPrereq struct {
	Ability string `json:"ability"`
	Min     int    `json:"min"`
}

type Feat struct {
	ID         string      `json:"id"`
	Name       string      `json:"name"`
	Desc       string      `json:"desc"`
	Prereq     *FeatPrereq `json:"prereq,omitempty"`
	Initiative int         `json:"initiative,omitempty"`
	HPPerLevel int         `json:"hpPerLevel,omitempty"`
}

type Item struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"`
	Kind       string   `json:"kind"` // weapon | armor | shield | gear | pack
	Cat        string   `json:"cat,omitempty"`
	Melee      bool     `json:"melee,omitempty"`
	Ranged     bool     `json:"ranged,omitempty"`
	Finesse    bool     `json:"finesse,omitempty"`
	Dmg        string   `json:"dmg,omitempty"`
	DmgType    string   `json:"dmgType,omitempty"`
	Props      []string `json:"props,omitempty"`
	AC         int      `json:"ac,omitempty"`
	StrReq     int      `json:"strReq,omitempty"`
	StealthDis bool     `json:"stealthDis,omitempty"`
	Desc       string   `json:"desc,omitempty"`
}

type GlossaryEntry struct {
	ID      string   `json:"id"`
	Term    string   `json:"term"`
	Aliases []string `json:"aliases"`
	Short   string   `json:"short"`
	Long    string   `json:"long"`
}

type Ruleset struct {
	Races       []Race          `json:"races"`
	Classes     []Class         `json:"classes"`
	Backgrounds []Background    `json:"backgrounds"`
	Skills      []Skill         `json:"skills"`
	Feats       []Feat          `json:"feats"`
	Items       []Item          `json:"items"`
	Glossary    []GlossaryEntry `json:"glossary"`
	Story       Story           `json:"story"`
	Spells      []Spell         `json:"spells"`

	races   map[string]*Race
	classes map[string]*Class
	bgs     map[string]*Background
	skills  map[string]*Skill
	feats   map[string]*Feat
	items   map[string]*Item
	spells  map[string]*Spell
}

func (rs *Ruleset) Race(id string) *Race             { return rs.races[id] }
func (rs *Ruleset) Class(id string) *Class           { return rs.classes[id] }
func (rs *Ruleset) Background(id string) *Background { return rs.bgs[id] }
func (rs *Ruleset) Skill(id string) *Skill           { return rs.skills[id] }
func (rs *Ruleset) Feat(id string) *Feat             { return rs.feats[id] }
func (rs *Ruleset) Item(id string) *Item             { return rs.items[id] }

func load(name string, out any) error {
	b, err := dataFS.ReadFile("data/" + name + ".json")
	if err != nil {
		return err
	}
	dec := json.NewDecoder(strings.NewReader(string(b)))
	dec.DisallowUnknownFields()
	if err := dec.Decode(out); err != nil {
		return fmt.Errorf("%s.json: %w", name, err)
	}
	return nil
}

// Load lee los datos embebidos y verifica que las referencias cruzadas existan.
func Load() (*Ruleset, error) {
	rs := &Ruleset{}
	for name, dst := range map[string]any{
		"races": &rs.Races, "classes": &rs.Classes, "backgrounds": &rs.Backgrounds, "skills": &rs.Skills,
		"feats": &rs.Feats, "items": &rs.Items, "glossary": &rs.Glossary, "story": &rs.Story, "spells": &rs.Spells,
	} {
		if err := load(name, dst); err != nil {
			return nil, err
		}
	}
	rs.races, rs.classes, rs.bgs = map[string]*Race{}, map[string]*Class{}, map[string]*Background{}
	rs.skills, rs.feats, rs.items = map[string]*Skill{}, map[string]*Feat{}, map[string]*Item{}
	rs.spells = map[string]*Spell{}
	for i := range rs.Spells {
		rs.spells[rs.Spells[i].ID] = &rs.Spells[i]
	}
	for i := range rs.Races {
		rs.races[rs.Races[i].ID] = &rs.Races[i]
	}
	for i := range rs.Classes {
		rs.classes[rs.Classes[i].ID] = &rs.Classes[i]
	}
	for i := range rs.Backgrounds {
		rs.bgs[rs.Backgrounds[i].ID] = &rs.Backgrounds[i]
	}
	for i := range rs.Skills {
		rs.skills[rs.Skills[i].ID] = &rs.Skills[i]
	}
	for i := range rs.Feats {
		rs.feats[rs.Feats[i].ID] = &rs.Feats[i]
	}
	for i := range rs.Items {
		rs.items[rs.Items[i].ID] = &rs.Items[i]
	}
	if err := rs.check(); err != nil {
		return nil, err
	}
	return rs, nil
}

var (
	defaultRules *Ruleset
	defaultErr   error
)

func init() { defaultRules, defaultErr = Load() }

// Default devuelve las reglas embebidas (ya verificadas).
func Default() (*Ruleset, error) { return defaultRules, defaultErr }

// ParseItemRef separa "flechas*20" en id y cantidad. Los "@..." son marcadores de arma a elegir.
func ParseItemRef(ref string) (id string, qty int) {
	qty = 1
	if i := strings.IndexByte(ref, '*'); i >= 0 {
		fmt.Sscanf(ref[i+1:], "%d", &qty)
		ref = ref[:i]
	}
	return ref, qty
}

// MatchesFilter indica si un arma cumple un marcador como "@martial-melee".
func MatchesFilter(it *Item, filter string) bool {
	if it == nil || it.Kind != "weapon" {
		return false
	}
	f := strings.TrimPrefix(filter, "@")
	cat, melee := f, false
	if strings.HasSuffix(f, "-melee") {
		cat, melee = strings.TrimSuffix(f, "-melee"), true
	}
	if it.Cat != cat {
		return false
	}
	return !melee || it.Melee
}

// Story reúne las tablas de apariencia, alineamiento y personalidad (parte 2 de la hoja).
type Story struct {
	Alignments  []Alignment            `json:"alignments"`
	Look        Look                   `json:"look"`
	Motives     []string               `json:"motives"`
	Personality map[string]Personality `json:"personality"` // por trasfondo
}

type Alignment struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Desc string `json:"desc"`
}

type Look struct {
	Eyes     []string `json:"eyes"`
	Hair     []string `json:"hair"`
	Skin     []string `json:"skin"`
	Build    []string `json:"build"`
	Features []string `json:"features"`
}

// Personality: tablas clásicas d8 (rasgos) y d6 (ideales, vínculos, defectos) de un trasfondo.
type Personality struct {
	Traits []string `json:"traits"`
	Ideals []string `json:"ideals"`
	Bonds  []string `json:"bonds"`
	Flaws  []string `json:"flaws"`
}

func (rs *Ruleset) check() error {
	for _, b := range rs.Backgrounds {
		p, ok := rs.Story.Personality[b.ID]
		if !ok || len(p.Traits) != 8 || len(p.Ideals) != 6 || len(p.Bonds) != 6 || len(p.Flaws) != 6 {
			return fmt.Errorf("personalidad incompleta para el trasfondo %s", b.ID)
		}
	}
	if err := rs.checkSpells(); err != nil {
		return err
	}
	validAbility := func(a string) bool { _, ok := abilityNames[a]; return ok }
	ids := map[string]bool{}
	for _, c := range rs.Classes {
		if ids["c:"+c.ID] {
			return fmt.Errorf("clase repetida: %s", c.ID)
		}
		ids["c:"+c.ID] = true
		for _, a := range append(append([]string{}, c.Primary...), c.Saves...) {
			if !validAbility(a) {
				return fmt.Errorf("clase %s: atributo inválido %q", c.ID, a)
			}
		}
		for _, s := range c.SkillFrom {
			if s != "*" && rs.skills[s] == nil {
				return fmt.Errorf("clase %s: habilidad desconocida %q", c.ID, s)
			}
		}
		for _, w := range c.Weapons {
			if w != "simple" && w != "martial" && (rs.items[w] == nil || rs.items[w].Kind != "weapon") {
				return fmt.Errorf("clase %s: arma desconocida %q", c.ID, w)
			}
		}
		refs := append([]string{}, c.Fixed...)
		for _, ec := range c.Equipment {
			if len(ec.Options) == 0 {
				return fmt.Errorf("clase %s: elección %s sin opciones", c.ID, ec.ID)
			}
			for _, o := range ec.Options {
				refs = append(refs, o.Items...)
			}
		}
		for _, r := range refs {
			id, _ := ParseItemRef(r)
			if strings.HasPrefix(id, "@") {
				continue
			}
			if rs.items[id] == nil {
				return fmt.Errorf("clase %s: objeto desconocido %q", c.ID, id)
			}
		}
	}
	for _, r := range rs.Races {
		for a := range r.Asi {
			if !validAbility(a) {
				return fmt.Errorf("raza %s: atributo inválido %q", r.ID, a)
			}
		}
		for _, s := range r.Skills {
			if rs.skills[s] == nil {
				return fmt.Errorf("raza %s: habilidad desconocida %q", r.ID, s)
			}
		}
		for _, w := range r.Weapons {
			if rs.items[w] == nil {
				return fmt.Errorf("raza %s: arma desconocida %q", r.ID, w)
			}
		}
	}
	for _, b := range rs.Backgrounds {
		for _, s := range b.Skills {
			if rs.skills[s] == nil {
				return fmt.Errorf("trasfondo %s: habilidad desconocida %q", b.ID, s)
			}
		}
	}
	for _, s := range rs.Skills {
		if !validAbility(s.Ability) {
			return fmt.Errorf("habilidad %s: atributo inválido", s.ID)
		}
	}
	return nil
}
