// Package auth: hashing y política de contraseñas, tokens de sesión y límite de intentos.
package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"math/big"
	"strings"

	"golang.org/x/crypto/bcrypt"
)

const (
	MinPasswordLen = 10
	maxPasswordLen = 72 // límite de bcrypt
)

var bcryptCost = 12

// UseFastHashingForTests baja el costo de bcrypt para que los tests no tarden.
func UseFastHashingForTests() { bcryptCost = bcrypt.MinCost }

func HashPassword(pw string) (string, error) {
	b, err := bcrypt.GenerateFromPassword([]byte(pw), bcryptCost)
	return string(b), err
}

func CheckPassword(hash, pw string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(pw)) == nil
}

var commonPasswords = []string{
	"password", "contrasena", "contraseña", "123456", "12345678", "qwerty", "abc123", "111111",
	"dragon", "dungeon", "dungeons", "dnd", "mazmorra", "letmein", "iloveyou", "admin", "welcome",
	"mesa", "campana", "campaña", "rol", "hechicero", "guerrero", "dados",
}

// ValidateNewPassword devuelve un error legible si la contraseña es débil.
func ValidateNewPassword(pw, profileName string) error {
	if len(pw) < MinPasswordLen {
		return errors.New("La contraseña debe tener al menos 10 caracteres")
	}
	if len(pw) > maxPasswordLen {
		return errors.New("La contraseña no puede superar los 72 caracteres")
	}
	low := strings.ToLower(pw)
	if n := strings.ToLower(strings.TrimSpace(profileName)); len(n) >= 3 && strings.Contains(low, n) {
		return errors.New("La contraseña no puede contener tu nombre")
	}
	for _, c := range commonPasswords {
		if len(c) >= 6 && strings.Contains(low, c) || low == c {
			return errors.New("Esa contraseña es demasiado común: probá con el generador")
		}
	}
	if distinctChars(pw) < 5 {
		return errors.New("La contraseña es demasiado repetitiva")
	}
	if isSequential(low) {
		return errors.New("Evitá secuencias como 123456 o abcdef")
	}
	return nil
}

func distinctChars(s string) int {
	seen := map[rune]struct{}{}
	for _, r := range s {
		seen[r] = struct{}{}
	}
	return len(seen)
}

// isSequential detecta cadenas que son (casi) una escalera ascendente o descendente.
func isSequential(s string) bool {
	if len(s) < 6 {
		return false
	}
	steps := 0
	for i := 1; i < len(s); i++ {
		if d := int(s[i]) - int(s[i-1]); d == 1 || d == -1 {
			steps++
		}
	}
	return steps >= len(s)-2
}

// NewToken devuelve el token para la cookie y su hash SHA-256 para guardar en la DB.
func NewToken() (token, hash string, err error) {
	b := make([]byte, 32)
	if _, err = rand.Read(b); err != nil {
		return
	}
	token = base64.RawURLEncoding.EncodeToString(b)
	return token, HashToken(token), nil
}

func HashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// TempPassword genera una contraseña temporal legible (sin caracteres ambiguos): xxxx-xxxx-xxxx.
func TempPassword() (string, error) {
	const alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
	out := make([]byte, 0, 14)
	for i := 0; i < 12; i++ {
		if i > 0 && i%4 == 0 {
			out = append(out, '-')
		}
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(alphabet))))
		if err != nil {
			return "", err
		}
		out = append(out, alphabet[n.Int64()])
	}
	return string(out), nil
}
