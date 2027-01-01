package config

import (
	"crypto/rand"
	"encoding/hex"
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Port                   string
	AppEnv                 string
	AppOrigin              string
	IsVercel               bool
	JWTSecret              []byte
	DatabaseURL            string
	BlobToken              string
	AdminUsername          string
	AdminPassword          string
	AdminDisplayName       string
	PortalMaxUploadBytes   int64
	PortalMaxDecompBytes   int64
	LocalDataDir           string
}

func Load() *Config {
	port := envOr("PORT", "8080")
	appEnv := envOr("APP_ENV", "development")
	isVercel := os.Getenv("VERCEL") == "1" || os.Getenv("VERCEL_ENV") != ""
	if isVercel && appEnv == "development" {
		appEnv = "production"
	}

	secretStr := strings.TrimSpace(os.Getenv("JWT_SECRET"))
	if len(secretStr) < 16 {
		if isVercel {
			// Deterministic fallback warning: Vercel deployments must set JWT_SECRET
			buf := make([]byte, 32)
			_, _ = rand.Read(buf)
			secretStr = hex.EncodeToString(buf)
		} else {
			secretStr = "local-dev-ephemeral-jwt-secret-change-in-env-file"
		}
	}

	dbURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if dbURL == "" {
		dbURL = strings.TrimSpace(os.Getenv("POSTGRES_URL"))
	}

	maxUploadMB := envInt("PORTAL_MAX_UPLOAD_MB", 4)
	maxDecompMB := envInt("PORTAL_MAX_DECOMPRESSED_MB", 50)

	return &Config{
		Port:                 port,
		AppEnv:               appEnv,
		AppOrigin:            strings.TrimRight(os.Getenv("APP_ORIGIN"), "/"),
		IsVercel:             isVercel,
		JWTSecret:            []byte(secretStr),
		DatabaseURL:          dbURL,
		BlobToken:            strings.TrimSpace(os.Getenv("BLOB_READ_WRITE_TOKEN")),
		AdminUsername:        strings.TrimSpace(os.Getenv("ADMIN_USERNAME")),
		AdminPassword:        os.Getenv("ADMIN_PASSWORD"),
		AdminDisplayName:     envOr("ADMIN_DISPLAY_NAME", "Sistem YÃ¶neticisi"),
		PortalMaxUploadBytes: int64(maxUploadMB) * 1024 * 1024,
		PortalMaxDecompBytes: int64(maxDecompMB) * 1024 * 1024,
		LocalDataDir:         func() string { if isVercel { return envOr("LOCAL_DATA_DIR", "/tmp/bdy-crm-data") }; return envOr("LOCAL_DATA_DIR", ".local-data") }(),
	}
}

func envOr(key, fallback string) string {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	return v
}

func envInt(key string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}