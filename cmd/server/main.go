package main

import (
	"bufio"
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"mines/internal/server"
)

func loadDotEnv(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		k = strings.TrimSpace(k)
		v = strings.TrimSpace(v)
		if len(v) >= 2 && ((v[0] == '"' && v[len(v)-1] == '"') || (v[0] == '\'' && v[len(v)-1] == '\'')) {
			v = v[1 : len(v)-1]
		}
		if _, exists := os.LookupEnv(k); !exists {
			_ = os.Setenv(k, v)
		}
	}
}

func envOr(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok {
		return v
	}
	return fallback
}

func main() {
	loadDotEnv(".env")

	dbPath := envOr("DB_PATH", filepath.Join("data", "game.sqlite"))
	staticDir := envOr("STATIC_DIR", "")
	if staticDir == "" {
		for _, candidate := range []string{"web", filepath.Join("frontend", "dist")} {
			if st, err := os.Stat(candidate); err == nil && st.IsDir() {
				staticDir = candidate
				break
			}
		}
	}

	stun := "stun:stun.cloudflare.com:3478"
	if v, ok := os.LookupEnv("VOICE_STUN_URLS"); ok {
		stun = v
	}

	cfg := server.Config{
		DBPath:        dbPath,
		AdminPassword: os.Getenv("ADMIN_PASSWORD"),
		CookieSecure:  os.Getenv("COOKIE_SECURE") == "true",
		PublicOrigin:  strings.TrimRight(os.Getenv("PUBLIC_ORIGIN"), "/"),
		CORSOrigins:   os.Getenv("CORS_ORIGINS"),
		StaticDir:     staticDir,
		Voice: server.VoiceConfigEnv{
			StunURLs:   stun,
			TurnURLs:   os.Getenv("VOICE_TURN_URLS"),
			TurnSecret: os.Getenv("VOICE_TURN_SECRET"),
			RelayOnly:  os.Getenv("VOICE_RELAY_ONLY") == "true",
		},
	}

	app, err := server.NewApp(cfg)
	if err != nil {
		log.Fatal(err)
	}
	defer app.Close()

	port := envOr("PORT", "3000")
	srv := &http.Server{
		Addr:              "0.0.0.0:" + port,
		Handler:           app.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		fmt.Printf("扫雷联机服务已启动 http://localhost:%s (static=%s)\n", port, staticDir)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatal(err)
		}
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}
