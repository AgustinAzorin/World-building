package main

import (
	"context"
	"crypto/tls"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"syscall"
	"time"

	"golang.org/x/crypto/acme/autocert"

	"worldbuilding/internal/auth"
	"worldbuilding/internal/db"
	"worldbuilding/internal/httpapi"
	"worldbuilding/internal/web"
)

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func main() {
	dbPath := env("DB_PATH", "data/worldbuilding.db")
	if err := os.MkdirAll(filepath.Dir(dbPath), 0o755); err != nil {
		log.Fatal(err)
	}
	d, err := db.Open(dbPath)
	if err != nil {
		log.Fatal(err)
	}
	defer d.Close()
	store := db.NewStore(d)

	// Limpieza periódica de sesiones vencidas y contadores de intentos viejos.
	limiter := auth.NewLimiter(store)
	go func() {
		for range time.Tick(time.Hour) {
			store.PurgeExpiredSessions()
			limiter.Purge()
		}
	}()

	domain := os.Getenv("DOMAIN") // si está definido, el propio servidor habla HTTPS (Let's Encrypt)
	hops, _ := strconv.Atoi(env("TRUSTED_PROXY_HOPS", "0"))
	cfg := httpapi.Config{
		CookieSecure:     env("COOKIE_SECURE", "false") == "true" || domain != "",
		TrustedProxyHops: hops,
		RedirectHTTPS:    env("REDIRECT_HTTPS", "false") == "true",
		ArtDir:           env("ART_DIR", filepath.Join(filepath.Dir(dbPath), "art")),
	}
	if domain != "" {
		cfg.TrustedProxyHops, cfg.RedirectHTTPS = 0, false // nadie delante: no confiar en X-Forwarded-*
	}
	handler := httpapi.New(store, cfg, web.Dist())

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var servers []*http.Server
	errc := make(chan error, 2)
	newSrv := func(addr string, h http.Handler) *http.Server {
		s := &http.Server{
			Addr: addr, Handler: h,
			ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second,
			WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second,
		}
		servers = append(servers, s)
		return s
	}

	if domain != "" {
		m := &autocert.Manager{
			Prompt:     autocert.AcceptTOS,
			HostPolicy: autocert.HostWhitelist(domain),
			Cache:      autocert.DirCache(env("CERT_DIR", filepath.Join(filepath.Dir(dbPath), "certs"))),
		}
		https := newSrv(":443", handler)
		https.TLSConfig = &tls.Config{GetCertificate: m.GetCertificate, MinVersion: tls.VersionTLS12, NextProtos: []string{"h2", "http/1.1", "acme-tls/1"}}
		// El puerto 80 resuelve el desafío de Let's Encrypt y redirige todo lo demás a https.
		plain := newSrv(":80", m.HTTPHandler(nil))
		go func() { errc <- plain.ListenAndServe() }()
		go func() { errc <- https.ListenAndServeTLS("", "") }()
		log.Printf("World-building con HTTPS automático para %s (puertos 80 y 443)", domain)
	} else {
		addr := ":" + env("PORT", "8080")
		srv := newSrv(addr, handler)
		go func() { errc <- srv.ListenAndServe() }()
		log.Printf("World-building escuchando en %s (https=%v, proxies de confianza=%d)", addr, cfg.CookieSecure, cfg.TrustedProxyHops)
	}

	select {
	case err := <-errc:
		if !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	case <-ctx.Done():
		sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		for _, s := range servers {
			s.Shutdown(sctx)
		}
	}
}
