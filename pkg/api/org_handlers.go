package api

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"time"

	"bdy-crm/pkg/models"
	"bdy-crm/pkg/security"
	"bdy-crm/pkg/store"

	"github.com/google/uuid"
)

func (s *Server) handleListCompanies(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	companies, err := s.store.ListCompanies(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Şirketler alınamadı")
		return
	}
	if user.Role != models.RoleAdmin {
		partnerships, _ := s.store.ListPartnerships(r.Context())
		eff := store.EffectiveCompanyIDs(user, partnerships, false)
		out := []models.Company{}
		for _, c := range companies {
			if slices.Contains(eff, c.ID) {
				out = append(out, c)
			}
		}
		companies = out
	}
	writeJSON(w, http.StatusOK, companies)
}

func (s *Server) handleCreateCompany(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin {
		writeError(w, http.StatusForbidden, "Şirket oluşturma yetkisi yalnızca yöneticidedir")
		return
	}
	var body models.Company
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz şirket verisi")
		return
	}
	body.Name = security.CleanText(body.Name, 120)
	if body.Name == "" {
		writeError(w, http.StatusBadRequest, "Şirket adı zorunludur")
		return
	}
	c := &models.Company{
		ID:        uuid.NewString(),
		Name:      body.Name,
		Code:      security.CleanText(body.Code, 32),
		Sector:    security.CleanText(body.Sector, 80),
		TaxNo:     security.CleanText(body.TaxNo, 32),
		Address:   security.CleanText(body.Address, 240),
		Phone:     security.CleanText(body.Phone, 40),
		Notes:     security.CleanText(body.Notes, 500),
		IsActive:  true,
		CreatedAt: time.Now().UTC(),
	}
	if err := s.store.CreateCompany(r.Context(), c); err != nil {
		writeError(w, http.StatusInternalServerError, "Şirket oluşturulamadı")
		return
	}
	s.audit(r.Context(), r, user, "create", "company", c.ID, c.Name)
	writeJSON(w, http.StatusCreated, c)
}

func (s *Server) handleUpdateCompany(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin {
		writeError(w, http.StatusForbidden, "Yetkisiz işlem")
		return
	}
	id := r.PathValue("id")
	var body models.Company
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz veri")
		return
	}
	body.ID = id
	body.Name = security.CleanText(body.Name, 120)
	body.Code = security.CleanText(body.Code, 32)
	body.Sector = security.CleanText(body.Sector, 80)
	body.TaxNo = security.CleanText(body.TaxNo, 32)
	body.Address = security.CleanText(body.Address, 240)
	body.Phone = security.CleanText(body.Phone, 40)
	body.Notes = security.CleanText(body.Notes, 500)
	if err := s.store.UpdateCompany(r.Context(), &body); err != nil {
		writeError(w, http.StatusInternalServerError, "Şirket güncellenemedi")
		return
	}
	s.audit(r.Context(), r, user, "update", "company", id, body.Name)
	writeJSON(w, http.StatusOK, body)
}

func (s *Server) handleDeleteCompany(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin {
		writeError(w, http.StatusForbidden, "Yetkisiz işlem")
		return
	}
	id := r.PathValue("id")
	if err := s.store.DeleteCompany(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, "Şirket silinemedi")
		return
	}
	s.audit(r.Context(), r, user, "delete", "company", id, "")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListPartnerships(w http.ResponseWriter, r *http.Request) {
	list, err := s.store.ListPartnerships(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Ortaklıklar alınamadı")
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func (s *Server) handleCreatePartnership(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin {
		writeError(w, http.StatusForbidden, "Ortaklık bağlama yetkisi yalnızca yöneticidedir")
		return
	}
	var body models.Partnership
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz ortaklık verisi")
		return
	}
	body.Name = security.CleanText(body.Name, 120)
	if body.Name == "" || len(body.CompanyIDs) < 2 {
		writeError(w, http.StatusBadRequest, "Ortaklık adı ve en az 2 şirket seçimi gereklidir")
		return
	}
	p := &models.Partnership{
		ID:         uuid.NewString(),
		Name:       body.Name,
		CompanyIDs: body.CompanyIDs,
		Notes:      security.CleanText(body.Notes, 400),
		CreatedBy:  user.ID,
		CreatedAt:  time.Now().UTC(),
	}
	if err := s.store.CreatePartnership(r.Context(), p); err != nil {
		writeError(w, http.StatusInternalServerError, "Ortaklık oluşturulamadı")
		return
	}
	s.audit(r.Context(), r, user, "create", "partnership", p.ID, p.Name)
	writeJSON(w, http.StatusCreated, p)
}

func (s *Server) handleUpdatePartnership(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin {
		writeError(w, http.StatusForbidden, "Yetkisiz işlem")
		return
	}
	id := r.PathValue("id")
	var body models.Partnership
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz veri")
		return
	}
	body.ID = id
	body.Name = security.CleanText(body.Name, 120)
	body.Notes = security.CleanText(body.Notes, 400)
	if err := s.store.UpdatePartnership(r.Context(), &body); err != nil {
		writeError(w, http.StatusInternalServerError, "Ortaklık güncellenemedi")
		return
	}
	s.audit(r.Context(), r, user, "update", "partnership", id, body.Name)
	writeJSON(w, http.StatusOK, body)
}

func (s *Server) handleDeletePartnership(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin {
		writeError(w, http.StatusForbidden, "Yetkisiz işlem")
		return
	}
	id := r.PathValue("id")
	if err := s.store.DeletePartnership(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, "Ortaklık silinemedi")
		return
	}
	s.audit(r.Context(), r, user, "delete", "partnership", id, "")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListGroups(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	groups, err := s.store.ListGroups(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Klasmanlar alınamadı")
		return
	}
	if user.Role != models.RoleAdmin {
		partnerships, _ := s.store.ListPartnerships(r.Context())
		eff := store.EffectiveCompanyIDs(user, partnerships, false)
		out := []models.Group{}
		for _, g := range groups {
			if g.CompanyID == "" || slices.Contains(eff, g.CompanyID) {
				out = append(out, g)
			}
		}
		groups = out
	}
	writeJSON(w, http.StatusOK, groups)
}

func (s *Server) handleCreateGroup(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanManageGroups {
		writeError(w, http.StatusForbidden, "Klasman oluşturma yetkiniz yok")
		return
	}
	var body models.Group
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz klasman verisi")
		return
	}
	body.Name = security.CleanText(body.Name, 80)
	if body.Name == "" {
		writeError(w, http.StatusBadRequest, "Klasman adı zorunludur")
		return
	}
	dept := strings.TrimSpace(strings.ToLower(body.Department))
	if info, ok := models.FindDepartment(dept); ok {
		dept = info.Code
		if body.Color == "" {
			body.Color = info.Color
		}
	} else {
		dept = ""
	}
	color := security.CleanText(body.Color, 20)
	if color == "" {
		color = "#0f766e"
	}
	g := &models.Group{
		ID:                 uuid.NewString(),
		Name:               body.Name,
		Department:         dept,
		CompanyID:          security.CleanText(body.CompanyID, 64),
		Color:              color,
		Description:        security.CleanText(body.Description, 240),
		DefaultPermissions: body.DefaultPermissions,
		CreatedBy:          user.ID,
		CreatedAt:          time.Now().UTC(),
	}
	if err := s.store.CreateGroup(r.Context(), g); err != nil {
		writeError(w, http.StatusInternalServerError, "Klasman oluşturulamadı")
		return
	}
	s.audit(r.Context(), r, user, "create", "group", g.ID, g.Name)
	writeJSON(w, http.StatusCreated, g)
}

func (s *Server) handleUpdateGroup(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanManageGroups {
		writeError(w, http.StatusForbidden, "Yetkisiz işlem")
		return
	}
	id := r.PathValue("id")
	var body models.Group
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz veri")
		return
	}
	body.ID = id
	body.Name = security.CleanText(body.Name, 80)
	body.Description = security.CleanText(body.Description, 240)
	if info, ok := models.FindDepartment(body.Department); ok {
		body.Department = info.Code
	} else {
		body.Department = ""
	}
	if err := s.store.UpdateGroup(r.Context(), &body); err != nil {
		writeError(w, http.StatusInternalServerError, "Klasman güncellenemedi")
		return
	}
	s.audit(r.Context(), r, user, "update", "group", id, body.Name)
	writeJSON(w, http.StatusOK, body)
}

func (s *Server) handleDeleteGroup(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanManageGroups {
		writeError(w, http.StatusForbidden, "Yetkisiz işlem")
		return
	}
	id := r.PathValue("id")
	if err := s.store.DeleteGroup(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, "Klasman silinemedi")
		return
	}
	s.audit(r.Context(), r, user, "delete", "group", id, "")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// handleToggleGroupMember lets Admin, Manager, or Assistant Manager (CanManageGroups)
// assign/remove company personnel in a Klasman group without granting user-admin rights.
func (s *Server) handleToggleGroupMember(w http.ResponseWriter, r *http.Request) {
	actor := security.UserFromContext(r.Context())
	if actor.Role != models.RoleAdmin && !actor.Permissions.CanManageGroups {
		writeError(w, http.StatusForbidden, "Klasman üyelerini düzenleme yetkiniz yok")
		return
	}
	groupID := r.PathValue("id")
	var body struct {
		UserID string `json:"userId"`
		Member bool   `json:"member"`
	}
	if err := decodeJSON(w, r, 16*1024, &body); err != nil || body.UserID == "" {
		writeError(w, http.StatusBadRequest, "Geçersiz üye isteği")
		return
	}
	groups, _ := s.store.ListGroups(r.Context())
	var grp *models.Group
	for i := range groups {
		if groups[i].ID == groupID {
			grp = &groups[i]
			break
		}
	}
	if grp == nil {
		writeError(w, http.StatusNotFound, "Klasman grubu bulunamadı")
		return
	}
	target, err := s.store.GetUserByID(r.Context(), body.UserID)
	if err != nil || target == nil {
		writeError(w, http.StatusNotFound, "Kullanıcı bulunamadı")
		return
	}
	if target.Role == models.RoleAdmin {
		writeError(w, http.StatusForbidden, "Sistem yöneticisi klasmana eklenemez")
		return
	}
	if actor.Role != models.RoleAdmin {
		partnerships, _ := s.store.ListPartnerships(r.Context())
		eff := store.EffectiveCompanyIDs(actor, partnerships, false)
		if grp.CompanyID != "" && !slices.Contains(eff, grp.CompanyID) {
			writeError(w, http.StatusForbidden, "Başka şirketin klasmanına müdahale edemezsiniz")
			return
		}
		inScope := false
		for _, cid := range target.CompanyIDs {
			if slices.Contains(eff, cid) {
				inScope = true
				break
			}
		}
		if !inScope {
			writeError(w, http.StatusForbidden, "Başka şirketin personeline müdahale edemezsiniz")
			return
		}
	}
	next := make([]string, 0, len(target.GroupIDs)+1)
	for _, gid := range target.GroupIDs {
		if gid != groupID {
			next = append(next, gid)
		}
	}
	if body.Member {
		next = append(next, groupID)
	}
	target.GroupIDs = next
	if err := s.store.UpdateUser(r.Context(), target); err != nil {
		writeError(w, http.StatusInternalServerError, "Klasman üyeliği güncellenemedi")
		return
	}
	action := "group_remove_member"
	if body.Member {
		action = "group_add_member"
	}
	s.audit(r.Context(), r, actor, action, "group", groupID, target.Username+" -> "+grp.Name)
	writeJSON(w, http.StatusOK, target)
}

func (s *Server) ensureDepartmentGroup(ctx context.Context, actor *models.User, deptCode, empType string, companyIDs []string) string {
	info, ok := models.FindDepartment(deptCode)
	if !ok {
		return ""
	}
	targetCompanyID := ""
	if empType != "shared" && len(companyIDs) > 0 {
		targetCompanyID = companyIDs[0]
	}
	groups, err := s.store.ListGroups(ctx)
	if err != nil {
		return ""
	}
	// Prefer exact match by (companyId, department) or (companyId, canonical group name)
	for _, g := range groups {
		if g.CompanyID == targetCompanyID && (g.Department == info.Code || strings.EqualFold(g.Name, info.DefaultGroupName)) {
			return g.ID
		}
	}
	// Auto-create canonical Klasman group cleanly in SQL
	newGrp := &models.Group{
		ID:          uuid.NewString(),
		Name:        info.DefaultGroupName,
		Department:  info.Code,
		CompanyID:   targetCompanyID,
		Color:       info.Color,
		Description: info.Label + " birimi standart klasman grubu",
		CreatedBy:   actor.ID,
		CreatedAt:   time.Now().UTC(),
	}
	if err := s.store.CreateGroup(ctx, newGrp); err != nil {
		return ""
	}
	return newGrp.ID
}

func (s *Server) handleListUsers(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	users, err := s.store.ListUsers(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Kullanıcılar alınamadı")
		return
	}
	if user.Role != models.RoleAdmin {
		partnerships, _ := s.store.ListPartnerships(r.Context())
		eff := store.EffectiveCompanyIDs(user, partnerships, false)
		out := []models.User{}
		for _, u := range users {
			if u.ID == user.ID {
				out = append(out, u)
				continue
			}
			for _, cid := range u.CompanyIDs {
				if slices.Contains(eff, cid) {
					out = append(out, u)
					break
				}
			}
		}
		users = out
	}
	writeJSON(w, http.StatusOK, users)
}

func (s *Server) handleCreateUser(w http.ResponseWriter, r *http.Request) {
	actor := security.UserFromContext(r.Context())
	if actor.Role != models.RoleAdmin && !actor.Permissions.CanManageUsers {
		writeError(w, http.StatusForbidden, "Kullanıcı ekleme yetkiniz yok")
		return
	}
	var body struct {
		Username        string              `json:"username"`
		Password        string              `json:"password"`
		DisplayName     string              `json:"displayName"`
		Title           string              `json:"title"`
		Department      string              `json:"department"`
		Role            models.Role         `json:"role"`
		EmploymentType  string              `json:"employmentType"`
		CompanyIDs      []string            `json:"companyIds"`
		GroupIDs        []string            `json:"groupIds"`
		AutoAssignGroup bool                `json:"autoAssignGroup"`
		Permissions     *models.Permissions `json:"permissions"`
	}
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz kullanıcı verisi")
		return
	}
	body.Username = strings.TrimSpace(body.Username)
	if !security.ValidUsername(body.Username) {
		writeError(w, http.StatusBadRequest, "Kullanıcı adı 3-40 karakter ve harf/rakam/._- olmalıdır")
		return
	}
	role := body.Role
	if role == "" {
		role = models.RoleEmployee
	}
	if !models.IsValidRole(role) {
		writeError(w, http.StatusBadRequest, "Geçersiz rol seçimi")
		return
	}
	if actor.Role != models.RoleAdmin && role != models.RoleEmployee && role != models.RoleAccountant && role != models.RoleAssistantManager {
		writeError(w, http.StatusForbidden, "Yalnızca sistem yöneticisi müdür veya yönetici oluşturabilir")
		return
	}
	existing, _ := s.store.GetUserByUsername(r.Context(), body.Username)
	if existing != nil {
		writeError(w, http.StatusConflict, "Bu kullanıcı adı zaten kayıtlı")
		return
	}
	hash, err := security.HashPassword(body.Password)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	empType := body.EmploymentType
	if empType != "shared" {
		empType = "company"
	}
	perms := models.DefaultPermissions(role)
	if body.Permissions != nil {
		perms = *body.Permissions
	}
	if role == models.RoleAdmin {
		perms = models.DefaultPermissions(models.RoleAdmin)
	}
	if actor.Role != models.RoleAdmin {
		// Prevent privilege escalation: a manager cannot grant permissions they do not hold
		perms = clampPermissions(perms, actor.Permissions)
	}
	perms = models.EnforceRoleCeiling(role, perms)
	if body.CompanyIDs == nil {
		body.CompanyIDs = []string{}
	}
	if body.GroupIDs == nil {
		body.GroupIDs = []string{}
	}
	normDept, normTitle := models.NormalizeJobAssignment(role, body.Department, security.CleanText(body.Title, 80))
	if body.AutoAssignGroup && role != models.RoleAdmin && normDept != "" {
		if autoGID := s.ensureDepartmentGroup(r.Context(), actor, normDept, empType, body.CompanyIDs); autoGID != "" && !slices.Contains(body.GroupIDs, autoGID) {
			body.GroupIDs = append(body.GroupIDs, autoGID)
		}
	}
	u := &models.User{
		ID:             uuid.NewString(),
		Username:       body.Username,
		PasswordHash:   hash,
		DisplayName:    security.CleanText(body.DisplayName, 100),
		Title:          normTitle,
		Department:     normDept,
		Role:           role,
		EmploymentType: empType,
		CompanyIDs:     body.CompanyIDs,
		GroupIDs:       body.GroupIDs,
		Permissions:    perms,
		Preferences:    models.DefaultPreferences(),
		IsActive:       true,
		TokenVersion:   1,
		CreatedBy:      actor.ID,
		CreatedAt:      time.Now().UTC(),
	}
	if u.DisplayName == "" {
		u.DisplayName = u.Username
	}
	if err := s.store.CreateUser(r.Context(), u); err != nil {
		writeError(w, http.StatusInternalServerError, "Kullanıcı oluşturulamadı")
		return
	}
	// Read-after-write DB proof: guarantee stored hash verifies against submitted password
	saved, vErr := s.store.GetUserByUsername(r.Context(), u.Username)
	if vErr != nil || saved == nil || !security.VerifyPassword(saved.PasswordHash, body.Password) {
		_ = s.store.DeleteUser(r.Context(), u.ID)
		writeError(w, http.StatusInternalServerError, "Veritabanı şifre doğrulaması başarısız oldu, kayıt geri alındı")
		return
	}
	s.audit(r.Context(), r, actor, "create", "user", u.ID, u.Username+" role="+string(u.Role))
	writeJSON(w, http.StatusCreated, saved)
}

func (s *Server) handleUpdateUser(w http.ResponseWriter, r *http.Request) {
	actor := security.UserFromContext(r.Context())
	if actor.Role != models.RoleAdmin && !actor.Permissions.CanManageUsers {
		writeError(w, http.StatusForbidden, "Kullanıcı düzenleme yetkiniz yok")
		return
	}
	id := r.PathValue("id")
	target, err := s.store.GetUserByID(r.Context(), id)
	if err != nil || target == nil {
		writeError(w, http.StatusNotFound, "Kullanıcı bulunamadı")
		return
	}
	if (target.Role == models.RoleAdmin || (target.Role == models.RoleManager && target.ID != actor.ID)) && actor.Role != models.RoleAdmin {
		writeError(w, http.StatusForbidden, "Yönetici veya başka müdür hesabı düzenlenemez")
		return
	}
	var body struct {
		DisplayName     string              `json:"displayName"`
		Title           string              `json:"title"`
		Department      string              `json:"department"`
		Role            models.Role         `json:"role"`
		EmploymentType  string              `json:"employmentType"`
		CompanyIDs      []string            `json:"companyIds"`
		GroupIDs        []string            `json:"groupIds"`
		AutoAssignGroup bool                `json:"autoAssignGroup"`
		Permissions     *models.Permissions `json:"permissions"`
		IsActive        *bool               `json:"isActive"`
		NewPassword     string              `json:"newPassword"`
	}
	if err := decodeJSON(w, r, 64*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz veri")
		return
	}
	if body.DisplayName != "" {
		target.DisplayName = security.CleanText(body.DisplayName, 100)
	}
	if body.Role != "" && models.IsValidRole(body.Role) {
		if actor.Role == models.RoleAdmin {
			target.Role = body.Role
			target.Permissions = models.EnforceRoleCeiling(target.Role, target.Permissions)
		} else if body.Role == models.RoleEmployee || body.Role == models.RoleAccountant || body.Role == models.RoleAssistantManager {
			target.Role = body.Role
			target.Permissions = models.EnforceRoleCeiling(target.Role, target.Permissions)
		}
	}
	if body.EmploymentType == "shared" || body.EmploymentType == "company" {
		target.EmploymentType = body.EmploymentType
	}
	if body.CompanyIDs != nil {
		target.CompanyIDs = body.CompanyIDs
	}
	if body.GroupIDs != nil {
		target.GroupIDs = body.GroupIDs
	}
	if body.Title != "" || body.Department != "" {
		normDept, normTitle := models.NormalizeJobAssignment(target.Role, body.Department, security.CleanText(body.Title, 80))
		target.Department = normDept
		target.Title = normTitle
	}
	if body.AutoAssignGroup && target.Role != models.RoleAdmin && target.Department != "" {
		if autoGID := s.ensureDepartmentGroup(r.Context(), actor, target.Department, target.EmploymentType, target.CompanyIDs); autoGID != "" && !slices.Contains(target.GroupIDs, autoGID) {
			target.GroupIDs = append(target.GroupIDs, autoGID)
		}
	}
	if body.Permissions != nil {
		p := *body.Permissions
		if actor.Role != models.RoleAdmin {
			p = clampPermissions(p, actor.Permissions)
		}
		target.Permissions = models.EnforceRoleCeiling(target.Role, p)
	}
	if body.IsActive != nil && target.ID != actor.ID {
		target.IsActive = *body.IsActive
	}
	revoke := false
	if body.IsActive != nil && !*body.IsActive {
		revoke = true
	}
	if body.NewPassword != "" {
		hash, err := security.HashPassword(body.NewPassword)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		target.PasswordHash = hash
		revoke = true
	}
	if target.TokenVersion <= 0 {
		target.TokenVersion = 1
	}
	if revoke {
		target.TokenVersion++
	}
	if err := s.store.UpdateUser(r.Context(), target); err != nil {
		writeError(w, http.StatusInternalServerError, "Kullanıcı güncellenemedi")
		return
	}
	if body.NewPassword != "" {
		_ = s.store.UnlockUser(r.Context(), target.ID)
		target.FailedAttempts = 0
		target.LockedUntil = nil
		saved, vErr := s.store.GetUserByUsername(r.Context(), target.Username)
		if vErr != nil || saved == nil || !security.VerifyPassword(saved.PasswordHash, body.NewPassword) {
			writeError(w, http.StatusInternalServerError, "Yeni şifre veritabanında doğrulanamadı")
			return
		}
		target = saved
	}
	detail := target.Username
	if body.NewPassword != "" {
		detail += " (password_updated)"
	}
	s.audit(r.Context(), r, actor, "update", "user", target.ID, detail)
	writeJSON(w, http.StatusOK, target)
}

func (s *Server) handleDeleteUser(w http.ResponseWriter, r *http.Request) {
	actor := security.UserFromContext(r.Context())
	if actor.Role != models.RoleAdmin && !actor.Permissions.CanManageUsers {
		writeError(w, http.StatusForbidden, "Yetkisiz işlem")
		return
	}
	id := r.PathValue("id")
	if id == actor.ID {
		writeError(w, http.StatusBadRequest, "Kendi hesabınızı silemezsiniz")
		return
	}
	target, _ := s.store.GetUserByID(r.Context(), id)
	if target == nil {
		writeError(w, http.StatusNotFound, "Kullanıcı bulunamadı")
		return
	}
	if target.Role == models.RoleAdmin && actor.Role != models.RoleAdmin {
		writeError(w, http.StatusForbidden, "Yönetici silinemez")
		return
	}
	if err := s.store.DeleteUser(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, "Kullanıcı silinemedi")
		return
	}
	s.audit(r.Context(), r, actor, "delete", "user", id, target.Username)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleUnlockUser(w http.ResponseWriter, r *http.Request) {
	actor := security.UserFromContext(r.Context())
	if actor.Role != models.RoleAdmin && !actor.Permissions.CanManageUsers {
		writeError(w, http.StatusForbidden, "Yetkisiz işlem")
		return
	}
	id := r.PathValue("id")
	target, _ := s.store.GetUserByID(r.Context(), id)
	if target == nil {
		writeError(w, http.StatusNotFound, "Kullanıcı bulunamadı")
		return
	}
	if err := s.store.UnlockUser(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, "Kilit kaldırılamadı")
		return
	}
	s.audit(r.Context(), r, actor, "unlock_user", "user", id, target.Username)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleRevokeUserSessions(w http.ResponseWriter, r *http.Request) {
	actor := security.UserFromContext(r.Context())
	if actor.Role != models.RoleAdmin && !actor.Permissions.CanManageUsers {
		writeError(w, http.StatusForbidden, "Yetkisiz işlem")
		return
	}
	id := r.PathValue("id")
	target, _ := s.store.GetUserByID(r.Context(), id)
	if target == nil {
		writeError(w, http.StatusNotFound, "Kullanıcı bulunamadı")
		return
	}
	if target.Role == models.RoleAdmin && actor.Role != models.RoleAdmin {
		writeError(w, http.StatusForbidden, "Yönetici oturumu sonlandırılamaz")
		return
	}
	if err := s.store.IncrementTokenVersion(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, "Oturumlar sonlandırılamadı")
		return
	}
	s.audit(r.Context(), r, actor, "revoke_sessions", "user", id, target.Username)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func normalizePermissions(p models.Permissions) models.Permissions {
	if p.CanManageDeals { p.CanViewDeals = true }
	if p.CanManageCosts { p.CanViewCosts = true }
	if p.CanManageTasks { p.CanViewTasks = true; p.CanUpdateOwnTasks = true }
	if p.CanUpdateOwnTasks { p.CanViewTasks = true }
	if p.CanCreateTables { p.CanViewTables = true; p.CanEditTables = true }
	if p.CanEditTables { p.CanViewTables = true }
	if p.CanCreateDocs { p.CanViewDocs = true; p.CanEditDocs = true }
	if p.CanEditDocs { p.CanViewDocs = true }
	if p.CanManageFiles { p.CanViewFiles = true }
	return p
}

func clampPermissions(target, ceiling models.Permissions) models.Permissions {
	return models.Permissions{
		CanManageUsers:    target.CanManageUsers && ceiling.CanManageUsers,
		CanManageGroups:   target.CanManageGroups && ceiling.CanManageGroups,
		CanViewReports:    target.CanViewReports && ceiling.CanViewReports,
		CanViewFinancials: target.CanViewFinancials && ceiling.CanViewFinancials,
		CanViewDeals:      target.CanViewDeals && ceiling.CanViewDeals,
		CanManageDeals:    target.CanManageDeals && ceiling.CanManageDeals,
		CanViewCosts:      target.CanViewCosts && ceiling.CanViewCosts,
		CanManageCosts:    target.CanManageCosts && ceiling.CanManageCosts,
		CanViewTasks:      target.CanViewTasks && ceiling.CanViewTasks,
		CanUpdateOwnTasks: target.CanUpdateOwnTasks && ceiling.CanUpdateOwnTasks,
		CanManageTasks:    target.CanManageTasks && ceiling.CanManageTasks,
		CanViewTables:     target.CanViewTables && ceiling.CanViewTables,
		CanEditTables:     target.CanEditTables && ceiling.CanEditTables,
		CanCreateTables:   target.CanCreateTables && ceiling.CanCreateTables,
		CanViewDocs:       target.CanViewDocs && ceiling.CanViewDocs,
		CanEditDocs:       target.CanEditDocs && ceiling.CanEditDocs,
		CanCreateDocs:     target.CanCreateDocs && ceiling.CanCreateDocs,
		CanViewFiles:      target.CanViewFiles && ceiling.CanViewFiles,
		CanManageFiles:    target.CanManageFiles && ceiling.CanManageFiles,
	}
}