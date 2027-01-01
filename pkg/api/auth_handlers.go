package api

import (
	"net/http"
	"strings"
	"time"

	"bdy-crm/pkg/models"
	"bdy-crm/pkg/security"
	"bdy-crm/pkg/store"
)

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := decodeJSON(w, r, 16*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "GeÃ§ersiz giriÅŸ isteÄŸi")
		return
	}

	username := strings.TrimPrefix(strings.TrimSpace(body.Username), "@")
	ip := security.ClientIP(r)
	if !s.loginLimiter.Allow("ip:"+ip) || !s.loginLimiter.Allow("user:"+strings.ToLower(username)) {
		s.audit(r.Context(), r, nil, "login_rate_limited", "auth", "", "username="+username)
		writeError(w, http.StatusTooManyRequests, "Ã‡ok fazla hatalÄ± giriÅŸ denemesi. 5 dakika sonra tekrar deneyin.")
		return
	}

	user, err := s.store.GetUserByUsername(r.Context(), username)
	if err != nil || user == nil || !user.IsActive || !security.VerifyPassword(user.PasswordHash, body.Password) {
		s.audit(r.Context(), r, nil, "login_failed", "auth", "", "username="+username)
		writeError(w, http.StatusUnauthorized, "KullanÄ±cÄ± adÄ± veya ÅŸifre hatalÄ±")
		return
	}

	ttl := 24 * time.Hour
	token, err := security.SignToken(s.cfg.JWTSecret, user, ttl)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Oturum oluÅŸturulamadÄ±")
		return
	}

	now := time.Now().UTC()
	_ = s.store.UpdateUserLastLogin(r.Context(), user.ID, now)
	user.LastLoginAt = &now

	security.SetSessionCookie(w, r, token, int(ttl.Seconds()), s.cfg.AppEnv == "production")
	s.audit(r.Context(), r, user, "login_success", "auth", user.ID, "role="+string(user.Role))
	writeJSON(w, http.StatusOK, map[string]any{"user": user})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	security.ClearSessionCookie(w, r, s.cfg.AppEnv == "production")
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
		writeError(w, http.StatusBadRequest, "GeÃ§ersiz gÃ¶rÃ¼nÃ¼m ayarlarÄ±")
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
		writeError(w, http.StatusBadRequest, "GeÃ§ersiz istek")
		return
	}
	if !security.VerifyPassword(user.PasswordHash, body.CurrentPassword) {
		writeError(w, http.StatusUnauthorized, "Mevcut ÅŸifre hatalÄ±")
		return
	}
	hash, err := security.HashPassword(body.NewPassword)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	user.PasswordHash = hash
	if err := s.store.UpdateUser(r.Context(), user); err != nil {
		writeError(w, http.StatusInternalServerError, "Åifre gÃ¼ncellenemedi")
		return
	}
	s.audit(r.Context(), r, user, "password_changed", "user", user.ID, "")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleWorkspace(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	companies, _ := s.store.ListCompanies(r.Context())
	partnerships, _ := s.store.ListPartnerships(r.Context())
	groups, _ := s.store.ListGroups(r.Context())
	users, _ := s.store.ListUsers(r.Context())

	if user.Role != models.RoleAdmin {
		eff := store.EffectiveCompanyIDs(user, partnerships, true)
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