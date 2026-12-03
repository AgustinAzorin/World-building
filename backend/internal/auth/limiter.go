package auth

import (
	"strings"
	"sync"
	"time"
)

// Attempt es el estado persistido de un contador de intentos fallidos.
type Attempt struct {
	Fails       int
	LockedUntil time.Time
	UpdatedAt   time.Time
}

// AttemptStore persiste los contadores (SQLite) para que sobrevivan a reinicios.
type AttemptStore interface {
	GetAttempt(key string) (Attempt, bool, error)
	PutAttempt(key string, a Attempt) error
	DeleteAttempt(key string) error
	PurgeAttempts(olderThan time.Time) error
}

// Rule define cuántos fallos son gratis y cómo crece la espera (Base, 2·Base, 4·Base… hasta Max).
type Rule struct {
	Free int
	Base time.Duration
	Max  time.Duration
}

// Rules por defecto. La clave tiene la forma "<regla>|<id>".
var DefaultRules = map[string]Rule{
	"pair":    {Free: 5, Base: 15 * time.Second, Max: 15 * time.Minute},  // perfil + IP
	"ip":      {Free: 20, Base: 30 * time.Second, Max: 15 * time.Minute}, // una IP probando varios perfiles
	"profile": {Free: 30, Base: time.Minute, Max: 10 * time.Minute},      // un perfil atacado desde muchas IPs
	"pw":      {Free: 5, Base: 15 * time.Second, Max: 15 * time.Minute},  // cambio de contraseña
}

// decayWindow: pasado este tiempo sin actividad ni bloqueo, el contador vuelve a cero.
const decayWindow = time.Hour

type Limiter struct {
	mu    sync.Mutex
	store AttemptStore
	rules map[string]Rule
	now   func() time.Time
}

func NewLimiter(store AttemptStore) *Limiter {
	return &Limiter{store: store, rules: DefaultRules, now: time.Now}
}

func ruleOf(key string) string {
	name, _, _ := strings.Cut(key, "|")
	return name
}

// Blocked devuelve la mayor espera restante entre las claves indicadas.
// Si la base falla se bloquea por seguridad (fail closed).
func (l *Limiter) Blocked(keys ...string) (time.Duration, bool) {
	l.mu.Lock()
	defer l.mu.Unlock()
	var max time.Duration
	for _, k := range keys {
		a, ok, err := l.store.GetAttempt(k)
		if err != nil {
			return time.Minute, true
		}
		if ok {
			if d := a.LockedUntil.Sub(l.now()); d > max {
				max = d
			}
		}
	}
	return max, max > 0
}

// Fail registra un fallo en cada clave y aplica el bloqueo que corresponda a su regla.
func (l *Limiter) Fail(keys ...string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	for _, k := range keys {
		rule, ok := l.rules[ruleOf(k)]
		if !ok {
			continue
		}
		a, _, _ := l.store.GetAttempt(k)
		if !a.UpdatedAt.IsZero() && now.Sub(a.UpdatedAt) > decayWindow && !a.LockedUntil.After(now) {
			a.Fails = 0
		}
		a.Fails++
		a.UpdatedAt = now
		if a.Fails >= rule.Free {
			shift := a.Fails - rule.Free
			d := rule.Max
			if shift < 20 {
				if x := rule.Base << shift; x > 0 && x < rule.Max {
					d = x
				}
			}
			a.LockedUntil = now.Add(d)
		}
		l.store.PutAttempt(k, a)
	}
}

func (l *Limiter) Reset(keys ...string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	for _, k := range keys {
		l.store.DeleteAttempt(k)
	}
}

// Purge elimina contadores viejos.
func (l *Limiter) Purge() {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.store.PurgeAttempts(l.now().Add(-decayWindow))
}
