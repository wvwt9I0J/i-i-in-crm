package api

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"

	"bdy-crm/pkg/models"
	"bdy-crm/pkg/security"
	"bdy-crm/pkg/store"
)

func canManageDealCommissions(u *models.User) bool {
	return u != nil && (u.Role == models.RoleAdmin || u.Permissions.CanManageCommissions)
}

func canViewCompanyCommissions(u *models.User) bool {
	return u != nil && (u.Role == models.RoleAdmin || u.Permissions.CanViewCommissions || u.Permissions.CanManageCommissions)
}

func sanitizeURLText(s string) string {
	v := security.CleanText(s, 240)
	if v == "" {
		return ""
	}
	low := strings.ToLower(v)
	if strings.HasPrefix(low, "javascript:") || strings.HasPrefix(low, "data:") || strings.HasPrefix(low, "vbscript:") {
		return ""
	}
	return v
}

func (s *Server) validateManagerSplits(ctx context.Context, actor *models.User, raw []models.ManagerSplit) ([]models.ManagerSplit, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	allUsers, _ := s.store.ListUsers(ctx)
	byID := map[string]models.User{}
	for _, u := range allUsers {
		byID[u.ID] = u
	}
	out := make([]models.ManagerSplit, 0, len(raw))
	seen := map[string]bool{}
	sum := 0.0
	for _, item := range raw {
		uid := strings.TrimSpace(item.UserID)
		if uid == "" || seen[uid] {
			continue
		}
		target, ok := byID[uid]
		if !ok || !target.IsActive {
			continue
		}
		if !s.userInActorScope(ctx, actor, &target) {
			return nil, fmt.Errorf("başka şirketin yöneticisine pay atanamaz")
		}
		pct := math.Round(item.SharePercent*100) / 100
		if pct < 0 || pct > 100 {
			return nil, fmt.Errorf("müdür pay yüzdesi 0 ile 100 arasında olmalıdır")
		}
		sum = math.Round((sum+pct)*100) / 100
		if sum > 100.01 {
			return nil, fmt.Errorf("müdür payları toplamı %%100'ü aşamaz")
		}
		seen[uid] = true
		out = append(out, models.ManagerSplit{
			UserID:       uid,
			DisplayName:  target.DisplayName,
			SharePercent: pct,
		})
	}
	return out, nil
}

// projectDealForUser computes commissions + manager splits and enforces STRICT row-level & field-level privacy.
func projectDealForUser(user *models.User, d models.Deal, allUsers []models.User, partnerships []models.Partnership) (models.Deal, bool) {
	isOwnerEmp := d.SalespersonID == user.ID || d.CreatedBy == user.ID
	if user.Role == models.RoleEmployee {
		// Any deal tied to a salesperson or pending review belongs STRICTLY to that employee (+ managers/accountants/admin).
		// Other employees NEVER see another employee's deal, contract, or commission.
		if d.SalespersonID != "" || d.ApprovalStatus == "pending" || d.ApprovalStatus == "rejected" {
			if !isOwnerEmp {
				return d, false
			}
			eff := store.EffectiveCompanyIDs(user, partnerships, true)
			if d.CompanyID != "" && !slices.Contains(eff, d.CompanyID) && d.CreatedBy != user.ID {
				return d, false
			}
			store.EnrichDeal(&d)
			store.ComputeDealFinancials(&d, allUsers, partnerships)
			d.AccessLevel = "view"
			d.ManagerSplits = nil
			d.ManagerPoolTotal = 0
			d.ManagerPoolMonthly = 0
			d.MyManagerSharePercent = 0
			d.MyManagerShareTotal = 0
			d.MyManagerShareMonthly = 0
			if d.CommissionBase != "profit" {
				d.EstimatedCost = 0
			}
			return d, true
		}
		// Unassigned company deal (salespersonId=="", approved): only visible if tenant ACL permits, with ALL TRY amounts masked to 0!
		rawLv := store.EvaluateAccess(user, d.CompanyID, d.CreatedBy, d.ACL, partnerships)
		lv := store.EffectiveLevel(user, rawLv, user.Permissions.CanViewDeals, false, false)
		if !store.CanView(lv) {
			return d, false
		}
		store.EnrichDeal(&d)
		d.AccessLevel = lv
		d.ContractValue = 0
		d.EstimatedCost = 0
		d.CommissionRate = 0
		d.EmployeeCommissionTotal = 0
		d.EmployeeCommissionMonthly = 0
		d.ManagerSplits = nil
		d.ManagerPoolTotal = 0
		d.ManagerPoolMonthly = 0
		d.MyManagerSharePercent = 0
		d.MyManagerShareTotal = 0
		d.MyManagerShareMonthly = 0
		return d, true
	}

	rawLv := store.EvaluateAccess(user, d.CompanyID, d.CreatedBy, d.ACL, partnerships)
	canView := user.Permissions.CanViewDeals || user.Permissions.CanSubmitDeals || user.Permissions.CanViewCommissions || user.Permissions.CanManageCommissions
	canEdit := user.Permissions.CanManageDeals || user.Permissions.CanManageCommissions
	lv := store.EffectiveLevel(user, rawLv, canView, canEdit, user.Permissions.CanManageDeals)
	if !store.CanView(lv) {
		return d, false
	}

	store.EnrichDeal(&d)
	store.ComputeDealFinancials(&d, allUsers, partnerships)
	d.AccessLevel = lv

	for _, ms := range d.ManagerSplits {
		if ms.UserID == user.ID {
			d.MyManagerSharePercent = ms.SharePercent
			d.MyManagerShareTotal = ms.TotalAmount
			d.MyManagerShareMonthly = ms.MonthlyAmount
			break
		}
	}

	if user.Role != models.RoleAdmin {
		if !canViewCompanyCommissions(user) {
			d.CommissionRate = 0
			d.EmployeeCommissionTotal = 0
			d.EmployeeCommissionMonthly = 0
			d.ManagerSplits = nil
			d.ManagerPoolTotal = 0
			d.ManagerPoolMonthly = 0
			d.MyManagerSharePercent = 0
			d.MyManagerShareTotal = 0
			d.MyManagerShareMonthly = 0
		}
		if !user.Permissions.CanViewFinancials && !user.Permissions.CanManageCommissions {
			d.ContractValue = 0
			d.EstimatedCost = 0
			d.ManagerSplits = nil
			d.ManagerPoolTotal = 0
			d.ManagerPoolMonthly = 0
			d.MyManagerSharePercent = 0
			d.MyManagerShareTotal = 0
			d.MyManagerShareMonthly = 0
		}
	}
	return d, true
}

func (s *Server) handleUpdateDealCommission(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if !canManageDealCommissions(user) {
		writeError(w, http.StatusForbidden, "Komisyon ayarlama ve onaylama yetkiniz yok")
		return
	}
	id := r.PathValue("id")
	existing, _ := s.store.GetDeal(r.Context(), id)
	if existing == nil {
		writeError(w, http.StatusNotFound, "Anlaşma bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	rawLv := store.EvaluateAccess(user, existing.CompanyID, existing.CreatedBy, existing.ACL, partnerships)
	if !store.CanView(rawLv) {
		s.audit(r.Context(), r, user, "tenant_violation", "deal_commission", id, "foreign_deal_commission")
		writeError(w, http.StatusForbidden, "Güvenlik duvarı: başka şirketin anlaşmasına müdahale edilemez")
		return
	}

	var body struct {
		ApprovalStatus   string                `json:"approvalStatus"`
		SalespersonID    *string               `json:"salespersonId"`
		ContractValue    *float64              `json:"contractValue"`
		EstimatedCost    *float64              `json:"estimatedCost"`
		CommissionBase   string                `json:"commissionBase"`
		BillingCycle     string                `json:"billingCycle"`
		CommissionRate   *float64              `json:"commissionRate"`
		CommissionMonths *int                  `json:"commissionMonths"`
		PaymentDay       *int                  `json:"paymentDay"`
		ManagerSplits    []models.ManagerSplit `json:"managerSplits"`
		AutoEqualSplit   bool                  `json:"autoEqualSplit"`
		Notes            *string               `json:"notes"`
	}
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz komisyon verisi")
		return
	}

	if body.ApprovalStatus != "" {
		switch body.ApprovalStatus {
		case "approved", "pending", "rejected":
			existing.ApprovalStatus = body.ApprovalStatus
			if body.ApprovalStatus == "approved" {
				now := time.Now().UTC()
				existing.ApprovedBy = user.ID
				existing.ApprovedAt = &now
				if existing.Status == "draft" {
					existing.Status = "active"
				}
			}
		default:
			writeError(w, http.StatusBadRequest, "Geçersiz onay durumu")
			return
		}
	}
	if body.SalespersonID != nil {
		spID := strings.TrimSpace(*body.SalespersonID)
		if spID != "" {
			spUser, _ := s.store.GetUserByID(r.Context(), spID)
			if spUser == nil || !s.userInActorScope(r.Context(), user, spUser) {
				writeError(w, http.StatusForbidden, "Seçilen personel yetki kapsamınız dışında")
				return
			}
			if existing.ACL.UserAccess == nil {
				existing.ACL.UserAccess = map[string]string{}
			}
			existing.ACL.UserAccess[spID] = "view"
		}
		existing.SalespersonID = spID
	}
	if body.ContractValue != nil {
		if *body.ContractValue < 0 {
			writeError(w, http.StatusBadRequest, "Anlaşma tutarı negatif olamaz")
			return
		}
		existing.ContractValue = math.Round(*body.ContractValue*100) / 100
	}
	if body.EstimatedCost != nil {
		if *body.EstimatedCost < 0 {
			writeError(w, http.StatusBadRequest, "Tahmini maliyet negatif olamaz")
			return
		}
		existing.EstimatedCost = math.Round(*body.EstimatedCost*100) / 100
	}
	if body.CommissionBase == "profit" || body.CommissionBase == "revenue" {
		existing.CommissionBase = body.CommissionBase
	}
	if body.BillingCycle == "monthly" || body.BillingCycle == "total" {
		existing.BillingCycle = body.BillingCycle
	}
	if body.CommissionRate != nil {
		if *body.CommissionRate < 0 || *body.CommissionRate > 100 {
			writeError(w, http.StatusBadRequest, "Komisyon yüzdesi 0 ile 100 arasında olmalıdır")
			return
		}
		existing.CommissionRate = math.Round(*body.CommissionRate*100) / 100
	}
	if body.CommissionMonths != nil && *body.CommissionMonths > 0 {
		existing.CommissionMonths = *body.CommissionMonths
	}
	if body.PaymentDay != nil && *body.PaymentDay >= 1 && *body.PaymentDay <= 31 {
		existing.PaymentDay = *body.PaymentDay
	}
	if body.AutoEqualSplit {
		existing.ManagerSplits = []models.ManagerSplit{}
	} else if body.ManagerSplits != nil {
		validated, err := s.validateManagerSplits(r.Context(), user, body.ManagerSplits)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		existing.ManagerSplits = validated
	}
	if body.Notes != nil {
		existing.Notes = security.CleanText(*body.Notes, 2000)
	}
	existing.UpdatedAt = time.Now().UTC()
	store.EnrichDeal(existing)

	if err := s.store.UpdateDeal(r.Context(), existing); err != nil {
		writeError(w, http.StatusInternalServerError, "Komisyon ayarları kaydedilemedi")
		return
	}
	if existing.ApprovalStatus == "approved" {
		s.syncMonthlyPaymentNotifications(r.Context())
	}

	allUsers, _ := s.store.ListUsers(r.Context())
	projected, _ := projectDealForUser(user, *existing, allUsers, partnerships)
	s.audit(r.Context(), r, user, "commission_update", "deal", existing.ID,
		fmt.Sprintf("%s rate=%.2f%% months=%d status=%s", existing.BusinessName, existing.CommissionRate, existing.CommissionMonths, existing.ApprovalStatus))
	writeJSON(w, http.StatusOK, projected)
}

func (s *Server) handleCommissionSummary(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	deals, err := s.store.ListDeals(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Komisyon istatistikleri alınamadı")
		return
	}
	allUsers, _ := s.store.ListUsers(r.Context())
	partnerships, _ := s.store.ListPartnerships(r.Context())

	if user.Role == models.RoleEmployee {
		var myDeals []models.Deal
		var totalComm, monthlyComm, approvedVolume float64
		pendingCount, approvedCount, rejectedCount := 0, 0, 0
		for _, d := range deals {
			if d.SalespersonID != user.ID && d.CreatedBy != user.ID {
				continue
			}
			proj, ok := projectDealForUser(user, d, allUsers, partnerships)
			if !ok {
				continue
			}
			myDeals = append(myDeals, proj)
			switch proj.ApprovalStatus {
			case "pending":
				pendingCount++
			case "rejected":
				rejectedCount++
			default:
				approvedCount++
				if proj.ComputedStatus != "cancelled" {
					totalComm += proj.EmployeeCommissionTotal
					if proj.RemainingMonths > 0 {
						monthlyComm += proj.EmployeeCommissionMonthly
					}
					approvedVolume += proj.ContractValue
				}
			}
		}
		if myDeals == nil {
			myDeals = []models.Deal{}
		}
		now := time.Now().UTC()
		monthlySeries := make([]map[string]any, 0, 6)
		for i := 0; i < 6; i++ {
			ym := now.AddDate(0, i, 0).Format("2006-01")
			mTotal := 0.0
			for _, d := range myDeals {
				if d.ApprovalStatus == "approved" && d.RemainingMonths > i {
					mTotal += d.EmployeeCommissionMonthly
				}
			}
			monthlySeries = append(monthlySeries, map[string]any{
				"month":  ym,
				"amount": math.Round(mTotal*100) / 100,
			})
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"scope":               "self",
			"myDealsCount":        len(myDeals),
			"myPendingCount":      pendingCount,
			"myApprovedCount":     approvedCount,
			"myRejectedCount":     rejectedCount,
			"myApprovedVolume":    math.Round(approvedVolume*100) / 100,
			"myTotalCommission":   math.Round(totalComm*100) / 100,
			"myMonthlyCommission": math.Round(monthlyComm*100) / 100,
			"monthlySeries":       monthlySeries,
			"deals":               myDeals,
		})
		return
	}

	if !canViewCompanyCommissions(user) {
		pendingCount, visibleCount := 0, 0
		for _, d := range deals {
			if d.SalespersonID != user.ID && d.CreatedBy != user.ID {
				continue
			}
			proj, ok := projectDealForUser(user, d, allUsers, partnerships)
			if !ok {
				continue
			}
			visibleCount++
			if proj.ApprovalStatus == "pending" {
				pendingCount++
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"scope":                 "portfolio",
			"visibleDealsCount":     visibleCount,
			"pendingApprovalsCount": pendingCount,
		})
		return
	}

	type personRollup struct {
		UserID          string  `json:"userId"`
		DisplayName     string  `json:"displayName"`
		DealCount       int     `json:"dealCount"`
		TotalAmount     float64 `json:"totalAmount"`
		MonthlyAmount   float64 `json:"monthlyAmount"`
		ActiveMonthsMax int     `json:"activeMonthsMax"`
	}
	empMap := map[string]*personRollup{}
	mgrMap := map[string]*personRollup{}

	var visibleDeals []models.Deal
	var totalEmpComm, monthlyEmpComm, totalMgrPool, monthlyMgrPool, myMgrTotal, myMgrMonthly float64
	pendingCount, approvedCount := 0, 0

	for _, d := range deals {
		proj, ok := projectDealForUser(user, d, allUsers, partnerships)
		if !ok {
			continue
		}
		visibleDeals = append(visibleDeals, proj)
		if proj.ApprovalStatus == "pending" {
			pendingCount++
			continue
		}
		if proj.ApprovalStatus == "rejected" || proj.Status == "cancelled" {
			continue
		}
		approvedCount++
		totalEmpComm += proj.EmployeeCommissionTotal
		totalMgrPool += proj.ManagerPoolTotal
		myMgrTotal += proj.MyManagerShareTotal
		if proj.RemainingMonths > 0 {
			monthlyEmpComm += proj.EmployeeCommissionMonthly
			monthlyMgrPool += proj.ManagerPoolMonthly
			myMgrMonthly += proj.MyManagerShareMonthly
		}
		if proj.SalespersonID != "" && proj.EmployeeCommissionTotal > 0 {
			r := empMap[proj.SalespersonID]
			if r == nil {
				r = &personRollup{UserID: proj.SalespersonID, DisplayName: proj.SalespersonName}
				empMap[proj.SalespersonID] = r
			}
			r.DealCount++
			r.TotalAmount = math.Round((r.TotalAmount+proj.EmployeeCommissionTotal)*100) / 100
			if proj.RemainingMonths > 0 {
				r.MonthlyAmount = math.Round((r.MonthlyAmount+proj.EmployeeCommissionMonthly)*100) / 100
				if proj.RemainingMonths > r.ActiveMonthsMax {
					r.ActiveMonthsMax = proj.RemainingMonths
				}
			}
		}
		for _, ms := range proj.ManagerSplits {
			r := mgrMap[ms.UserID]
			if r == nil {
				r = &personRollup{UserID: ms.UserID, DisplayName: ms.DisplayName}
				mgrMap[ms.UserID] = r
			}
			r.DealCount++
			r.TotalAmount = math.Round((r.TotalAmount+ms.TotalAmount)*100) / 100
			if proj.RemainingMonths > 0 {
				r.MonthlyAmount = math.Round((r.MonthlyAmount+ms.MonthlyAmount)*100) / 100
				if proj.RemainingMonths > r.ActiveMonthsMax {
					r.ActiveMonthsMax = proj.RemainingMonths
				}
			}
		}
	}

	byEmployee := make([]personRollup, 0, len(empMap))
	for _, v := range empMap {
		byEmployee = append(byEmployee, *v)
	}
	byManager := make([]personRollup, 0, len(mgrMap))
	for _, v := range mgrMap {
		byManager = append(byManager, *v)
	}
	if visibleDeals == nil {
		visibleDeals = []models.Deal{}
	}

	scope := "company"
	if user.Role == models.RoleAdmin {
		scope = "all"
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"scope":                      scope,
		"pendingApprovalsCount":      pendingCount,
		"approvedDealsCount":         approvedCount,
		"totalEmployeeCommissions":   math.Round(totalEmpComm*100) / 100,
		"monthlyEmployeeCommissions": math.Round(monthlyEmpComm*100) / 100,
		"totalManagerPool":           math.Round(totalMgrPool*100) / 100,
		"monthlyManagerPool":         math.Round(monthlyMgrPool*100) / 100,
		"myManagerShareTotal":        math.Round(myMgrTotal*100) / 100,
		"myManagerShareMonthly":      math.Round(myMgrMonthly*100) / 100,
		"byEmployee":                 byEmployee,
		"byManager":                  byManager,
		"deals":                      visibleDeals,
	})
}