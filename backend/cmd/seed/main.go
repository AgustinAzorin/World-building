// seed crea los perfiles iniciales con contraseñas temporales aleatorias.
//
//	go run ./cmd/seed             crea los perfiles que falten
//	go run ./cmd/seed -reset Mate nueva temporal para un perfil (olvidó su contraseña)
package main

import (
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"

	"worldbuilding/internal/auth"
	"worldbuilding/internal/db"
)

type seedProfile struct{ name, role, color, sigil string }

var profiles = []seedProfile{
	{"Dungeon Master", "dm", "#c9a227", "crown"},
	{"Elian", "player", "#c8553d", "sword"},
	{"Mate", "player", "#5b8c5a", "leaf"},
	{"Euge", "player", "#7a6bb0", "moon"},
	{"Eze", "player", "#3f8fb0", "wave"},
	{"Manu", "player", "#d98b3a", "flame"},
	{"Pachuca", "player", "#b4577f", "raven"},
	{"Otro", "player", "#7d8590", "star"},
}

func main() {
	reset := flag.String("reset", "", "nombre del perfil al que reiniciar la contraseña")
	flag.Parse()

	dbPath := os.Getenv("DB_PATH")
	if dbPath == "" {
		dbPath = "data/worldbuilding.db"
	}
	if err := os.MkdirAll(filepath.Dir(dbPath), 0o755); err != nil {
		log.Fatal(err)
	}
	d, err := db.Open(dbPath)
	if err != nil {
		log.Fatal(err)
	}
	defer d.Close()
	store := db.NewStore(d)

	if *reset != "" {
		p, err := store.GetProfileByName(*reset)
		if err != nil {
			log.Fatalf("perfil %q no encontrado", *reset)
		}
		pw, _ := auth.TempPassword()
		hash, _ := auth.HashPassword(pw)
		if err := store.SetPassword(p.ID, hash, true); err != nil {
			log.Fatal(err)
		}
		store.DeleteProfileSessions(p.ID)
		fmt.Printf("%-16s %s\n", p.Name, pw)
		return
	}

	created := 0
	for _, sp := range profiles {
		if _, err := store.GetProfileByName(sp.name); err == nil {
			continue
		}
		pw, err := auth.TempPassword()
		if err != nil {
			log.Fatal(err)
		}
		hash, err := auth.HashPassword(pw)
		if err != nil {
			log.Fatal(err)
		}
		if err := store.CreateProfile(sp.name, sp.role, sp.color, sp.sigil, hash); err != nil {
			log.Fatal(err)
		}
		fmt.Printf("%-16s %s\n", sp.name, pw)
		created++
	}
	if created == 0 {
		fmt.Println("Todos los perfiles ya existen. Usá -reset <nombre> para reiniciar una contraseña.")
	} else {
		fmt.Println("\nGuardá estas contraseñas temporales: no se vuelven a mostrar. Cada jugador deberá cambiarla en su primer ingreso.")
	}
}
