package api

import (
	"math"
	"net/http"
	"time"

	"bdy-crm/pkg/models"
	"bdy-crm/pkg/security"
	"bdy-crm/pkg/store"

	"github.com/google/uuid"
)

func (s *Server) handleListDeals(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanViewDeals && !user.Permissions.CanManageDeals {
		writeError(w, http.StatusForbidden, "Anlaşmaları görüntüleme yetkiniz yok")
		return
	}
	deals, err := s.store.ListDeals(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Anlaşmalar alınamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	out := []models.Deal{}
	for _, d := range deals {
		rawLv := store.EvaluateAccess(user, d.CompanyID, d.CreatedBy, d.ACL, partnerships)
		lv := store.EffectiveLevel(user, rawLv, user.Permissions.CanViewDeals, user.Permissions.CanManageDeals, user.Permissions.CanManageDeals)
		if store.CanView(lv) {
			d.AccessLevel = lv
			// Field-Level Security (FLS): mask financial figures from users without CanViewFinancials
			if user.Role != models.RoleAdmin && !user.Permissions.CanViewFinancials {
				d.ContractValue = 0
				d.EstimatedCost = 0
			}
			out = append(out, d)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleCreateDeal(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanManageDeals {
		writeError(w, http.StatusForbidden, "Anlaşma oluşturma yetkiniz yok")
		return
	}
	var body models.Deal
	if err := decodeJSON(w, r, 128*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz anlaşma verisi")
		return
	}
	body.BusinessName = security.CleanText(body.BusinessName, 160)
	if body.BusinessName == "" {
		writeError(w, http.StatusBadRequest, "İş yeri adı zorunludur")
		return
	}
	now := time.Now().UTC()
	if body.StartAt.IsZero() {
		body.StartAt = now
	}
	if body.EndAt.IsZero() {
		if body.DurationDays > 0 {
			body.EndAt = body.StartAt.Add(time.Duration(body.DurationDays) * 24 * time.Hour)
		} else if body.DurationMonths > 0 {
			body.EndAt = body.StartAt.AddDate(0, body.DurationMonths, 0)
		} else {
			body.EndAt = body.StartAt.AddDate(0, 1, 0)
		}
	}
	days := max(int(math.Ceil(body.EndAt.Sub(body.StartAt).Hours()/24.0)), 1)
	if body.DurationMonths <= 0 {
		body.DurationMonths = max(int(math.Round(float64(days)/30.0)), 1)
	}
	if body.Folder == "" {
		body.Folder = "Genel"
	}
	if body.Currency == "" {
		body.Currency = "TRY"
	}
	if body.Status == "" {
		body.Status = "active"
	}
	cid, cleanACL, ok := s.enforceTenantWrite(r.Context(), r, user, security.CleanText(body.CompanyID, 64), body.ACL)
	if !ok {
		writeError(w, http.StatusForbidden, "Güvenlik duvarı: başka şirketin alanına anlaşma eklenemez")
		return
	}

	d := &models.Deal{
		ID:             uuid.NewString(),
		Folder:         security.CleanText(body.Folder, 80),
		CompanyID:      cid,
		PartnershipID:  security.CleanText(body.PartnershipID, 64),
		BusinessName:   body.BusinessName,
		ContactName:    security.CleanText(body.ContactName, 120),
		ContactPhone:   security.CleanText(body.ContactPhone, 50),
		ContactEmail:   security.CleanText(body.ContactEmail, 120),
		Address:        security.CleanText(body.Address, 250),
		DurationMonths: body.DurationMonths,
		DurationDays:   days,
		StartAt:        body.StartAt.UTC(),
		EndAt:          body.EndAt.UTC(),
		ContractValue:  body.ContractValue,
		EstimatedCost:  body.EstimatedCost,
		Currency:       security.CleanText(body.Currency, 10),
		Status:         security.CleanText(body.Status, 24),
		Notes:          security.CleanText(body.Notes, 2000),
		AssignedUserID: security.CleanText(body.AssignedUserID, 64),
		ACL:            cleanACL,
		CreatedBy:      user.ID,
		CreatedAt:      now,
		UpdatedAt:      now,
	}
	store.EnrichDeal(d)
	if err := s.store.CreateDeal(r.Context(), d); err != nil {
		writeError(w, http.StatusInternalServerError, "Anlaşma kaydedilemedi")
		return
	}
	d.AccessLevel = "manage"
	s.audit(r.Context(), r, user, "create", "deal", d.ID, d.BusinessName)
	writeJSON(w, http.StatusCreated, d)
}

func (s *Server) handleUpdateDeal(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	existing, _ := s.store.GetDeal(r.Context(), id)
	if existing == nil {
		writeError(w, http.StatusNotFound, "Anlaşma bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	rawLv := store.EvaluateAccess(user, existing.CompanyID, existing.CreatedBy, existing.ACL, partnerships)
	lv := store.EffectiveLevel(user, rawLv, user.Permissions.CanViewDeals, user.Permissions.CanManageDeals, user.Permissions.CanManageDeals)
	if !store.CanEdit(lv) {
		writeError(w, http.StatusForbidden, "Bu anlaşmayı düzenleme yetkiniz yok")
		return
	}
	var body models.Deal
	if err := decodeJSON(w, r, 128*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz veri")
		return
	}
	nextComp := security.CleanText(body.CompanyID, 64)
	if nextComp == "" { nextComp = existing.CompanyID }
	nextACL := body.ACL
	if !store.CanManage(lv) || nextACL.Scope == "" { nextACL = existing.ACL }
	cid, cleanACL, ok := s.enforceTenantWrite(r.Context(), r, user, nextComp, nextACL)
	if !ok {
		writeError(w, http.StatusForbidden, "Güvenlik duvarı: anlaşma yetkisiz şirkete taşınamaz")
		return
	}
	body.CompanyID = cid
	body.ACL = cleanACL
	if user.Role != models.RoleAdmin && !user.Permissions.CanViewFinancials {
		body.ContractValue = existing.ContractValue
		body.EstimatedCost = existing.EstimatedCost
	}
	body.ID = id
	body.CreatedBy = existing.CreatedBy
	body.CreatedAt = existing.CreatedAt
	body.UpdatedAt = time.Now().UTC()
	body.BusinessName = security.CleanText(body.BusinessName, 160)
	body.Folder = security.CleanText(body.Folder, 80)
	body.ContactName = security.CleanText(body.ContactName, 120)
	body.ContactPhone = security.CleanText(body.ContactPhone, 50)
	body.ContactEmail = security.CleanText(body.ContactEmail, 120)
	body.Address = security.CleanText(body.Address, 250)
	body.Notes = security.CleanText(body.Notes, 2000)
	if body.StartAt.IsZero() {
		body.StartAt = existing.StartAt
	}
	if body.EndAt.IsZero() {
		body.EndAt = existing.EndAt
	}
	body.DurationDays = max(int(math.Ceil(body.EndAt.Sub(body.StartAt).Hours()/24.0)), 1)
	if body.DurationMonths <= 0 {
		body.DurationMonths = max(int(math.Round(float64(body.DurationDays)/30.0)), 1)
	}
	store.EnrichDeal(&body)
	if err := s.store.UpdateDeal(r.Context(), &body); err != nil {
		writeError(w, http.StatusInternalServerError, "Anlaşma güncellenemedi")
		return
	}
	body.AccessLevel = lv
	s.audit(r.Context(), r, user, "update", "deal", id, body.BusinessName)
	writeJSON(w, http.StatusOK, body)
}

func (s *Server) handleDeleteDeal(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	existing, _ := s.store.GetDeal(r.Context(), id)
	if existing == nil {
		writeError(w, http.StatusNotFound, "Anlaşma bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	rawLv := store.EvaluateAccess(user, existing.CompanyID, existing.CreatedBy, existing.ACL, partnerships)
	lv := store.EffectiveLevel(user, rawLv, user.Permissions.CanViewDeals, user.Permissions.CanManageDeals, user.Permissions.CanManageDeals)
	if !store.CanManage(lv) {
		writeError(w, http.StatusForbidden, "Silme yetkiniz yok")
		return
	}
	if err := s.store.DeleteDeal(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, "Anlaşma silinemedi")
		return
	}
	s.audit(r.Context(), r, user, "delete", "deal", id, existing.BusinessName)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListCosts(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanViewCosts && !user.Permissions.CanManageCosts {
		writeError(w, http.StatusForbidden, "Maliyet tablosunu görüntüleme yetkiniz yok")
		return
	}
	items, err := s.store.ListCosts(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Maliyetler alınamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	out := []models.CostItem{}
	for _, c := range items {
		rawLv := store.EvaluateAccess(user, c.CompanyID, c.CreatedBy, c.ACL, partnerships)
		lv := store.EffectiveLevel(user, rawLv, user.Permissions.CanViewCosts, user.Permissions.CanManageCosts, user.Permissions.CanManageCosts)
		if store.CanView(lv) {
			c.AccessLevel = lv
			out = append(out, c)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleCreateCost(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanManageCosts {
		writeError(w, http.StatusForbidden, "Maliyet ekleme yetkiniz yok")
		return
	}
	var body models.CostItem
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz maliyet verisi")
		return
	}
	body.Title = security.CleanText(body.Title, 160)
	if body.Title == "" {
		writeError(w, http.StatusBadRequest, "Maliyet başlığı zorunludur")
		return
	}
	if body.Quantity <= 0 {
		body.Quantity = 1
	}
	if body.Currency == "" {
		body.Currency = "TRY"
	}
	if body.Status == "" {
		body.Status = "planned"
	}
	if body.CostDate == "" {
		body.CostDate = time.Now().Format("2006-01-02")
	}
	cid, cleanACL, ok := s.enforceTenantWrite(r.Context(), r, user, security.CleanText(body.CompanyID, 64), body.ACL)
	if !ok {
		writeError(w, http.StatusForbidden, "Güvenlik duvarı: başka şirketin alanına maliyet eklenemez")
		return
	}
	now := time.Now().UTC()
	c := &models.CostItem{
		ID:        uuid.NewString(),
		CompanyID: cid,
		DealID:    security.CleanText(body.DealID, 64),
		Category:  security.CleanText(body.Category, 80),
		Title:     body.Title,
		UnitCost:  body.UnitCost,
		Quantity:  body.Quantity,
		Total:     math.Round(body.UnitCost*body.Quantity*100) / 100,
		Currency:  security.CleanText(body.Currency, 10),
		CostDate:  security.CleanText(body.CostDate, 20),
		Status:    security.CleanText(body.Status, 24),
		Notes:     security.CleanText(body.Notes, 500),
		ACL:       cleanACL,
		CreatedBy: user.ID,
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := s.store.CreateCost(r.Context(), c); err != nil {
		writeError(w, http.StatusInternalServerError, "Maliyet kaydedilemedi")
		return
	}
	c.AccessLevel = "manage"
	s.audit(r.Context(), r, user, "create", "cost", c.ID, c.Title)
	writeJSON(w, http.StatusCreated, c)
}

func (s *Server) handleUpdateCost(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	existing, _ := s.store.GetCost(r.Context(), id)
	if existing == nil {
		writeError(w, http.StatusNotFound, "Kayıt bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	rawLv := store.EvaluateAccess(user, existing.CompanyID, existing.CreatedBy, existing.ACL, partnerships)
	lv := store.EffectiveLevel(user, rawLv, user.Permissions.CanViewCosts, user.Permissions.CanManageCosts, user.Permissions.CanManageCosts)
	if !store.CanEdit(lv) {
		writeError(w, http.StatusForbidden, "Düzenleme yetkiniz yok")
		return
	}
	var body models.CostItem
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz veri")
		return
	}
	nextComp := security.CleanText(body.CompanyID, 64)
	if nextComp == "" { nextComp = existing.CompanyID }
	nextACL := body.ACL
	if !store.CanManage(lv) || nextACL.Scope == "" { nextACL = existing.ACL }
	cid, cleanACL, ok := s.enforceTenantWrite(r.Context(), r, user, nextComp, nextACL)
	if !ok {
		writeError(w, http.StatusForbidden, "Güvenlik duvarı: maliyet yetkisiz şirkete taşınamaz")
		return
	}
	body.CompanyID = cid
	body.ACL = cleanACL
	body.ID = id
	body.CreatedBy = existing.CreatedBy
	body.CreatedAt = existing.CreatedAt
	body.UpdatedAt = time.Now().UTC()
	body.Title = security.CleanText(body.Title, 160)
	body.Category = security.CleanText(body.Category, 80)
	body.Notes = security.CleanText(body.Notes, 500)
	if body.Quantity <= 0 {
		body.Quantity = 1
	}
	body.Total = math.Round(body.UnitCost*body.Quantity*100) / 100
	if err := s.store.UpdateCost(r.Context(), &body); err != nil {
		writeError(w, http.StatusInternalServerError, "Güncellenemedi")
		return
	}
	body.AccessLevel = lv
	s.audit(r.Context(), r, user, "update", "cost", id, body.Title)
	writeJSON(w, http.StatusOK, body)
}

func (s *Server) handleDeleteCost(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	existing, _ := s.store.GetCost(r.Context(), id)
	if existing == nil {
		writeError(w, http.StatusNotFound, "Kayıt bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	rawLv := store.EvaluateAccess(user, existing.CompanyID, existing.CreatedBy, existing.ACL, partnerships)
	lv := store.EffectiveLevel(user, rawLv, user.Permissions.CanViewDeals, user.Permissions.CanManageDeals, user.Permissions.CanManageDeals)
	if !store.CanManage(lv) {
		writeError(w, http.StatusForbidden, "Silme yetkiniz yok")
		return
	}
	if err := s.store.DeleteCost(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, "Silinemedi")
		return
	}
	s.audit(r.Context(), r, user, "delete", "cost", id, existing.Title)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func taskAssignedToUser(user *models.User, t models.TaskItem) bool {
	if t.AssignedUserID != "" && t.AssignedUserID == user.ID {
		return true
	}
	if t.AssignedGroupID != "" {
		for _, gid := range user.GroupIDs {
			if gid == t.AssignedGroupID {
				return true
			}
		}
	}
	return false
}

func (s *Server) handleListTasks(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanViewTasks && !user.Permissions.CanUpdateOwnTasks && !user.Permissions.CanManageTasks {
		writeError(w, http.StatusForbidden, "Görev tablosunu görüntüleme yetkiniz yok")
		return
	}
	items, err := s.store.ListTasks(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Görevler alınamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	out := []models.TaskItem{}
	for _, t := range items {
		assigned := taskAssignedToUser(user, t)
		if user.Role == models.RoleEmployee && !user.Permissions.CanManageTasks {
			// Employees only see tasks assigned to them, their klasman, or explicitly granted in ACL
			explicit := (t.ACL.UserAccess != nil && t.ACL.UserAccess[user.ID] != "")
			if !explicit && t.ACL.GroupAccess != nil {
				for _, gid := range user.GroupIDs {
					if t.ACL.GroupAccess[gid] != "" {
						explicit = true
						break
					}
				}
			}
			if !assigned && !explicit {
				continue
			}
		}
		rawLv := store.EvaluateAccess(user, t.CompanyID, t.CreatedBy, t.ACL, partnerships)
		if assigned && rawLv == "none" {
			rawLv = "edit"
		}
		canEditTask := user.Permissions.CanManageTasks || (assigned && user.Permissions.CanUpdateOwnTasks)
		lv := store.EffectiveLevel(user, rawLv, user.Permissions.CanViewTasks || assigned, canEditTask, user.Permissions.CanManageTasks)
		if store.CanView(lv) {
			t.AccessLevel = lv
			out = append(out, t)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleCreateTask(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanManageTasks {
		writeError(w, http.StatusForbidden, "Görev ekleme yetkiniz yok")
		return
	}
	var body models.TaskItem
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz görev verisi")
		return
	}
	body.Title = security.CleanText(body.Title, 180)
	if body.Title == "" {
		writeError(w, http.StatusBadRequest, "Görev başlığı zorunludur")
		return
	}
	if body.Priority == "" {
		body.Priority = "medium"
	}
	if body.Status == "" {
		body.Status = "todo"
	}
	cid, cleanACL, ok := s.enforceTenantWrite(r.Context(), r, user, security.CleanText(body.CompanyID, 64), body.ACL)
	if !ok {
		writeError(w, http.StatusForbidden, "Güvenlik duvarı: başka şirketin alanına görev eklenemez")
		return
	}
	now := time.Now().UTC()
	t := &models.TaskItem{
		ID:              uuid.NewString(),
		CompanyID:       cid,
		DealID:          security.CleanText(body.DealID, 64),
		Title:           body.Title,
		Description:     security.CleanText(body.Description, 1000),
		AssignedUserID:  security.CleanText(body.AssignedUserID, 64),
		AssignedGroupID: security.CleanText(body.AssignedGroupID, 64),
		Priority:        security.CleanText(body.Priority, 20),
		Status:          security.CleanText(body.Status, 24),
		DueAt:           security.CleanText(body.DueAt, 32),
		ACL:             cleanACL,
		CreatedBy:       user.ID,
		CreatedAt:       now,
		UpdatedAt:       now,
	}
	if err := s.store.CreateTask(r.Context(), t); err != nil {
		writeError(w, http.StatusInternalServerError, "Görev kaydedilemedi")
		return
	}
	t.AccessLevel = "manage"
	s.audit(r.Context(), r, user, "create", "task", t.ID, t.Title)
	writeJSON(w, http.StatusCreated, t)
}

func (s *Server) handleUpdateTask(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	existing, _ := s.store.GetTask(r.Context(), id)
	if existing == nil {
		writeError(w, http.StatusNotFound, "Görev bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	assigned := taskAssignedToUser(user, *existing)
	rawLv := store.EvaluateAccess(user, existing.CompanyID, existing.CreatedBy, existing.ACL, partnerships)
	if assigned && rawLv == "none" {
		rawLv = "edit"
	}
	canManage := user.Role == models.RoleAdmin || user.Permissions.CanManageTasks
	canUpdateStatus := canManage || (assigned && user.Permissions.CanUpdateOwnTasks)
	if !canUpdateStatus || !store.CanView(rawLv) {
		writeError(w, http.StatusForbidden, "Bu görevi düzenleme yetkiniz yok")
		return
	}
	var body models.TaskItem
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz veri")
		return
	}
	if !canManage {
		// Employees without CanManageTasks may ONLY update task status on their assigned/klasman task
		nextStatus := security.CleanText(body.Status, 24)
		body = *existing
		if nextStatus != "" {
			body.Status = nextStatus
		}
	} else {
		nextComp := security.CleanText(body.CompanyID, 64)
		if nextComp == "" { nextComp = existing.CompanyID }
		nextACL := body.ACL
		if nextACL.Scope == "" { nextACL = existing.ACL }
		cid, cleanACL, ok := s.enforceTenantWrite(r.Context(), r, user, nextComp, nextACL)
		if !ok {
			writeError(w, http.StatusForbidden, "Güvenlik duvarı: görev yetkisiz şirkete taşınamaz")
			return
		}
		body.CompanyID = cid
		body.ACL = cleanACL
		body.ID = id
		body.CreatedBy = existing.CreatedBy
		body.CreatedAt = existing.CreatedAt
		body.Title = security.CleanText(body.Title, 180)
		body.Description = security.CleanText(body.Description, 1000)
	}
	body.UpdatedAt = time.Now().UTC()
	lv := store.EffectiveLevel(user, rawLv, true, canUpdateStatus, canManage)
	if err := s.store.UpdateTask(r.Context(), &body); err != nil {
		writeError(w, http.StatusInternalServerError, "Güncellenemedi")
		return
	}
	body.AccessLevel = lv
	s.audit(r.Context(), r, user, "update", "task", id, body.Title)
	writeJSON(w, http.StatusOK, body)
}

func (s *Server) handleDeleteTask(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanManageTasks {
		writeError(w, http.StatusForbidden, "Görev silme yetkiniz yok")
		return
	}
	id := r.PathValue("id")
	existing, _ := s.store.GetTask(r.Context(), id)
	if existing == nil {
		writeError(w, http.StatusNotFound, "Görev bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	rawLv := store.EvaluateAccess(user, existing.CompanyID, existing.CreatedBy, existing.ACL, partnerships)
	lv := store.EffectiveLevel(user, rawLv, user.Permissions.CanViewDeals, user.Permissions.CanManageDeals, user.Permissions.CanManageDeals)
	if !store.CanManage(lv) {
		writeError(w, http.StatusForbidden, "Silme yetkiniz yok")
		return
	}
	if err := s.store.DeleteTask(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, "Silinemedi")
		return
	}
	s.audit(r.Context(), r, user, "delete", "task", id, existing.Title)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleAnalytics(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && (!user.Permissions.CanViewReports || !user.Permissions.CanViewFinancials) {
		writeError(w, http.StatusForbidden, "İstatistik raporlarını görüntüleme yetkiniz yok")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	deals, _ := s.store.ListDeals(r.Context())
	costs, _ := s.store.ListCosts(r.Context())
	tasks, _ := s.store.ListTasks(r.Context())
	files, _ := s.store.ListPortalFiles(r.Context())
	companies, _ := s.store.ListCompanies(r.Context())

	compNames := map[string]string{}
	for _, c := range companies {
		compNames[c.ID] = c.Name
	}

	var totalRevenue, totalEstimatedDealCost, totalCosts, paidCosts float64
	activeDeals, expiringDeals, expiredDeals := 0, 0, 0
	byCompany := map[string]map[string]float64{}
	byMonth := map[string]map[string]float64{}

	for _, d := range deals {
		if !store.CanView(store.EvaluateAccess(user, d.CompanyID, d.CreatedBy, d.ACL, partnerships)) {
			continue
		}
		totalRevenue += d.ContractValue
		totalEstimatedDealCost += d.EstimatedCost
		switch d.ComputedStatus {
		case "active":
			activeDeals++
		case "expiring":
			activeDeals++
			expiringDeals++
		case "expired":
			expiredDeals++
		}
		cName := compNames[d.CompanyID]
		if cName == "" {
			cName = "Genel"
		}
		if byCompany[cName] == nil {
			byCompany[cName] = map[string]float64{}
		}
		byCompany[cName]["revenue"] += d.ContractValue
		byCompany[cName]["deals"] += 1

		ym := d.StartAt.Format("2006-01")
		if byMonth[ym] == nil {
			byMonth[ym] = map[string]float64{}
		}
		byMonth[ym]["revenue"] += d.ContractValue
	}

	costByCategory := map[string]float64{}
	for _, c := range costs {
		if !store.CanView(store.EvaluateAccess(user, c.CompanyID, c.CreatedBy, c.ACL, partnerships)) {
			continue
		}
		totalCosts += c.Total
		if c.Status == "paid" {
			paidCosts += c.Total
		}
		cat := c.Category
		if cat == "" {
			cat = "Genel"
		}
		costByCategory[cat] += c.Total

		cName := compNames[c.CompanyID]
		if cName == "" {
			cName = "Genel"
		}
		if byCompany[cName] == nil {
			byCompany[cName] = map[string]float64{}
		}
		byCompany[cName]["cost"] += c.Total

		if len(c.CostDate) >= 7 {
			ym := c.CostDate[:7]
			if byMonth[ym] == nil {
				byMonth[ym] = map[string]float64{}
			}
			byMonth[ym]["cost"] += c.Total
		}
	}

	taskCounts := map[string]int{"todo": 0, "in_progress": 0, "review": 0, "done": 0}
	for _, t := range tasks {
		lv := store.EvaluateAccess(user, t.CompanyID, t.CreatedBy, t.ACL, partnerships)
		if t.AssignedUserID == user.ID && lv == "none" {
			lv = "view"
		}
		if !store.CanView(lv) {
			continue
		}
		taskCounts[t.Status]++
	}

	var portalOrig, portalComp int64
	for _, f := range files {
		if store.CanView(store.EvaluateAccess(user, f.CompanyID, f.UploadedBy, f.ACL, partnerships)) {
			portalOrig += f.OriginalSize
			portalComp += f.CompressedSize
		}
	}
	savedPct := 0.0
	if portalOrig > 0 {
		savedPct = math.Round((1.0-float64(portalComp)/float64(portalOrig))*1000) / 10
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"summary": map[string]any{
			"totalRevenue":          totalRevenue,
			"totalCosts":            totalCosts,
			"paidCosts":             paidCosts,
			"estimatedDealCosts":    totalEstimatedDealCost,
			"netProfit":             totalRevenue - totalCosts,
			"activeDeals":           activeDeals,
			"expiringDeals":         expiringDeals,
			"expiredDeals":          expiredDeals,
			"portalOriginalBytes":   portalOrig,
			"portalCompressedBytes": portalComp,
			"portalSavedPercent":    savedPct,
		},
		"taskCounts":     taskCounts,
		"costByCategory": costByCategory,
		"byCompany":      byCompany,
		"byMonth":        byMonth,
	})
}