package api

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	"bdy-crm/pkg/models"
	"bdy-crm/pkg/security"
	"bdy-crm/pkg/store"
)

const (
	maxLoginFailures = 5
	lockoutDuration  = 5 * time.Minute
	ipRateMax        = 25
	ipRateWindow     = 5 * time.Minute
)

func hashIP(ip string) string {
	sum := sha256.Sum256([]byte("ip:" + ip))
	return hex.EncodeToString(sum[:16])
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := decodeJSON(w, r, 16*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz giriş isteği")
		return
	}

	username := strings.TrimSpace(body.Username)
	password := body.Password
	if username == "" || password == "" {
		writeError(w, http.StatusBadRequest, "Kullanıcı adı ve şifre zorunludur")
		return
	}

	ip := security.ClientIP(r)
	ipKey := "login:" + hashIP(ip)
	dbAllowed, _ := s.store.CheckLoginRateLimit(r.Context(), ipKey, ipRateMax, ipRateWindow)
	if !dbAllowed || !s.loginLimiter.Allow(ipKey) {
		s.audit(r.Context(), r, nil, "login_rate_limited", "auth", "", "username="+username)
		writeError(w, http.StatusTooManyRequests, "Çok fazla giriş denemesi. 5 dakika sonra tekrar deneyin.")
		return
	}

	user, err := s.store.GetUserByUsername(r.Context(), username)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Doğrulama servisi geçici olarak yanıt vermiyor")
		return
	}
	if user == nil {
		// Constant-time bcrypt dummy check prevents username enumeration via timing
		security.DummyVerify(password)
		s.audit(r.Context(), r, nil, "login_failed", "auth", "", "username="+username)
		writeError(w, http.StatusUnauthorized, "Kullanıcı adı veya şifre hatalı")
		return
	}

	if !user.IsActive {
		security.DummyVerify(password)
		s.audit(r.Context(), r, user, "login_inactive", "auth", user.ID, "username="+user.Username)
		writeError(w, http.StatusForbidden, "Bu hesap yönetici tarafından pasife alınmıştır")
		return
	}

	now := time.Now().UTC()
	if user.LockedUntil != nil && user.LockedUntil.After(now) {
		remSec := int(math.Ceil(user.LockedUntil.Sub(now).Seconds()))
		remMin := (remSec + 59) / 60
		s.audit(r.Context(), r, user, "login_locked", "auth", user.ID, fmt.Sprintf("remaining=%ds", remSec))
		writeError(w, http.StatusLocked, fmt.Sprintf("Çok fazla hatalı şifre denemesi. Hesap yaklaşık %d dakika kilitlendi.", remMin))
		return
	}

	if !security.VerifyPassword(user.PasswordHash, password) {
		attempts, lockedUntil, _ := s.store.RecordFailedLogin(r.Context(), user.ID, maxLoginFailures, lockoutDuration)
		s.audit(r.Context(), r, user, "login_failed", "auth", user.ID, fmt.Sprintf("attempts=%d", attempts))
		if lockedUntil != nil && lockedUntil.After(now) {
			writeError(w, http.StatusLocked, "5 kez hatalı şifre girildi. Hesap güvenlik için 5 dakika kilitlendi.")
			return
		}
		rem := maxLoginFailures - attempts
		if rem > 0 && rem <= 2 {
			writeError(w, http.StatusUnauthorized, fmt.Sprintf("Kullanıcı adı veya şifre hatalı (%d deneme hakkınız kaldı)", rem))
			return
		}
		writeError(w, http.StatusUnauthorized, "Kullanıcı adı veya şifre hatalı")
		return
	}

	if user.TokenVersion <= 0 {
		user.TokenVersion = 1
	}

	ttl := 24 * time.Hour
	token, err := security.SignToken(s.cfg.JWTSecret, user, ttl)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Oturum oluşturulamadı")
		return
	}

	_ = s.store.RecordSuccessLogin(r.Context(), user.ID, now)
	user.FailedAttempts = 0
	user.LockedUntil = nil
	user.LastLoginAt = &now

	security.SetSessionCookie(w, r, token, int(ttl.Seconds()), s.cfg.AppEnv == "production")
	s.audit(r.Context(), r, user, "login_success", "auth", user.ID, "role="+string(user.Role))
	writeJSON(w, http.StatusOK, map[string]any{"user": user})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	security.ClearSessionCookie(w, r, s.cfg.AppEnv == "production")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleLogoutAll(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	_ = s.store.IncrementTokenVersion(r.Context(), user.ID)
	security.ClearSessionCookie(w, r, s.cfg.AppEnv == "production")
	s.audit(r.Context(), r, user, "logout_all", "auth", user.ID, "")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	writeJSON(w, http.StatusOK, map[string]any{
		"user":    user,
		"backend": s.store.BackendName(),
	})
}

func (s *Server) handleUpdatePreferences(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	var prefs models.UserPreferences
	if err := decodeJSON(w, r, 32*1024, &prefs); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz görünüm ayarları")
		return
	}
	if prefs.Theme == "" {
		prefs.Theme = "paper"
	}
	if prefs.Accent == "" {
		prefs.Accent = "ink"
	}
	if prefs.Density == "" {
		prefs.Density = "comfortable"
	}
	if err := s.store.UpdateUserPreferences(r.Context(), user.ID, prefs); err != nil {
		writeError(w, http.StatusInternalServerError, "Ayarlar kaydedilemedi")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"preferences": prefs})
}

func (s *Server) handleChangePassword(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	var body struct {
		CurrentPassword string `json:"currentPassword"`
		NewPassword     string `json:"newPassword"`
	}
	if err := decodeJSON(w, r, 16*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz istek")
		return
	}
	if !security.VerifyPassword(user.PasswordHash, body.CurrentPassword) {
		writeError(w, http.StatusUnauthorized, "Mevcut şifre hatalı")
		return
	}
	hash, err := security.HashPassword(body.NewPassword)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	user.PasswordHash = hash
	if user.TokenVersion <= 0 {
		user.TokenVersion = 1
	}
	user.TokenVersion++
	if err := s.store.UpdateUser(r.Context(), user); err != nil {
		writeError(w, http.StatusInternalServerError, "Şifre güncellenemedi")
		return
	}
	// Issue fresh cookie for current session; all other devices are revoked immediately
	if token, err := security.SignToken(s.cfg.JWTSecret, user, 24*time.Hour); err == nil {
		security.SetSessionCookie(w, r, token, 24*3600, s.cfg.AppEnv == "production")
	}
	s.audit(r.Context(), r, user, "password_changed", "user", user.ID, "other_sessions_revoked")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleWorkspace(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	companies, _ := s.store.ListCompanies(r.Context())
	partnerships, _ := s.store.ListPartnerships(r.Context())
	groups, _ := s.store.ListGroups(r.Context())
	users, _ := s.store.ListUsers(r.Context())

	if user.Role != models.RoleAdmin {
		eff := store.EffectiveCompanyIDs(user, partnerships, false)
		effSet := map[string]bool{}
		for _, id := range eff {
			effSet[id] = true
		}
		fComp := []models.Company{}
		for _, c := range companies {
			if effSet[c.ID] {
				fComp = append(fComp, c)
			}
		}
		companies = fComp

		fPart := []models.Partnership{}
		for _, p := range partnerships {
			for _, cid := range p.CompanyIDs {
				if effSet[cid] {
					fPart = append(fPart, p)
					break
				}
			}
		}
		partnerships = fPart

		fGrp := []models.Group{}
		for _, g := range groups {
			if g.CompanyID == "" || effSet[g.CompanyID] {
				fGrp = append(fGrp, g)
			}
		}
		groups = fGrp

		fUsr := []models.User{}
		for _, u := range users {
			if u.ID == user.ID {
				fUsr = append(fUsr, u)
				continue
			}
			for _, cid := range u.CompanyIDs {
				if effSet[cid] {
					fUsr = append(fUsr, u)
					break
				}
			}
		}
		users = fUsr
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"user":         user,
		"companies":    companies,
		"partnerships": partnerships,
		"groups":       groups,
		"users":        users,
		"backend":      s.store.BackendName(),
	})
}