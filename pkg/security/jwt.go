package security

import (
	"errors"
	"net/http"
	"time"

	"bdy-crm/pkg/models"

	"github.com/golang-jwt/jwt/v5"
)

const SessionCookieName = "bdy_crm_session"

type Claims struct {
	UserID       string      `json:"uid"`
	Username     string      `json:"usr"`
	Role         models.Role `json:"rol"`
	TokenVersion int         `json:"ver"`
	jwt.RegisteredClaims
}

func SignToken(secret []byte, user *models.User, ttl time.Duration) (string, error) {
	now := time.Now().UTC()
	ver := user.TokenVersion
	if ver <= 0 {
		ver = 1
	}
	claims := Claims{
		UserID:       user.ID,
		Username:     user.Username,
		Role:         user.Role,
		TokenVersion: ver,
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    "bdy-crm",
			Subject:   user.ID,
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(ttl)),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(secret)
}

func VerifyToken(secret []byte, tokenStr string) (*Claims, error) {
	parsed, err := jwt.ParseWithClaims(tokenStr, &Claims{}, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, errors.New("unexpected signing method")
		}
		return secret, nil
	}, jwt.WithIssuer("bdy-crm"), jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}))
	if err != nil {
		return nil, err
	}
	claims, ok := parsed.Claims.(*Claims)
	if !ok || !parsed.Valid {
		return nil, errors.New("invalid token")
	}
	return claims, nil
}

func SetSessionCookie(w http.ResponseWriter, r *http.Request, token string, maxAgeSeconds int, isProd bool) {
	secure := isProd || r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"
	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName,
		Value:    token,
		Path:     "/",
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   maxAgeSeconds,
	})
}

func ClearSessionCookie(w http.ResponseWriter, r *http.Request, isProd bool) {
	secure := isProd || r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"
	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName,
		Value:    "",
		Path:     "/",
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   -1,
	})
}