package api

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"bdy-crm/pkg/models"
	"bdy-crm/pkg/security"
	"bdy-crm/pkg/store"

	"github.com/google/uuid"
)

// OFFICE DOCS (Excel / Word / Slides)
func docEffectiveAccess(user *models.User, d models.OfficeDoc, partnerships []models.Partnership) string {
	rawLv := store.EvaluateAccess(user, d.CompanyID, d.CreatedBy, d.ACL, partnerships)
	return store.EffectiveLevel(user, rawLv, user.Permissions.CanViewDocs, user.Permissions.CanEditDocs, user.Permissions.CanCreateDocs)
}

func (s *Server) handleListDocs(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanViewDocs && !user.Permissions.CanEditDocs && !user.Permissions.CanCreateDocs {
		writeError(w, http.StatusForbidden, "Ofis belgelerini görüntüleme yetkiniz yok")
		return
	}
	kind := r.URL.Query().Get("kind")
	docs, err := s.store.ListOfficeDocs(r.Context(), kind)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Belgeler alınamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	out := []models.OfficeDoc{}
	for _, d := range docs {
		lv := docEffectiveAccess(user, d, partnerships)
		if store.CanView(lv) {
			d.AccessLevel = lv
			out = append(out, d)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleGetDoc(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	doc, _ := s.store.GetOfficeDoc(r.Context(), id)
	if doc == nil {
		writeError(w, http.StatusNotFound, "Belge bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	lv := docEffectiveAccess(user, *doc, partnerships)
	if !store.CanView(lv) {
		writeError(w, http.StatusForbidden, "Bu belgeye erişim yetkiniz yok")
		return
	}
	doc.AccessLevel = lv
	writeJSON(w, http.StatusOK, doc)
}

func (s *Server) handleCreateDoc(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanCreateDocs {
		writeError(w, http.StatusForbidden, "Yeni ofis belgesi oluşturma yetkiniz yok (yalnızca yetkili roller)")
		return
	}
	var body models.OfficeDoc
	if err := decodeJSON(w, r, 2*1024*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz belge verisi")
		return
	}
	switch body.Kind {
	case "excel", "word", "slides":
	default:
		writeError(w, http.StatusBadRequest, "Belge türü excel, word veya slides olmalıdır")
		return
	}
	body.Title = security.CleanText(body.Title, 160)
	if body.Title == "" {
		body.Title = "Yeni Belge"
	}
	if body.Folder == "" {
		body.Folder = "Genel"
	}
	cid, cleanACL, ok := s.enforceTenantWrite(r.Context(), r, user, security.CleanText(body.CompanyID, 64), body.ACL)
	if !ok {
		writeError(w, http.StatusForbidden, "Güvenlik duvarı: başka şirketin alanına belge oluşturulamaz")
		return
	}
	if len(body.Content) == 0 {
		body.Content = json.RawMessage(`{}`)
	}
	now := time.Now().UTC()
	d := &models.OfficeDoc{
		ID:        uuid.NewString(),
		Kind:      body.Kind,
		Title:     body.Title,
		Folder:    security.CleanText(body.Folder, 80),
		CompanyID: cid,
		Content:   body.Content,
		ACL:       cleanACL,
		CreatedBy: user.ID,
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := s.store.CreateOfficeDoc(r.Context(), d); err != nil {
		writeError(w, http.StatusInternalServerError, "Belge oluşturulamadı")
		return
	}
	d.AccessLevel = "manage"
	s.audit(r.Context(), r, user, "create", "office_"+d.Kind, d.ID, d.Title)
	writeJSON(w, http.StatusCreated, d)
}

func (s *Server) handleUpdateDoc(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	existing, _ := s.store.GetOfficeDoc(r.Context(), id)
	if existing == nil {
		writeError(w, http.StatusNotFound, "Belge bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	lv := docEffectiveAccess(user, *existing, partnerships)
	if !store.CanEdit(lv) {
		writeError(w, http.StatusForbidden, "Bu belgeyi düzenleme yetkiniz yok")
		return
	}
	var body models.OfficeDoc
	if err := decodeJSON(w, r, 3*1024*1024, &body); err != nil {
		writeError(w, http.StatusBadRequest, "Geçersiz belge verisi")
		return
	}
	if body.Title != "" {
		existing.Title = security.CleanText(body.Title, 160)
	}
	if body.Folder != "" {
		existing.Folder = security.CleanText(body.Folder, 80)
	}
	if len(body.Content) > 0 {
		existing.Content = body.Content
	}
	if store.CanManage(lv) {
		nextComp := security.CleanText(body.CompanyID, 64)
		if nextComp == "" { nextComp = existing.CompanyID }
		nextACL := existing.ACL
		if body.ACL.Scope != "" { nextACL = body.ACL }
		cid, cleanACL, ok := s.enforceTenantWrite(r.Context(), r, user, nextComp, nextACL)
		if !ok {
			writeError(w, http.StatusForbidden, "Güvenlik duvarı: belge yetkisiz şirket kapsamına taşınamaz")
			return
		}
		existing.CompanyID = cid
		existing.ACL = cleanACL
	}
	existing.UpdatedAt = time.Now().UTC()
	if err := s.store.UpdateOfficeDoc(r.Context(), existing); err != nil {
		writeError(w, http.StatusInternalServerError, "Belge kaydedilemedi")
		return
	}
	existing.AccessLevel = lv
	writeJSON(w, http.StatusOK, existing)
}

func (s *Server) handleDeleteDoc(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	existing, _ := s.store.GetOfficeDoc(r.Context(), id)
	if existing == nil {
		writeError(w, http.StatusNotFound, "Belge bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	lv := docEffectiveAccess(user, *existing, partnerships)
	if !store.CanManage(lv) {
		writeError(w, http.StatusForbidden, "Silme yetkiniz yok")
		return
	}
	if err := s.store.DeleteOfficeDoc(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, "Belge silinemedi")
		return
	}
	s.audit(r.Context(), r, user, "delete", "office_"+existing.Kind, id, existing.Title)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// PORTAL COMPRESSION WALL
func portalEffectiveAccess(user *models.User, f models.PortalFile, partnerships []models.Partnership) string {
	rawLv := store.EvaluateAccess(user, f.CompanyID, f.UploadedBy, f.ACL, partnerships)
	return store.EffectiveLevel(user, rawLv, user.Permissions.CanViewFiles, user.Permissions.CanManageFiles, user.Permissions.CanManageFiles)
}

func (s *Server) handleListPortalFiles(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin && !user.Permissions.CanViewFiles && !user.Permissions.CanManageFiles {
		writeError(w, http.StatusForbidden, "Dosya portalını görüntüleme yetkiniz yok")
		return
	}
	files, err := s.store.ListPortalFiles(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Portal dosyaları alınamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	out := []models.PortalFile{}
	for _, f := range files {
		lv := portalEffectiveAccess(user, f, partnerships)
		if store.CanView(lv) {
			f.AccessLevel = lv
			out = append(out, f)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func isAllowedContractMIME(mime string) bool {
	m := strings.ToLower(strings.TrimSpace(strings.Split(mime, ";")[0]))
	switch m {
	case "application/pdf", "image/jpeg", "image/jpg", "image/png", "image/webp":
		return true
	default:
		return false
	}
}

func (s *Server) handlePortalUpload(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	purpose := strings.TrimSpace(strings.ToLower(r.FormValue("purpose")))
	isContractUpload := purpose == "contract"
	canContractSubmit := isContractUpload && (user.Permissions.CanSubmitDeals || user.Permissions.CanManageDeals)
	if user.Role != models.RoleAdmin && !user.Permissions.CanManageFiles && !canContractSubmit {
		writeError(w, http.StatusForbidden, "Dosya yükleme yetkiniz yok")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, s.cfg.PortalMaxUploadBytes+512*1024)
	if err := r.ParseMultipartForm(s.cfg.PortalMaxUploadBytes); err != nil {
		writeError(w, http.StatusRequestEntityTooLarge, "Sıkıştırılmış dosya boyutu yükleme sınırını aşıyor")
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "Dosya bulunamadı")
		return
	}
	defer file.Close()

	origName := security.SanitizeFilename(r.FormValue("originalName"))
	if origName == "dosya" && header != nil {
		origName = security.SanitizeFilename(header.Filename)
	}
	mimeType := security.CleanText(r.FormValue("mimeType"), 120)
	if !security.AllowedPortalMIME(mimeType) {
		writeError(w, http.StatusBadRequest, "Güvenlik duvarı: bu dosya türüne izin verilmiyor")
		return
	}
	if isContractUpload && !isAllowedContractMIME(mimeType) {
		writeError(w, http.StatusBadRequest, "Sözleşme dosyası yalnızca PDF veya fotoğraf (JPG/PNG/WebP) olmalıdır")
		return
	}
	alreadyZipped := r.FormValue("compressed") == "true"

	raw, err := io.ReadAll(io.LimitReader(file, s.cfg.PortalMaxUploadBytes+1))
	if err != nil {
		writeError(w, http.StatusBadRequest, "Dosya okunamadı")
		return
	}

	res, err := s.portal.PrepareCompressed(raw, origName, alreadyZipped)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	var acl models.AccessRule
	if aclStr := r.FormValue("acl"); aclStr != "" {
		_ = json.Unmarshal([]byte(aclStr), &acl)
	}
	if isContractUpload {
		ownerID := strings.TrimSpace(r.FormValue("salespersonId"))
		if ownerID == "" || user.Role == models.RoleEmployee {
			ownerID = user.ID
		}
		ua := map[string]string{user.ID: "view"}
		if ownerID != "" {
			ua[ownerID] = "view"
		}
		acl = models.AccessRule{
			Scope:      "restricted",
			UserAccess: ua,
			RoleAccess: map[string]string{
				string(models.RoleManager):          "manage",
				string(models.RoleAssistantManager): "view",
				string(models.RoleAccountant):       "view",
			},
		}
	}
	cid, cleanACL, ok := s.enforceTenantWrite(r.Context(), r, user, security.CleanText(r.FormValue("companyId"), 64), acl)
	if !ok {
		writeError(w, http.StatusForbidden, "Güvenlik duvarı: başka şirketin portal alanına dosya yüklenemez")
		return
	}
	if isContractUpload && cid != "" && len(cleanACL.CompanyIDs) == 0 {
		cleanACL.CompanyIDs = []string{cid}
	}

	folder := security.CleanText(r.FormValue("folder"), 80)
	if folder == "" {
		folder = "Genel"
	}

	meta := &models.PortalFile{
		ID:               uuid.NewString(),
		OriginalName:     origName,
		MimeType:         mimeType,
		OriginalSize:     res.OriginalSize,
		CompressedSize:   res.CompressedSize,
		CompressionRatio: res.CompressionRatio,
		SHA256:           res.SHA256,
		CompanyID:        cid,
		DealID:           security.CleanText(r.FormValue("dealId"), 64),
		Folder:           folder,
		ACL:              cleanACL,
		UploadedBy:       user.ID,
		CreatedAt:        time.Now().UTC(),
	}

	if err := s.portal.Persist(r.Context(), meta, res.ZipBytes); err != nil {
		writeError(w, http.StatusInternalServerError, "Portal depolama hatası: "+err.Error())
		return
	}
	meta.AccessLevel = "manage"
	s.audit(r.Context(), r, user, "portal_upload", "portal_file", meta.ID, meta.OriginalName)
	writeJSON(w, http.StatusCreated, meta)
}

func (s *Server) handlePortalStream(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	meta, _ := s.store.GetPortalFile(r.Context(), id)
	if meta == nil {
		writeError(w, http.StatusNotFound, "Dosya bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	rawLv := store.EvaluateAccess(user, meta.CompanyID, meta.UploadedBy, meta.ACL, partnerships)
	canReadFile := user.Permissions.CanViewFiles || user.Permissions.CanManageFiles ||
		meta.UploadedBy == user.ID ||
		(meta.ACL.UserAccess != nil && meta.ACL.UserAccess[user.ID] != "") ||
		(meta.Folder == "Sözleşmeler" && (user.Permissions.CanViewDeals || user.Permissions.CanManageDeals || user.Permissions.CanViewCommissions))
	lv := store.EffectiveLevel(user, rawLv, canReadFile, user.Permissions.CanManageFiles, user.Permissions.CanManageFiles)
	if !store.CanView(lv) {
		writeError(w, http.StatusForbidden, "Bu dosyaya erişim yetkiniz yok")
		return
	}
	download := r.URL.Query().Get("download") == "1"
	if err := s.portal.StreamDecompressed(r.Context(), w, r, meta, download); err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
	}
}

func (s *Server) handleDeletePortalFile(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	id := r.PathValue("id")
	meta, _ := s.store.GetPortalFile(r.Context(), id)
	if meta == nil {
		writeError(w, http.StatusNotFound, "Dosya bulunamadı")
		return
	}
	partnerships, _ := s.store.ListPartnerships(r.Context())
	lv := portalEffectiveAccess(user, *meta, partnerships)
	if !store.CanManage(lv) {
		writeError(w, http.StatusForbidden, "Silme yetkiniz yok")
		return
	}
	s.portal.DeleteExternal(r.Context(), meta)
	if err := s.store.DeletePortalFile(r.Context(), id); err != nil {
		writeError(w, http.StatusInternalServerError, "Dosya silinemedi")
		return
	}
	s.audit(r.Context(), r, user, "delete", "portal_file", id, meta.OriginalName)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// AUDIT LOG (Admin only)
func (s *Server) handleListAudit(w http.ResponseWriter, r *http.Request) {
	user := security.UserFromContext(r.Context())
	if user.Role != models.RoleAdmin {
		writeError(w, http.StatusForbidden, "Güvenlik denetim kayıtları yalnızca yöneticiye açıktır")
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	logs, err := s.store.ListAuditLogs(r.Context(), limit)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Denetim kayıtları alınamadı")
		return
	}
	writeJSON(w, http.StatusOK, logs)
}