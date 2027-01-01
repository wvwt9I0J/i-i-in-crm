package security

import (
	"context"
	"net"
	"net/http"
	"strings"
	"time"

	"bdy-crm/pkg/models"
)

type ctxKey string

const userCtxKey ctxKey = "auth_user"

func WithUser(ctx context.Context, u *models.User) context.Context {
	return context.WithValue(ctx, userCtxKey, u)
}

func UserFromContext(ctx context.Context) *models.User {
	u, _ := ctx.Value(userCtxKey).(*models.User)
	return u
}

func ClientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		parts := strings.Split(xff, ",")
		if ip := strings.TrimSpace(parts[0]); ip != "" {
			return ip
		}
	}
	if xri := strings.TrimSpace(r.Header.Get("X-Real-Ip")); xri != "" {
		return xri
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil && host != "" {
		return host
	}
	return r.RemoteAddr
}

func SecurityHeadersMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		h.Set("X-DNS-Prefetch-Control", "off")
		h.Set("X-Permitted-Cross-Domain-Policies", "none")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
		h.Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// CSRFOriginMiddleware blocks cross-site state-changing requests.
func CSRFOriginMiddleware(allowedOrigin string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
			origin := strings.TrimRight(r.Header.Get("Origin"), "/")
			if origin != "" {
				hostOrigin := "https://" + r.Host
				httpOrigin := "http://" + r.Host
				ok := origin == hostOrigin || origin == httpOrigin ||
					(allowedOrigin != "" && origin == allowedOrigin) ||
					strings.HasPrefix(origin, "http://localhost:") ||
					strings.HasPrefix(origin, "http://127.0.0.1:")
				if !ok {
					http.Error(w, `{"error":"Güvenlik duvarı: geçersiz kaynak (CSRF)"}`, http.StatusForbidden)
					return
				}
			}
			// Require custom header on non-GET API calls to prevent simple form CSRF
			if r.Header.Get("X-Requested-With") != "BDY-CRM" && r.URL.Path != "/api/portal/upload" {
				// Allow JSON content-type OR custom header (browsers preflight application/json)
				ct := strings.ToLower(r.Header.Get("Content-Type"))
				if !strings.Contains(ct, "application/json") && !strings.Contains(ct, "multipart/form-data") {
					http.Error(w, `{"error":"Güvenlik duvarı: geçersiz istek başlığı"}`, http.StatusForbidden)
					return
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}

func APIRateLimitMiddleware(limiter *RateLimiter, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := "api:" + ClientIP(r)
		if !limiter.Allow(key) {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Retry-After", "60")
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"error":"Çok fazla istek gönderildi. Lütfen kısa süre bekleyin."}`))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func NewMutationLimiter() *RateLimiter { return NewRateLimiter(80, time.Minute) }

func NewDefaultLimiters() (loginLimiter *RateLimiter, apiLimiter *RateLimiter) {
	// Strict brute-force limit on login: 12 attempts per 5 minutes per IP/username
	loginLimiter = NewRateLimiter(12, 5*time.Minute)
	// General API protection: 240 requests per minute per IP
	apiLimiter = NewRateLimiter(240, time.Minute)
	return
}