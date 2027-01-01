package api

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"bdy-crm/pkg/config"
	"bdy-crm/pkg/models"
	"bdy-crm/pkg/portal"
	"bdy-crm/pkg/security"
	"bdy-crm/pkg/store"

	"github.com/google/uuid"
)

type Server struct {
	cfg             *config.Config
	store           store.Store
	portal          *portal.Engine
	loginLimiter    *security.RateLimiter
	apiLimiter      *security.RateLimiter
	mutationLimiter *security.RateLimiter
	handler         http.Handler
}

func NewServer(cfg *config.Config, st store.Store) *Server {
	loginLim, apiLim := security.NewDefaultLimiters()
	s := &Server{
		cfg:             cfg,
		store:           st,
		portal:          portal.New(cfg, st),
		loginLimiter:    loginLim,
		apiLimiter:      apiLim,
		mutationLimiter: security.NewMutationLimiter(),
	}
	s.handler = s.buildRouter()
	return s
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.handler.ServeHTTP(w, r)
}

func (s *Server) buildRouter() http.Handler {
	mux := http.NewServeMux()

	// Health & Auth
	mux.HandleFunc("GET /api/health", s.handleHealth)
	mux.HandleFunc("POST /api/auth/login", s.handleLogin)
	mux.HandleFunc("POST /api/auth/logout", s.handleLogout)
	mux.HandleFunc("POST /api/auth/logout-all", s.requireAuth(s.handleLogoutAll))
	mux.HandleFunc("GET /api/auth/me", s.requireAuth(s.handleMe))
	mux.HandleFunc("PUT /api/auth/preferences", s.requireAuth(s.handleUpdatePreferences))
	mux.HandleFunc("POST /api/auth/change-password", s.requireAuth(s.handleChangePassword))

	// Bootstrap workspace context (companies, partnerships, groups, users visible to caller)
	mux.HandleFunc("GET /api/workspace", s.requireAuth(s.handleWorkspace))

	// Companies (Admin creates/deletes; managers read their scope)
	mux.HandleFunc("GET /api/companies", s.requireAuth(s.handleListCompanies))
	mux.HandleFunc("POST /api/companies", s.requireAuth(s.handleCreateCompany))
	mux.HandleFunc("PUT /api/companies/{id}", s.requireAuth(s.handleUpdateCompany))
	mux.HandleFunc("DELETE /api/companies/{id}", s.requireAuth(s.handleDeleteCompany))

	// Partnerships (Ortaklık / Şirket Bağlama)
	mux.HandleFunc("GET /api/partnerships", s.requireAuth(s.handleListPartnerships))
	mux.HandleFunc("POST /api/partnerships", s.requireAuth(s.handleCreatePartnership))
	mux.HandleFunc("PUT /api/partnerships/{id}", s.requireAuth(s.handleUpdatePartnership))
	mux.HandleFunc("DELETE /api/partnerships/{id}", s.requireAuth(s.handleDeletePartnership))

	// Groups (Klasman)
	mux.HandleFunc("GET /api/groups", s.requireAuth(s.handleListGroups))
	mux.HandleFunc("POST /api/groups", s.requireAuth(s.handleCreateGroup))
	mux.HandleFunc("PUT /api/groups/{id}", s.requireAuth(s.handleUpdateGroup))
	mux.HandleFunc("DELETE /api/groups/{id}", s.requireAuth(s.handleDeleteGroup))
	mux.HandleFunc("POST /api/groups/{id}/members", s.requireAuth(s.handleToggleGroupMember))

	// Users & Permissions
	mux.HandleFunc("GET /api/users", s.requireAuth(s.handleListUsers))
	mux.HandleFunc("POST /api/users", s.requireAuth(s.handleCreateUser))
	mux.HandleFunc("PUT /api/users/{id}", s.requireAuth(s.handleUpdateUser))
	mux.HandleFunc("DELETE /api/users/{id}", s.requireAuth(s.handleDeleteUser))
	mux.HandleFunc("POST /api/users/{id}/unlock", s.requireAuth(s.handleUnlockUser))
	mux.HandleFunc("POST /api/users/{id}/revoke-sessions", s.requireAuth(s.handleRevokeUserSessions))

	// Deals & Commissions (İş Bağlama, Portföy Gönderimi, Komisyon & Müdür Payı)
	mux.HandleFunc("GET /api/deals", s.requireAuth(s.handleListDeals))
	mux.HandleFunc("POST /api/deals", s.requireAuth(s.handleCreateDeal))
	mux.HandleFunc("PUT /api/deals/{id}", s.requireAuth(s.handleUpdateDeal))
	mux.HandleFunc("PUT /api/deals/{id}/commission", s.requireAuth(s.handleUpdateDealCommission))
	mux.HandleFunc("DELETE /api/deals/{id}", s.requireAuth(s.handleDeleteDeal))
	mux.HandleFunc("GET /api/commissions/summary", s.requireAuth(s.handleCommissionSummary))
	mux.HandleFunc("GET /api/notifications", s.requireAuth(s.handleListNotifications))
	mux.HandleFunc("POST /api/notifications/{id}/read", s.requireAuth(s.handleMarkNotificationRead))
	mux.HandleFunc("POST /api/notifications/{id}/paid", s.requireAuth(s.handleMarkNotificationPaid))

	// Costs (Maliyet Tablosu)
	mux.HandleFunc("GET /api/costs", s.requireAuth(s.handleListCosts))
	mux.HandleFunc("POST /api/costs", s.requireAuth(s.handleCreateCost))
	mux.HandleFunc("PUT /api/costs/{id}", s.requireAuth(s.handleUpdateCost))
	mux.HandleFunc("DELETE /api/costs/{id}", s.requireAuth(s.handleDeleteCost))

	// Tasks (Görev Tablosu)
	mux.HandleFunc("GET /api/tasks", s.requireAuth(s.handleListTasks))
	mux.HandleFunc("POST /api/tasks", s.requireAuth(s.handleCreateTask))
	mux.HandleFunc("PUT /api/tasks/{id}", s.requireAuth(s.handleUpdateTask))
	mux.HandleFunc("DELETE /api/tasks/{id}", s.requireAuth(s.handleDeleteTask))

	// Analytics & Visual Statistics
	mux.HandleFunc("GET /api/analytics", s.requireAuth(s.handleAnalytics))

	// Dynamic Access-Style Relational Tables
	mux.HandleFunc("GET /api/tables", s.requireAuth(s.handleListTables))
	mux.HandleFunc("POST /api/tables", s.requireAuth(s.handleCreateTable))
	mux.HandleFunc("PUT /api/tables/{id}", s.requireAuth(s.handleUpdateTable))
	mux.HandleFunc("DELETE /api/tables/{id}", s.requireAuth(s.handleDeleteTable))
	mux.HandleFunc("GET /api/tables/{id}/rows", s.requireAuth(s.handleListRows))
	mux.HandleFunc("POST /api/tables/{id}/rows", s.requireAuth(s.handleCreateRow))
	mux.HandleFunc("PUT /api/tables/{id}/rows/{rowId}", s.requireAuth(s.handleUpdateRow))
	mux.HandleFunc("DELETE /api/tables/{id}/rows/{rowId}", s.requireAuth(s.handleDeleteRow))

	// Open-Source Office Docs (Excel / Word / Slides)
	mux.HandleFunc("GET /api/docs", s.requireAuth(s.handleListDocs))
	mux.HandleFunc("GET /api/docs/{id}", s.requireAuth(s.handleGetDoc))
	mux.HandleFunc("POST /api/docs", s.requireAuth(s.handleCreateDoc))
	mux.HandleFunc("PUT /api/docs/{id}", s.requireAuth(s.handleUpdateDoc))
	mux.HandleFunc("DELETE /api/docs/{id}", s.requireAuth(s.handleDeleteDoc))

	// Portal Compression Wall (ZIP upload -> Fast Streaming Inflate)
	mux.HandleFunc("GET /api/portal/files", s.requireAuth(s.handleListPortalFiles))
	mux.HandleFunc("POST /api/portal/upload", s.requireAuth(s.handlePortalUpload))
	mux.HandleFunc("GET /api/portal/stream/{id}", s.requireAuth(s.handlePortalStream))
	mux.HandleFunc("DELETE /api/portal/files/{id}", s.requireAuth(s.handleDeletePortalFile))

	// Security Audit Log
	mux.HandleFunc("GET /api/audit", s.requireAuth(s.handleListAudit))

	var h http.Handler = mux
	h = security.CSRFOriginMiddleware(s.cfg.AppOrigin, h)
	h = security.WAFMiddleware(s.mutationLimiter, func(r *http.Request, rule, detail string) {
		s.audit(r.Context(), r, nil, "waf_block", rule, r.URL.Path, detail)
	}, h)
	h = security.APIRateLimitMiddleware(s.apiLimiter, h)
	h = security.SecurityHeadersMiddleware(h)
	return h
}

func (s *Server) requireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie(security.SessionCookieName)
		if err != nil || cookie.Value == "" {
			writeError(w, http.StatusUnauthorized, "Oturum gerekli")
			return
		}
		claims, err := security.VerifyToken(s.cfg.JWTSecret, cookie.Value)
		if err != nil {
			writeError(w, http.StatusUnauthorized, "Oturum geçersiz veya süresi doldu")
			return
		}
		user, err := s.store.GetUserByID(r.Context(), claims.UserID)
		if err != nil || user == nil || !user.IsActive {
			writeError(w, http.StatusUnauthorized, "Hesap pasif veya bulunamadı")
			return
		}
		userVer := user.TokenVersion
		if userVer <= 0 {
			userVer = 1
		}
		if claims.TokenVersion != userVer {
			writeError(w, http.StatusUnauthorized, "Oturum sonlandırıldı. Lütfen tekrar giriş yapın.")
			return
		}
		// Admin-only read-only "View As User" preview mode (never allows mutations)
		if previewID := r.Header.Get("X-Preview-User-Id"); previewID != "" {
			if user.Role != models.RoleAdmin {
				writeError(w, http.StatusForbidden, "Önizleme modu yalnızca sistem yöneticisine açıktır")
				return
			}
			if r.Method != http.MethodGet {
				writeError(w, http.StatusForbidden, "Önizleme modunda veri değiştirilemez (yalnızca salt okunur)")
				return
			}
			target, tErr := s.store.GetUserByID(r.Context(), previewID)
			if tErr != nil || target == nil {
				writeError(w, http.StatusNotFound, "Önizlenecek kullanıcı bulunamadı")
				return
			}
			target.Permissions = models.EnforceRoleCeiling(target.Role, target.Permissions)
			w.Header().Set("X-Preview-Active", target.Username)
			next(w, r.WithContext(security.WithUser(r.Context(), target)))
			return
		}
		next(w, r.WithContext(security.WithUser(r.Context(), user)))
	}
}

func (s *Server) audit(ctx context.Context, r *http.Request, actor *models.User, action, resource, resourceID, detail string) {
	actorID, actorName := "", "anonymous"
	if actor != nil {
		actorID = actor.ID
		actorName = actor.Username
	}
	_ = s.store.AddAuditLog(ctx, &models.AuditLog{
		ID:            uuid.NewString(),
		ActorID:       actorID,
		ActorUsername: actorName,
		Action:        action,
		Resource:      resource,
		ResourceID:    resourceID,
		IP:            security.ClientIP(r),
		Detail:        security.CleanText(detail, 240),
		CreatedAt:     time.Now().UTC(),
	})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func decodeJSON(w http.ResponseWriter, r *http.Request, maxBytes int64, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	dec := json.NewDecoder(r.Body)
	return dec.Decode(dst)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":  "ok",
		"backend": s.store.BackendName(),
		"time":    time.Now().UTC(),
	})
}