package api

import (
	"net/http"
	"time"

	"bdy-crm/pkg/models"
	"bdy-crm/pkg/security"
	"bdy-crm/pkg/store"

	"github.com/google/uuid"
)

func tableEffectiveAccess(user *models.User, tbl models.CustomTable, partnerships []models.Partnership) string {
	rawLv := store.EvaluateAccess(user, tbl.CompanyID, tbl.CreatedBy, tbl.ACL, partnerships)
	return store.EffectiveLevel(user, rawLv, user.Permissions.CanViewTables, user.Permissions.CanEditTables, user.Permissions.CanCreateTables)
}

func (s *Server) handleListTables(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanViewTables && !user.Permissions.CanEditTables && !user.Permissions.CanCreateTables {
		writeError(w, http.StatusForbidden, "Dinamik tabloları görüntüleme yetkiniz yok")
		return
	}
	tables, err := s.store.ListCustomTables(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Tablolar alınamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	out := []models.CustomTable{}
	for _, t := range tables {
		lv := tableEffectiveAccess(user, t, partnerships)
		if store.CanView(lv) {
			t.AccessLevel = lv
			out = append(out, t)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func sanitizeColumns(cols []models.TableColumn) []models.TableColumn {
	out := make([]models.TableColumn, 0, len(cols))
	seen := map[string]bool{}
	for _, c := range cols {
		if !security.ValidColumnKey(c.Key) || seen[c.Key] {
			continue
		}
		seen[c.Key] = true
		c.Label = security.CleanText(c.Label, 80)
		if c.Label == "" {
			c.Label = c.Key
		}
		switch c.Type {
		case "text", "number", "currency", "date", "datetime", "select", "checkbox", "phone", "email":
		default:
			c.Type = "text"
		}
		out = append(out, c)
	}
	return out
}

func filterRowData(cols []models.TableColumn, raw map[string]any) map[string]any {
	clean := make(map[string]any, len(cols))
	for _, c := range cols {
		if v, ok := raw[c.Key]; ok {
			if str, isStr := v.(string); isStr {
				clean[c.Key] = security.CleanText(str, 2000)
			} else {
				clean[c.Key] = v
			}
		}
	}
	return clean
}

func (s *Server) handleCreateTable(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanCreateTables {
		writeError(w, http.StatusForbidden, "Tablo oluşturma yetkiniz yok")
		return
	}
	var body models.CustomTable
	if err := decodeJSON(w, r, 128*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz tablo tanımı")
		return
	}
	body.Name = security.CleanText(body.Name, 120)
	if body.Name == "" {
		writeError(w, http.StatusBadRequest, "Tablo adı zorunludur")
		return
	}
	cols := sanitizeColumns(body.Columns)
	if len(cols) == 0 {
		writeError(w, http.StatusBadRequest, "En az bir geçerli sütun tanımlanmalıdır")
		return
	}
	if body.Folder == "" {
		body.Folder = "Genel"
	}
	cid, cleanACL, ok := s.enforceTenantWrite(r.Context(), r, user, security.CleanText(body.CompanyID, 64), body.ACL)
	if !ok {
		writeError(w, http.StatusForbidden, "Güvenlik duvarı: başka şirketin alanına tablo oluşturulamaz")
		return
	}
	now := time.Now().UTC()
	t := &models.CustomTable{
		ID:          uuid.NewString(),
		Name:        body.Name,
		Description: security.CleanText(body.Description, 400),
		Folder:      security.CleanText(body.Folder, 80),
		CompanyID:   cid,
		Columns:     cols,
		ACL:         cleanACL,
		CreatedBy:   user.ID,
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	if err := s.store.CreateCustomTable(r.Context(), t); err != nil {
		writeError(w, http.StatusInternalServerError, "Tablo oluşturulamadı")
		return
	}
	t.AccessLevel = "manage"
	s.audit(r.Context(), r, user, "create", "custom_table", t.ID, t.Name)
	writeJSON(w, http.StatusCreated, t)
}

func (s *Server) handleUpdateTable(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	existing, _ := s.store.GetCustomTable(r.Context(), id)
	if existing == nil {
		writeError(w, http.StatusNotFound, "Tablo bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	lv := tableEffectiveAccess(user, *existing, partnerships)
	if !store.CanManage(lv) {
		writeError(w, http.StatusForbidden, "Tablo yapısını düzenleme yetkiniz yok")
		return
	}
	var body models.CustomTable
	if err := decodeJSON(w, r, 128*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz veri")
		return
	}
	cols := sanitizeColumns(body.Columns)
	if len(cols) == 0 {
		cols = existing.Columns
	}
	targetComp := security.CleanText(body.CompanyID, 64)
	if targetComp == "" { targetComp = existing.CompanyID }
	cid, cleanACL, ok := s.enforceTenantWrite(r.Context(), r, user, targetComp, body.ACL)
	if !ok {
		writeError(w, http.StatusForbidden, "Güvenlik duvarı: tablo yetkisiz şirket kapsamına taşınamaz")
		return
	}
	existing.Name = security.CleanText(body.Name, 120)
	existing.Description = security.CleanText(body.Description, 400)
	existing.Folder = security.CleanText(body.Folder, 80)
	existing.CompanyID = cid
	existing.Columns = cols
	existing.ACL = cleanACL
	existing.UpdatedAt = time.Now().UTC()
	if err := s.store.UpdateCustomTable(r.Context(), existing); err != nil {
		writeError(w, http.StatusInternalServerError, "Tablo güncellenemedi")
		return
	}
	existing.AccessLevel = lv
	s.audit(r.Context(), r, user, "update", "custom_table", id, existing.Name)
	writeJSON(w, http.StatusOK, existing)
}

func (s *Server) handleDeleteTable(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	existing, _ := s.store.GetCustomTable(r.Context(), id)
	if existing == nil {
		writeError(w, http.StatusNotFound, "Tablo bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	lv := tableEffectiveAccess(user, *existing, partnerships)
	if !store.CanManage(lv) {
		writeError(w, http.StatusForbidden, "Tablo silme yetkiniz yok")
		return
	}
	if err := s.store.DeleteCustomTable(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, "Tablo silinemedi")
		return
	}
	s.audit(r.Context(), r, user, "delete", "custom_table", id, existing.Name)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleListRows(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	tbl, _ := s.store.GetCustomTable(r.Context(), id)
	if tbl == nil {
		writeError(w, http.StatusNotFound, "Tablo bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	lv := tableEffectiveAccess(user, *tbl, partnerships)
	if !store.CanView(lv) {
		writeError(w, http.StatusForbidden, "Bu tabloyu görüntüleme yetkiniz yok")
		return
	}
	rows, err := s.store.ListCustomRows(r.Context(), id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Kayıtlar alınamadı")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"table": tbl, "accessLevel": lv, "rows": rows})
}

func (s *Server) handleCreateRow(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	tbl, _ := s.store.GetCustomTable(r.Context(), id)
	if tbl == nil {
		writeError(w, http.StatusNotFound, "Tablo bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	lv := tableEffectiveAccess(user, *tbl, partnerships)
	if !store.CanEdit(lv) {
		writeError(w, http.StatusForbidden, "Bu tabloya kayıt ekleme yetkiniz yok (yalnızca görüntüleme)")
		return
	}
	var body struct {
		Data map[string]any `json:"data"`
	}
	if err := decodeJSON(w, r, 128*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz kayıt verisi")
		return
	}
	now := time.Now().UTC()
	row := &models.CustomRow{
		ID:        uuid.NewString(),
		TableID:   id,
		Data:      filterRowData(tbl.Columns, body.Data),
		CreatedBy: user.ID,
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := s.store.CreateCustomRow(r.Context(), row); err != nil {
		writeError(w, http.StatusInternalServerError, "Kayıt eklenemedi")
		return
	}
	writeJSON(w, http.StatusCreated, row)
}

func (s *Server) handleUpdateRow(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	rowID := r.PathValue("rowId")
	tbl, _ := s.store.GetCustomTable(r.Context(), id)
	if tbl == nil {
		writeError(w, http.StatusNotFound, "Tablo bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	lv := tableEffectiveAccess(user, *tbl, partnerships)
	if !store.CanEdit(lv) {
		writeError(w, http.StatusForbidden, "Bu kaydı düzenleme yetkiniz yok")
		return
	}
	var body struct {
		Data map[string]any `json:"data"`
	}
	if err := decodeJSON(w, r, 128*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz veri")
		return
	}
	row := &models.CustomRow{
		ID:        rowID,
		TableID:   id,
		Data:      filterRowData(tbl.Columns, body.Data),
		UpdatedAt: time.Now().UTC(),
	}
	if err := s.store.UpdateCustomRow(r.Context(), row); err != nil {
		writeError(w, http.StatusInternalServerError, "Kayıt güncellenemedi")
		return
	}
	writeJSON(w, http.StatusOK, row)
}

func (s *Server) handleDeleteRow(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	rowID := r.PathValue("rowId")
	tbl, _ := s.store.GetCustomTable(r.Context(), id)
	if tbl == nil {
		writeError(w, http.StatusNotFound, "Tablo bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	lv := tableEffectiveAccess(user, *tbl, partnerships)
	if !store.CanEdit(lv) {
		writeError(w, http.StatusForbidden, "Kayıt silme yetkiniz yok")
		return
	}
	if err := s.store.DeleteCustomRow(r.Context(), id, rowID); err != nil {
		writeError(w, http.StatusInternalServerError, "Kayıt silinemedi")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}