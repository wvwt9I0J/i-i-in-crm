package handler

import (
	"context"
	"net/http"
	"sync"
	"time"

	crmapi "bdy-crm/internal/api"
	"bdy-crm/internal/config"
	"bdy-crm/internal/store"
)

var (
	once    sync.Once
	srv     *crmapi.Server
	initErr error
)

func getServer() (*crmapi.Server, error) {
	once.Do(func() {
		cfg := config.Load()
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		st, err := store.New(ctx, cfg)
		if err != nil {
			initErr = err
			return
		}
		srv = crmapi.NewServer(cfg, st)
	})
	return srv, initErr
}

// Handler is the Vercel Go Serverless Function entrypoint for /api/* routes.
func Handler(w http.ResponseWriter, r *http.Request) {
	s, err := getServer()
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"error":"Backend başlatılamadı: veritabanı bağlantısını kontrol edin"}`))
		return
	}
	s.ServeHTTP(w, r)
}