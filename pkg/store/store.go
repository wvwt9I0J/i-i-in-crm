package store

import (
	"context"
	"math"
	"slices"
	"time"

	"bdy-crm/pkg/config"
	"bdy-crm/pkg/models"
	"bdy-crm/pkg/security"

	"github.com/google/uuid"
)

type Store interface {
	Close()
	BackendName() string
	EnsureAdminSeed(ctx context.Context, cfg *config.Config) error

	ListUsers(ctx context.Context) ([]models.User, error)
	GetUserByID(ctx context.Context, id string) (*models.User, error)
	GetUserByUsername(ctx context.Context, username string) (*models.User, error)
	CreateUser(ctx context.Context, u *models.User) error
	UpdateUser(ctx context.Context, u *models.User) error
	DeleteUser(ctx context.Context, id string) error
	UpdateUserLastLogin(ctx context.Context, id string, t time.Time) error
	RecordFailedLogin(ctx context.Context, id string, maxAttempts int, lockDuration time.Duration) (int, *time.Time, error)
	RecordSuccessLogin(ctx context.Context, id string, t time.Time) error
	UnlockUser(ctx context.Context, id string) error
	IncrementTokenVersion(ctx context.Context, id string) error
	CheckLoginRateLimit(ctx context.Context, bucketKey string, limit int, window time.Duration) (bool, error)
	UpdateUserPreferences(ctx context.Context, id string, prefs models.UserPreferences) error

	ListCompanies(ctx context.Context) ([]models.Company, error)
	CreateCompany(ctx context.Context, c *models.Company) error
	UpdateCompany(ctx context.Context, c *models.Company) error
	DeleteCompany(ctx context.Context, id string) error

	ListPartnerships(ctx context.Context) ([]models.Partnership, error)
	CreatePartnership(ctx context.Context, p *models.Partnership) error
	UpdatePartnership(ctx context.Context, p *models.Partnership) error
	DeletePartnership(ctx context.Context, id string) error

	ListGroups(ctx context.Context) ([]models.Group, error)
	CreateGroup(ctx context.Context, g *models.Group) error
	UpdateGroup(ctx context.Context, g *models.Group) error
	DeleteGroup(ctx context.Context, id string) error

	ListDeals(ctx context.Context) ([]models.Deal, error)
	GetDeal(ctx context.Context, id string) (*models.Deal, error)
	CreateDeal(ctx context.Context, d *models.Deal) error
	UpdateDeal(ctx context.Context, d *models.Deal) error
	DeleteDeal(ctx context.Context, id string) error

	ListCosts(ctx context.Context) ([]models.CostItem, error)
	GetCost(ctx context.Context, id string) (*models.CostItem, error)
	CreateCost(ctx context.Context, c *models.CostItem) error
	UpdateCost(ctx context.Context, c *models.CostItem) error
	DeleteCost(ctx context.Context, id string) error

	ListTasks(ctx context.Context) ([]models.TaskItem, error)
	GetTask(ctx context.Context, id string) (*models.TaskItem, error)
	CreateTask(ctx context.Context, t *models.TaskItem) error
	UpdateTask(ctx context.Context, t *models.TaskItem) error
	DeleteTask(ctx context.Context, id string) error

	ListCustomTables(ctx context.Context) ([]models.CustomTable, error)
	GetCustomTable(ctx context.Context, id string) (*models.CustomTable, error)
	CreateCustomTable(ctx context.Context, t *models.CustomTable) error
	UpdateCustomTable(ctx context.Context, t *models.CustomTable) error
	DeleteCustomTable(ctx context.Context, id string) error

	ListCustomRows(ctx context.Context, tableID string) ([]models.CustomRow, error)
	CreateCustomRow(ctx context.Context, r *models.CustomRow) error
	UpdateCustomRow(ctx context.Context, r *models.CustomRow) error
	DeleteCustomRow(ctx context.Context, tableID, rowID string) error

	ListOfficeDocs(ctx context.Context, kind string) ([]models.OfficeDoc, error)
	GetOfficeDoc(ctx context.Context, id string) (*models.OfficeDoc, error)
	CreateOfficeDoc(ctx context.Context, d *models.OfficeDoc) error
	UpdateOfficeDoc(ctx context.Context, d *models.OfficeDoc) error
	DeleteOfficeDoc(ctx context.Context, id string) error

	ListPortalFiles(ctx context.Context) ([]models.PortalFile, error)
	GetPortalFile(ctx context.Context, id string) (*models.PortalFile, error)
	CreatePortalFile(ctx context.Context, f *models.PortalFile, zipData []byte) error
	GetPortalFileBlob(ctx context.Context, id string) ([]byte, error)
	DeletePortalFile(ctx context.Context, id string) error

	ListPaymentNotifications(ctx context.Context) ([]models.PaymentNotification, error)
	GetPaymentNotification(ctx context.Context, id string) (*models.PaymentNotification, error)
	UpsertPaymentNotification(ctx context.Context, n *models.PaymentNotification) error
	MarkNotificationRead(ctx context.Context, id, userID string) error
	MarkNotificationPaid(ctx context.Context, id, actorID string, paidAt time.Time) error

	AddAuditLog(ctx context.Context, l *models.AuditLog) error
	ListAuditLogs(ctx context.Context, limit int) ([]models.AuditLog, error)
}

func New(ctx context.Context, cfg *config.Config) (Store, error) {
	if cfg.DatabaseURL != "" {
		st, err := NewPostgresStore(ctx, cfg.DatabaseURL)
		if err != nil {
			return nil, err
		}
		if err := st.EnsureAdminSeed(ctx, cfg); err != nil {
			st.Close()
			return nil, err
		}
		return st, nil
	}
	st, err := NewLocalStore(cfg.LocalDataDir)
	if err != nil {
		return nil, err
	}
	if err := st.EnsureAdminSeed(ctx, cfg); err != nil {
		return nil, err
	}
	return st, nil
}

func BuildAdminUser(cfg *config.Config) (*models.User, error) {
	username := cfg.AdminUsername
	if username == "" {
		username = "admin"
	}
	password := cfg.AdminPassword
	if password == "" {
		password = "ChangeMe123!"
	}
	hash, err := security.HashPassword(password)
	if err != nil {
		return nil, err
	}
	return &models.User{
		ID:             uuid.NewString(),
		Username:       username,
		PasswordHash:   hash,
		DisplayName:    cfg.AdminDisplayName,
		Title:          "Sistem Yöneticisi (Kurucu)",
		Department:     "yonetim",
		Role:           models.RoleAdmin,
		EmploymentType: "shared",
		CompanyIDs:     []string{},
		GroupIDs:       []string{},
		Permissions:    models.DefaultPermissions(models.RoleAdmin),
		Preferences:    models.DefaultPreferences(),
		IsActive:       true,
		TokenVersion:   1,
		CreatedBy:      "system",
		CreatedAt:      time.Now().UTC(),
	}, nil
}

func accessRank(level string) int {
	switch level {
	case "manage":
		return 3
	case "edit":
		return 2
	case "view":
		return 1
	default:
		return 0
	}
}

func maxLevel(a, b string) string {
	if accessRank(b) > accessRank(a) {
		return b
	}
	return a
}

func EffectiveCompanyIDs(user *models.User, partnerships []models.Partnership, includePartners bool) []string {
	set := make(map[string]struct{})
	for _, cid := range user.CompanyIDs {
		if cid != "" {
			set[cid] = struct{}{}
		}
	}
	// Only expand to partnered companies if user is explicitly a "shared" (ortak) employee
	// OR the resource itself is explicitly shared at partnership level.
	if user.EmploymentType == "shared" || includePartners {
		for _, p := range partnerships {
			belongs := false
			for _, cid := range p.CompanyIDs {
				if _, ok := set[cid]; ok {
					belongs = true
					break
				}
			}
			if belongs {
				for _, cid := range p.CompanyIDs {
					set[cid] = struct{}{}
				}
			}
		}
	}
	out := make([]string, 0, len(set))
	for cid := range set {
		out = append(out, cid)
	}
	return out
}

// EvaluateAccess enforces a ZERO-TRUST multi-tenant isolation wall BEFORE evaluating any Role/Group/Default grant.
// Rules:
//  1. Admin always has "manage" across all tenants.
//  2. Creator always retains "manage" on resources they created.
//  3. Unscoped resources (no companyId and no acl.CompanyIDs) NEVER leak across companies — only Admin, creator, or explicit UserAccess can view.
//  4. Single-company users ("company") ONLY cross into a partner company when the resource is explicitly scoped to "partnership" AND their company belongs to that partnership.
//  5. Unlinked companies (e.g. "deneme1") NEVER see resources of unrelated companies ("03 Ajans", "BDY company"), even if acl.RoleAccess or legacy acl.Scope=="all" is set.
//  6. acl.RoleAccess and acl.GroupAccess ONLY apply INSIDE the tenant boundary — never across unrelated tenants.
func EvaluateAccess(user *models.User, resourceCompanyID, createdBy string, acl models.AccessRule, partnerships []models.Partnership) string {
	if user == nil || !user.IsActive {
		return "none"
	}
	if user.Role == models.RoleAdmin {
		return "manage"
	}

	// Build canonical tenant target set for the resource
	targetCompanies := make([]string, 0, len(acl.CompanyIDs)+1)
	if resourceCompanyID != "" {
		targetCompanies = append(targetCompanies, resourceCompanyID)
	}
	for _, cid := range acl.CompanyIDs {
		if cid != "" && !slices.Contains(targetCompanies, cid) {
			targetCompanies = append(targetCompanies, cid)
		}
	}

	// Compute user's direct company boundary and partnership-expanded boundary
	directCompanies := EffectiveCompanyIDs(user, partnerships, false)
	partnerCompanies := EffectiveCompanyIDs(user, partnerships, true)

	inDirectBoundary := false
	inPartnerBoundary := false
	for _, tc := range targetCompanies {
		if slices.Contains(directCompanies, tc) {
			inDirectBoundary = true
		}
		if slices.Contains(partnerCompanies, tc) {
			inPartnerBoundary = true
		}
	}

	// Legacy "all" scope is strictly clamped to partnership boundary so unlinked tenants NEVER see foreign data.
	partnershipShared := acl.Scope == "partnership" || acl.Scope == "all"
	inTenantBoundary := inDirectBoundary || (partnershipShared && inPartnerBoundary)

	level := "none"
	if createdBy != "" && createdBy == user.ID {
		level = "manage"
	}

	// Explicit per-user share (e.g., granting a specific employee "Onat" access within the same company/partnership, or Admin direct share on unscoped item)
	if acl.UserAccess != nil {
		if lv, ok := acl.UserAccess[user.ID]; ok {
			if len(targetCompanies) == 0 || inPartnerBoundary {
				level = maxLevel(level, lv)
			}
		}
	}

	// HARD TENANT WALL: if the user is outside this resource's company/partnership boundary, STOP HERE.
	// Neither RoleAccess, GroupAccess, nor default company inheritance may cross the tenant wall.
	if !inTenantBoundary {
		return level
	}

	// Inside tenant boundary: evaluate GroupAccess (Klasman) and RoleAccess
	if acl.GroupAccess != nil {
		for _, gid := range user.GroupIDs {
			if lv, ok := acl.GroupAccess[gid]; ok {
				level = maxLevel(level, lv)
			}
		}
	}
	if acl.RoleAccess != nil {
		if lv, ok := acl.RoleAccess[string(user.Role)]; ok {
			level = maxLevel(level, lv)
		}
	}

	// Restricted scope: ONLY creator, explicit UserAccess, GroupAccess, or RoleAccess within tenant boundary
	if acl.Scope == "restricted" {
		return level
	}

	// Default intra-tenant inheritance (strictly bounded to companies inside the user's tenant boundary)
	switch user.Role {
	case models.RoleManager:
		level = maxLevel(level, "manage")
	case models.RoleAssistantManager:
		level = maxLevel(level, "edit")
	case models.RoleAccountant:
		level = maxLevel(level, "view")
	default:
		level = maxLevel(level, "view")
	}
	return level
}

// EffectiveLevel caps resource ACL level against a user's module capability (least-privilege intersection).
func EffectiveLevel(user *models.User, aclLevel string, canView, canEdit, canManage bool) string {
	if user == nil || !user.IsActive {
		return "none"
	}
	if user.Role == models.RoleAdmin {
		return "manage"
	}
	if !canView && !canEdit && !canManage {
		return "none"
	}
	switch aclLevel {
	case "manage":
		if canManage {
			return "manage"
		}
		if canEdit {
			return "edit"
		}
		if canView {
			return "view"
		}
		return "none"
	case "edit":
		if canEdit || canManage {
			return "edit"
		}
		if canView {
			return "view"
		}
		return "none"
	case "view":
		if canView || canEdit || canManage {
			return "view"
		}
		return "none"
	default:
		return "none"
	}
}

func CanView(level string) bool   { return accessRank(level) >= 1 }
func CanEdit(level string) bool   { return accessRank(level) >= 2 }
func CanManage(level string) bool { return accessRank(level) >= 3 }

func EnrichDeal(d *models.Deal) {
	now := time.Now().UTC()
	totalDur := d.EndAt.Sub(d.StartAt)
	if totalDur <= 0 {
		totalDur = time.Duration(max(d.DurationDays, 1)) * 24 * time.Hour
	}
	if d.DurationDays <= 0 {
		d.DurationDays = int(math.Ceil(totalDur.Hours() / 24.0))
	}
	rem := d.EndAt.Sub(now)
	if rem > 0 {
		d.RemainingDays = int(rem.Hours() / 24.0)
		d.RemainingHours = int(math.Mod(rem.Hours(), 24.0))
	} else {
		d.RemainingDays = 0
		d.RemainingHours = 0
	}
	elapsed := now.Sub(d.StartAt)
	if elapsed <= 0 {
		d.ProgressPercent = 0
	} else if elapsed >= totalDur {
		d.ProgressPercent = 100
	} else {
		d.ProgressPercent = math.Round((elapsed.Seconds()/totalDur.Seconds())*1000) / 10
	}
	d.ComputedStatus = d.Status
	if d.Status == "active" {
		if now.After(d.EndAt) {
			d.ComputedStatus = "expired"
		} else if d.RemainingDays <= 14 {
			d.ComputedStatus = "expiring"
		}
	}
	if d.ApprovalStatus == "" {
		d.ApprovalStatus = "approved"
	}
	if d.CommissionBase != "profit" {
		d.CommissionBase = "revenue"
	}
	if d.BillingCycle != "monthly" {
		d.BillingCycle = "total"
	}
	months := d.CommissionMonths
	if months <= 0 {
		months = max(d.DurationMonths, 1)
		d.CommissionMonths = months
	}
	elapsedDays := max(int(now.Sub(d.StartAt).Hours()/24.0), 0)
	d.ElapsedMonths = min(elapsedDays/30, months)
	d.RemainingMonths = max(months-d.ElapsedMonths, 0)
	if now.After(d.EndAt) {
		d.ElapsedMonths = months
		d.RemainingMonths = 0
	}
	if d.PaymentDay < 1 || d.PaymentDay > 31 {
		if !d.StartAt.IsZero() {
			d.PaymentDay = d.StartAt.Day()
		} else {
			d.PaymentDay = 1
		}
	}
	nextPay := ComputeNextPaymentDate(now, d.StartAt, d.EndAt, d.PaymentDay)
	if nextPay != nil {
		d.NextPaymentAt = nextPay
		todayUTC := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
		d.DaysUntilPayment = int(math.Round(nextPay.Sub(todayUTC).Hours() / 24.0))
	} else {
		d.NextPaymentAt = nil
		d.DaysUntilPayment = -1
	}
	ComputeDealFinancials(d, nil, nil)
}

// ClampedDayInMonth safely clamps paymentDay (e.g. 31) to the last day of shorter months (e.g. Feb 28/29).
func ClampedDayInMonth(year int, month time.Month, day int) time.Time {
	if day < 1 {
		day = 1
	}
	lastDay := time.Date(year, month+1, 0, 0, 0, 0, 0, time.UTC).Day()
	if day > lastDay {
		day = lastDay
	}
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}

// ComputeNextPaymentDate returns the next monthly payment date on or after today within [start, end].
func ComputeNextPaymentDate(now, start, end time.Time, paymentDay int) *time.Time {
	if now.After(end) {
		return nil
	}
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	cand := ClampedDayInMonth(today.Year(), today.Month(), paymentDay)
	if cand.Before(today) {
		nextM := time.Date(today.Year(), today.Month()+1, 1, 0, 0, 0, 0, time.UTC)
		cand = ClampedDayInMonth(nextM.Year(), nextM.Month(), paymentDay)
	}
	if !end.IsZero() && cand.After(end) {
		endDay := time.Date(end.Year(), end.Month(), end.Day(), 0, 0, 0, 0, time.UTC)
		if !endDay.Before(today) {
			return &endDay
		}
		return nil
	}
	return &cand
}

func roundMoney(v float64) float64 {
	return math.Round(v*100) / 100
}

// ComputeDealFinancials calculates exact employee commission (brüt/kâr, total/monthly)
// and remaining manager profit pool split equally (50-50, 33.33-33.33-33.34, etc.) or by custom percentages.
func ComputeDealFinancials(d *models.Deal, allUsers []models.User, partnerships []models.Partnership) {
	months := d.CommissionMonths
	if months <= 0 {
		months = max(d.DurationMonths, 1)
	}
	val := math.Max(d.ContractValue, 0)
	cost := math.Max(d.EstimatedCost, 0)
	rate := math.Min(math.Max(d.CommissionRate, 0), 100)

	totalRev := val
	totalCost := cost
	if d.BillingCycle == "monthly" {
		totalRev = roundMoney(val * float64(months))
		totalCost = roundMoney(cost * float64(months))
	}

	base := totalRev
	if d.CommissionBase == "profit" {
		base = math.Max(totalRev-totalCost, 0)
	}

	empTotal := 0.0
	empMonthly := 0.0
	if d.SalespersonID != "" && rate > 0 {
		empTotal = roundMoney(base * rate / 100.0)
		empMonthly = roundMoney(empTotal / float64(months))
	}
	d.MonthlyIncoming = roundMoney(totalRev / float64(months))
	d.MonthlyExpense = roundMoney(totalCost / float64(months))
	d.EmployeeCommissionTotal = empTotal
	d.EmployeeCommissionMonthly = empMonthly

	poolTotal := roundMoney(math.Max(totalRev-totalCost-empTotal, 0))
	poolMonthly := roundMoney(poolTotal / float64(months))
	d.ManagerPoolTotal = poolTotal
	d.ManagerPoolMonthly = poolMonthly

	userNameByID := map[string]string{}
	for _, u := range allUsers {
		userNameByID[u.ID] = u.DisplayName
	}
	if d.SalespersonID != "" && userNameByID[d.SalespersonID] != "" {
		d.SalespersonName = userNameByID[d.SalespersonID]
	}

	if len(d.ManagerSplits) > 0 {
		hydrated := make([]models.ManagerSplit, 0, len(d.ManagerSplits))
		for _, ms := range d.ManagerSplits {
			if ms.UserID == "" || ms.SharePercent < 0 {
				continue
			}
			pct := math.Min(ms.SharePercent, 100)
			name := ms.DisplayName
			if userNameByID[ms.UserID] != "" {
				name = userNameByID[ms.UserID]
			}
			hydrated = append(hydrated, models.ManagerSplit{
				UserID:        ms.UserID,
				DisplayName:   name,
				SharePercent:  roundMoney(pct),
				TotalAmount:   roundMoney(poolTotal * pct / 100.0),
				MonthlyAmount: roundMoney(poolMonthly * pct / 100.0),
			})
		}
		d.ManagerSplits = hydrated
		return
	}

	// Auto-compute equal manager split across active managers in the deal's company/partnership scope
	if len(allUsers) == 0 || d.CompanyID == "" {
		return
	}
	targetComps := []string{d.CompanyID}
	for _, cid := range d.ACL.CompanyIDs {
		if cid != "" && !slices.Contains(targetComps, cid) {
			targetComps = append(targetComps, cid)
		}
	}
	var mgrs []models.User
	for _, u := range allUsers {
		if !u.IsActive || u.Role != models.RoleManager {
			continue
		}
		eff := EffectiveCompanyIDs(&u, partnerships, d.ACL.Scope == "partnership")
		for _, tc := range targetComps {
			if slices.Contains(eff, tc) {
				mgrs = append(mgrs, u)
				break
			}
		}
	}
	if len(mgrs) == 0 {
		return
	}
	n := len(mgrs)
	basePct := math.Floor(10000.0/float64(n)) / 100.0
	splits := make([]models.ManagerSplit, 0, n)
	usedPct := 0.0
	for i, m := range mgrs {
		pct := basePct
		if i == n-1 {
			pct = roundMoney(100.0 - usedPct)
		} else {
			usedPct = roundMoney(usedPct + pct)
		}
		splits = append(splits, models.ManagerSplit{
			UserID:        m.ID,
			DisplayName:   m.DisplayName,
			SharePercent:  pct,
			TotalAmount:   roundMoney(poolTotal * pct / 100.0),
			MonthlyAmount: roundMoney(poolMonthly * pct / 100.0),
		})
	}
	d.ManagerSplits = splits
}