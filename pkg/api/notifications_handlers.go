package api

import (
	"context"
	"math"
	"net/http"
	"slices"
	"time"

	"bdy-crm/pkg/models"
	"bdy-crm/pkg/security"
	"bdy-crm/pkg/store"

	"github.com/google/uuid"
)

// syncMonthlyPaymentNotifications idempotently generates/refreshes current & upcoming monthly payment alerts
// for all active approved deals so Accountants, Managers, and owning Employees never miss a monthly payment day.
func (s *Server) syncMonthlyPaymentNotifications(ctx context.Context) {
	deals, err := s.store.ListDeals(ctx)
	if err != nil {
		return
	}
	allUsers, _ := s.store.ListUsers(ctx)
	partnerships, _ := s.store.ListPartnerships(ctx)
	now := time.Now().UTC()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	dueHorizon := today.AddDate(0, 0, 3) // Mark "due" 3 days before and on/after payment day

	for _, d := range deals {
		if d.ApprovalStatus != "approved" || d.Status == "cancelled" || d.Status == "completed" {
			continue
		}
		if d.ContractValue <= 0 && d.EmployeeCommissionMonthly <= 0 {
			continue
		}
		store.EnrichDeal(&d)
		store.ComputeDealFinancials(&d, allUsers, partnerships)
		if d.EndAt.Before(today) {
			continue
		}

		// Sync current month cycle (and next month cycle if current payment day already passed)
		cycles := []time.Time{time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)}
		currDue := store.ClampedDayInMonth(today.Year(), today.Month(), d.PaymentDay)
		if currDue.Before(today) {
			cycles = append(cycles, time.Date(today.Year(), today.Month()+1, 1, 0, 0, 0, 0, time.UTC))
		}

		for _, cm := range cycles {
			dueDt := store.ClampedDayInMonth(cm.Year(), cm.Month(), d.PaymentDay)
			startDay := time.Date(d.StartAt.Year(), d.StartAt.Month(), d.StartAt.Day(), 0, 0, 0, 0, time.UTC)
			endDay := time.Date(d.EndAt.Year(), d.EndAt.Month(), d.EndAt.Day(), 0, 0, 0, 0, time.UTC)
			if dueDt.After(endDay) {
				continue
			}
			// If deal started after this month's payment day, skip current month unless it's the very first active cycle
			if dueDt.Before(startDay) && len(cycles) > 1 && cm.Month() == today.Month() {
				continue
			}
			status := "upcoming"
			if !dueDt.After(dueHorizon) {
				status = "due"
			}
			n := &models.PaymentNotification{
				ID:               uuid.NewString(),
				DealID:           d.ID,
				CompanyID:        d.CompanyID,
				CycleMonth:       cm.Format("2006-01"),
				DueDate:          dueDt.Format("2006-01-02"),
				PaymentDay:       d.PaymentDay,
				BusinessName:     d.BusinessName,
				SalespersonID:    d.SalespersonID,
				SalespersonName:  d.SalespersonName,
				IncomingAmount:   d.MonthlyIncoming,
				CommissionAmount: d.EmployeeCommissionMonthly,
				ExpenseAmount:    d.MonthlyExpense,
				NetManagerAmount: d.ManagerPoolMonthly,
				Status:           status,
				ReadBy:           []string{},
				CreatedAt:        now,
			}
			_ = s.store.UpsertPaymentNotification(ctx, n)
		}
	}
}

func notificationVisibleToUser(user *models.User, n models.PaymentNotification, partnerships []models.Partnership) (models.PaymentNotification, bool) {
	if user == nil || !user.IsActive {
		return n, false
	}
	n.IsRead = slices.Contains(n.ReadBy, user.ID)

	if user.Role == models.RoleAdmin {
		return n, true
	}

	// Employee: strictly ONLY their own deals' payment day & personal commission payout (company incoming/net masked!)
	if user.Role == models.RoleEmployee {
		if n.SalespersonID == "" || n.SalespersonID != user.ID {
			return n, false
		}
		eff := store.EffectiveCompanyIDs(user, partnerships, true)
		if n.CompanyID != "" && !slices.Contains(eff, n.CompanyID) {
			return n, false
		}
		n.IncomingAmount = 0
		n.ExpenseAmount = 0
		n.NetManagerAmount = 0
		return n, true
	}

	// Assistant Manager without financial/commission permission sees no financial payment notifications
	if user.Role == models.RoleAssistantManager && !user.Permissions.CanViewCommissions && !user.Permissions.CanViewFinancials && !user.Permissions.CanManageCommissions {
		return n, false
	}

	// Accountant / Manager / Authorized Assistant Manager: strictly inside company/partnership tenant boundary
	eff := store.EffectiveCompanyIDs(user, partnerships, false)
	if n.CompanyID == "" || !slices.Contains(eff, n.CompanyID) {
		return n, false
	}
	return n, true
}

func (s *Server) handleListNotifications(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	s.syncMonthlyPaymentNotifications(r.Context())

	all, err := s.store.ListPaymentNotifications(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Bildirimler alınamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())

	visible := []models.PaymentNotification{}
	unreadCount, dueCount := 0, 0
	var totalIncoming, totalCommission, totalExpense, totalNet float64

	for _, raw := range all {
		n, ok := notificationVisibleToUser(user, raw, partnerships)
		if !ok {
			continue
		}
		visible = append(visible, n)
		if !n.IsRead && n.Status != "paid" {
			unreadCount++
		}
		if n.Status == "due" {
			dueCount++
		}
		if n.Status != "paid" {
			totalIncoming += n.IncomingAmount
			totalCommission += n.CommissionAmount
			totalExpense += n.ExpenseAmount
			totalNet += n.NetManagerAmount
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"notifications": visible,
		"unreadCount":   unreadCount,
		"dueCount":      dueCount,
		"summary": map[string]any{
			"totalIncoming":   math.Round(totalIncoming*100) / 100,
			"totalCommission": math.Round(totalCommission*100) / 100,
			"totalExpense":    math.Round(totalExpense*100) / 100,
			"totalNetManager": math.Round(totalNet*100) / 100,
		},
	})
}

func (s *Server) handleMarkNotificationRead(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	n, _ := s.store.GetPaymentNotification(r.Context(), id)
	if n == nil {
		writeError(w, http.StatusNotFound, "Bildirim bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	if _, ok := notificationVisibleToUser(user, *n, partnerships); !ok {
		writeError(w, http.StatusForbidden, "Bu bildirime erişim yetkiniz yok")
		return
	}
	if err := s.store.MarkNotificationRead(r.Context(), id, user.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "Bildirim güncellenemedi")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleMarkNotificationPaid(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	canPay := user.Role == models.RoleAdmin || user.Role == models.RoleManager || user.Role == models.RoleAccountant ||
		user.Permissions.CanManageCosts || user.Permissions.CanManageCommissions
	if !canPay || user.Role == models.RoleEmployee {
		writeError(w, http.StatusForbidden, "Ödeme/tahsilat onayı yalnızca muhasebeci, müdür veya yönetici tarafından yapılabilir")
		return
	}
	id := r.PathValue("id")
	n, _ := s.store.GetPaymentNotification(r.Context(), id)
	if n == nil {
		writeError(w, http.StatusNotFound, "Bildirim bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	if _, ok := notificationVisibleToUser(user, *n, partnerships); !ok {
		s.audit(r.Context(), r, user, "tenant_violation", "payment_notification", id, "foreign_payment_paid")
		writeError(w, http.StatusForbidden, "Güvenlik duvarı: başka şirketin ödeme bildirimi değiştirilemez")
		return
	}
	if err := s.store.MarkNotificationPaid(r.Context(), id, user.ID, time.Now().UTC()); err != nil {
		writeError(w, http.StatusInternalServerError, "Ödeme durumu güncellenemedi")
		return
	}
	s.audit(r.Context(), r, user, "payment_marked_paid", "payment_notification", id, n.BusinessName+" "+n.CycleMonth)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}