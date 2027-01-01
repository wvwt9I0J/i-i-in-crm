package api_test

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"bdy-crm/pkg/api"
	"bdy-crm/pkg/config"
	"bdy-crm/pkg/models"
	"bdy-crm/pkg/store"
)

func setupTestServer(t *testing.T) *api.Server {
	t.Helper()
	cfg := &config.Config{
		AppEnv:               "development",
		JWTSecret:            []byte("test-secret-key-32-bytes-minimum-ok"),
		AdminUsername:        "ALLAH48",
		AdminPassword:        "Aynenkanka1881?/",
		AdminDisplayName:     "Admin",
		PortalMaxUploadBytes: 4 * 1024 * 1024,
		PortalMaxDecompBytes: 20 * 1024 * 1024,
		LocalDataDir:         t.TempDir(),
	}
	st, err := store.New(context.Background(), cfg)
	if err != nil {
		t.Fatalf("store init: %v", err)
	}
	t.Cleanup(st.Close)
	return api.NewServer(cfg, st)
}

func doReq(srv http.Handler, method, path string, body any, cookies []*http.Cookie) *httptest.ResponseRecorder {
	var r io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		r = bytes.NewReader(b)
	}
	req := httptest.NewRequest(method, path, r)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Requested-With", "BDY-CRM")
	for _, c := range cookies {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, req)
	return rec
}

func TestFullCRMWorkflowAndSecurity(t *testing.T) {
	srv := setupTestServer(t)

	// 1. SQLi attempt on login fails cleanly
	rec := doReq(srv, "POST", "/api/auth/login", map[string]string{
		"username": "' OR '1'='1",
		"password": "' OR '1'='1",
	}, nil)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on SQLi login, got %d", rec.Code)
	}

	// 2. CSRF cross-origin POST blocked
	csrfReq := httptest.NewRequest("POST", "/api/auth/login", strings.NewReader(`{"username":"ALLAH48","password":"x"}`))
	csrfReq.Header.Set("Origin", "https://evil.example")
	csrfReq.Header.Set("Content-Type", "application/json")
	csrfRec := httptest.NewRecorder()
	srv.ServeHTTP(csrfRec, csrfReq)
	if csrfRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 on cross-origin CSRF, got %d", csrfRec.Code)
	}

	// 3. Valid Admin Login -> HttpOnly cookie
	rec = doReq(srv, "POST", "/api/auth/login", map[string]string{
		"username": "ALLAH48",
		"password": "Aynenkanka1881?/",
	}, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("admin login failed: %d %s", rec.Code, rec.Body.String())
	}
	adminCookies := rec.Result().Cookies()
	if len(adminCookies) == 0 || !adminCookies[0].HttpOnly {
		t.Fatalf("expected HttpOnly session cookie")
	}

	// 4. Create 2 Companies + Partnership + Klasman (Satış Grubu) + Employee
	c1Rec := doReq(srv, "POST", "/api/companies", map[string]any{"name": "İşletme Alfa", "code": "ALFA"}, adminCookies)
	c2Rec := doReq(srv, "POST", "/api/companies", map[string]any{"name": "İşletme Beta", "code": "BETA"}, adminCookies)
	var c1, c2 models.Company
	_ = json.Unmarshal(c1Rec.Body.Bytes(), &c1)
	_ = json.Unmarshal(c2Rec.Body.Bytes(), &c2)

	pRec := doReq(srv, "POST", "/api/partnerships", map[string]any{
		"name": "Alfa-Beta Ortaklığı", "companyIds": []string{c1.ID, c2.ID},
	}, adminCookies)
	if pRec.Code != http.StatusCreated {
		t.Fatalf("partnership create failed: %d", pRec.Code)
	}

	gRec := doReq(srv, "POST", "/api/groups", map[string]any{
		"name": "Satış Grubu", "companyId": c1.ID,
	}, adminCookies)
	var grp models.Group
	_ = json.Unmarshal(gRec.Body.Bytes(), &grp)

	uRec := doReq(srv, "POST", "/api/users", map[string]any{
		"username": "satis_ali", "password": "Password123!", "displayName": "Ali Satış",
		"role": "employee", "employmentType": "company",
		"companyIds": []string{c1.ID}, "groupIds": []string{grp.ID},
	}, adminCookies)
	if uRec.Code != http.StatusCreated {
		t.Fatalf("user create failed: %d %s", uRec.Code, uRec.Body.String())
	}

	// 5. Create restricted custom table: Satış Grubu has VIEW ONLY
	tRec := doReq(srv, "POST", "/api/tables", map[string]any{
		"name": "Gizli Fiyat Listesi", "companyId": c1.ID,
		"columns": []map[string]any{{"key": "urun", "label": "Ürün", "type": "text"}},
		"acl": map[string]any{
			"scope":       "restricted",
			"groupAccess": map[string]string{grp.ID: "view"},
		},
	}, adminCookies)
	var tbl models.CustomTable
	_ = json.Unmarshal(tRec.Body.Bytes(), &tbl)

	// Login as employee satis_ali -> can VIEW table, BLOCKED from inserting row
	empLogin := doReq(srv, "POST", "/api/auth/login", map[string]string{"username": "satis_ali", "password": "Password123!"}, nil)
	empCookies := empLogin.Result().Cookies()

	readRec := doReq(srv, "GET", "/api/tables/"+tbl.ID+"/rows", nil, empCookies)
	if readRec.Code != http.StatusOK {
		t.Fatalf("employee view expected 200, got %d", readRec.Code)
	}
	writeRec := doReq(srv, "POST", "/api/tables/"+tbl.ID+"/rows", map[string]any{"data": map[string]any{"urun": "Test"}}, empCookies)
	if writeRec.Code != http.StatusForbidden {
		t.Fatalf("employee write on view-only table expected 403, got %d", writeRec.Code)
	}

	// 6. Deal countdown computation
	now := time.Now().UTC()
	dRec := doReq(srv, "POST", "/api/deals", map[string]any{
		"businessName": "Merkez Kafe", "companyId": c1.ID, "folder": "2027",
		"durationMonths": 3, "startAt": now, "endAt": now.Add(90 * 24 * time.Hour), "contractValue": 120000,
	}, adminCookies)
	var deal models.Deal
	_ = json.Unmarshal(dRec.Body.Bytes(), &deal)
	if deal.RemainingDays < 88 || deal.ComputedStatus != "active" {
		t.Fatalf("unexpected deal countdown: days=%d status=%s", deal.RemainingDays, deal.ComputedStatus)
	}

	// 7. Portal ZIP upload & high-speed streaming inflate
	originalPayload := bytes.Repeat([]byte("BDY-PORTAL-HIGH-SPEED-INFLATE-DATA-"), 2000)
	var zipBuf bytes.Buffer
	zw := zip.NewWriter(&zipBuf)
	fw, _ := zw.Create("rapor.txt")
	_, _ = fw.Write(originalPayload)
	_ = zw.Close()

	var mp bytes.Buffer
	mw := multipart.NewWriter(&mp)
	part, _ := mw.CreateFormFile("file", "rapor.txt.zip")
	_, _ = part.Write(zipBuf.Bytes())
	_ = mw.WriteField("originalName", "rapor.txt")
	_ = mw.WriteField("mimeType", "text/plain")
	_ = mw.WriteField("compressed", "true")
	_ = mw.WriteField("companyId", c1.ID)
	_ = mw.Close()

	upReq := httptest.NewRequest("POST", "/api/portal/upload", &mp)
	upReq.Header.Set("Content-Type", mw.FormDataContentType())
	upReq.Header.Set("X-Requested-With", "BDY-CRM")
	for _, c := range adminCookies {
		upReq.AddCookie(c)
	}
	upRec := httptest.NewRecorder()
	srv.ServeHTTP(upRec, upReq)
	if upRec.Code != http.StatusCreated {
		t.Fatalf("portal upload failed: %d %s", upRec.Code, upRec.Body.String())
	}
	var pf models.PortalFile
	_ = json.Unmarshal(upRec.Body.Bytes(), &pf)
	if pf.CompressionRatio < 90 {
		t.Fatalf("expected high ZIP savings ratio, got %.1f%%", pf.CompressionRatio)
	}

	// Stream back through Portal -> must match original byte-for-byte
	streamRec := doReq(srv, "GET", "/api/portal/stream/"+pf.ID, nil, adminCookies)
	if streamRec.Code != http.StatusOK {
		t.Fatalf("portal stream failed: %d", streamRec.Code)
	}
	if !bytes.Equal(streamRec.Body.Bytes(), originalPayload) {
		t.Fatalf("portal decompressed bytes mismatch: got %d want %d", streamRec.Body.Len(), len(originalPayload))
	}
}

func TestHardenedAuthLockoutAndRevocation(t *testing.T) {
	srv := setupTestServer(t)

	// Login as admin and create a test user
	adminRec := doReq(srv, "POST", "/api/auth/login", map[string]string{
		"username": "ALLAH48", "password": "Aynenkanka1881?/",
	}, nil)
	adminCookies := adminRec.Result().Cookies()

	uRec := doReq(srv, "POST", "/api/users", map[string]any{
		"username": "lock_test", "password": "StrongPass99!", "displayName": "Lock Test",
		"role": "employee", "employmentType": "company",
	}, adminCookies)
	if uRec.Code != http.StatusCreated {
		t.Fatalf("create user failed: %d", uRec.Code)
	}
	var usr models.User
	_ = json.Unmarshal(uRec.Body.Bytes(), &usr)

	// 5 wrong passwords -> 5th locks account with 423 Locked
	for i := 1; i <= 5; i++ {
		rec := doReq(srv, "POST", "/api/auth/login", map[string]string{
			"username": "lock_test", "password": "WrongPassword!",
		}, nil)
		if i < 5 && rec.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d expected 401, got %d", i, rec.Code)
		}
		if i == 5 && rec.Code != http.StatusLocked {
			t.Fatalf("attempt 5 expected 423 Locked, got %d", rec.Code)
		}
	}

	// Even with correct password while locked -> still 423
	lockedRec := doReq(srv, "POST", "/api/auth/login", map[string]string{
		"username": "lock_test", "password": "StrongPass99!",
	}, nil)
	if lockedRec.Code != http.StatusLocked {
		t.Fatalf("expected 423 while locked, got %d", lockedRec.Code)
	}

	// Admin unlocks account -> login succeeds
	unRec := doReq(srv, "POST", "/api/users/"+usr.ID+"/unlock", nil, adminCookies)
	if unRec.Code != http.StatusOK {
		t.Fatalf("unlock failed: %d", unRec.Code)
	}
	okRec := doReq(srv, "POST", "/api/auth/login", map[string]string{
		"username": "lock_test", "password": "StrongPass99!",
	}, nil)
	if okRec.Code != http.StatusOK {
		t.Fatalf("expected 200 after unlock, got %d", okRec.Code)
	}
	userCookies := okRec.Result().Cookies()

	// Session works before revoke
	me1 := doReq(srv, "GET", "/api/auth/me", nil, userCookies)
	if me1.Code != http.StatusOK {
		t.Fatalf("expected 200 before revoke, got %d", me1.Code)
	}

	// Admin revokes sessions -> old cookie immediately rejected with 401
	revRec := doReq(srv, "POST", "/api/users/"+usr.ID+"/revoke-sessions", nil, adminCookies)
	if revRec.Code != http.StatusOK {
		t.Fatalf("revoke failed: %d", revRec.Code)
	}
	me2 := doReq(srv, "GET", "/api/auth/me", nil, userCookies)
	if me2.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 after session revoke, got %d", me2.Code)
	}
}

func TestTurkishPasswordAndUpdatePreservation(t *testing.T) {
	srv := setupTestServer(t)
	adminRec := doReq(srv, "POST", "/api/auth/login", map[string]string{
		"username": "ALLAH48", "password": "Aynenkanka1881?/",
	}, nil)
	adminCookies := adminRec.Result().Cookies()

	trPass := "ŞifreĞüçİıÖ1881?/"
	uRec := doReq(srv, "POST", "/api/users", map[string]any{
		"username": "turkce_mudur", "password": trPass, "displayName": "Müdür Test",
		"role": "manager", "employmentType": "shared",
	}, adminCookies)
	if uRec.Code != http.StatusCreated {
		t.Fatalf("create turkish user failed: %d %s", uRec.Code, uRec.Body.String())
	}
	var u models.User
	_ = json.Unmarshal(uRec.Body.Bytes(), &u)

	// Login with Turkish UTF-8 + symbol password
	l1 := doReq(srv, "POST", "/api/auth/login", map[string]string{
		"username": "turkce_mudur", "password": trPass,
	}, nil)
	if l1.Code != http.StatusOK {
		t.Fatalf("turkish password login failed: %d %s", l1.Code, l1.Body.String())
	}

	// Update user WITHOUT newPassword -> password must stay unchanged
	upd1 := doReq(srv, "PUT", "/api/users/"+u.ID, map[string]any{
		"displayName": "Müdür Güncel", "title": "CEO", "role": "manager", "employmentType": "shared",
	}, adminCookies)
	if upd1.Code != http.StatusOK {
		t.Fatalf("update without password failed: %d", upd1.Code)
	}
	l2 := doReq(srv, "POST", "/api/auth/login", map[string]string{
		"username": "turkce_mudur", "password": trPass,
	}, nil)
	if l2.Code != http.StatusOK {
		t.Fatalf("login after non-password update failed: %d", l2.Code)
	}

	// Fail 3 times, then Admin resets password -> failedAttempts resets to 0 and new password works
	for i := 0; i < 3; i++ {
		doReq(srv, "POST", "/api/auth/login", map[string]string{"username": "turkce_mudur", "password": "wrong"}, nil)
	}
	newPass := "YeniÇğİı2027!?"
	upd2 := doReq(srv, "PUT", "/api/users/"+u.ID, map[string]any{
		"displayName": "Müdür Güncel", "role": "manager", "employmentType": "shared", "newPassword": newPass,
	}, adminCookies)
	if upd2.Code != http.StatusOK {
		t.Fatalf("password reset failed: %d %s", upd2.Code, upd2.Body.String())
	}
	var updated models.User
	_ = json.Unmarshal(upd2.Body.Bytes(), &updated)
	if updated.FailedAttempts != 0 {
		t.Fatalf("expected failedAttempts reset to 0 after password update, got %d", updated.FailedAttempts)
	}
	oldL := doReq(srv, "POST", "/api/auth/login", map[string]string{"username": "turkce_mudur", "password": trPass}, nil)
	if oldL.Code != http.StatusUnauthorized {
		t.Fatalf("old password should fail with 401, got %d", oldL.Code)
	}
	newL := doReq(srv, "POST", "/api/auth/login", map[string]string{"username": "turkce_mudur", "password": newPass}, nil)
	if newL.Code != http.StatusOK {
		t.Fatalf("new password login failed: %d", newL.Code)
	}
}

func TestStrictRoleRBACEnforcement(t *testing.T) {
	srv := setupTestServer(t)
	adminCookies := doReq(srv, "POST", "/api/auth/login", map[string]string{
		"username": "ALLAH48", "password": "Aynenkanka1881?/",
	}, nil).Result().Cookies()

	// Create company + sales klasman
	cRec := doReq(srv, "POST", "/api/companies", map[string]any{"name": "BDY Test"}, adminCookies)
	var comp models.Company
	_ = json.Unmarshal(cRec.Body.Bytes(), &comp)

	gRec := doReq(srv, "POST", "/api/groups", map[string]any{"name": "Satış Grubu", "companyId": comp.ID}, adminCookies)
	var salesGrp models.Group
	_ = json.Unmarshal(gRec.Body.Bytes(), &salesGrp)

	// 1) Default Employee (least-privilege): cannot create tables, tasks, docs, or view costs/deals/reports
	eRec := doReq(srv, "POST", "/api/users", map[string]any{
		"username": "eleman_temel", "password": "Password123!", "displayName": "Temel Eleman",
		"role": "employee", "companyIds": []string{comp.ID}, "groupIds": []string{salesGrp.ID},
	}, adminCookies)
	var emp models.User
	_ = json.Unmarshal(eRec.Body.Bytes(), &emp)
	empCookies := doReq(srv, "POST", "/api/auth/login", map[string]string{"username": "eleman_temel", "password": "Password123!"}, nil).Result().Cookies()

	if r := doReq(srv, "POST", "/api/tables", map[string]any{"name": "Hack", "columns": []map[string]any{{"key": "a", "label": "A", "type": "text"}}}, empCookies); r.Code != http.StatusForbidden {
		t.Fatalf("employee create table expected 403, got %d", r.Code)
	}
	if r := doReq(srv, "POST", "/api/tasks", map[string]any{"title": "Kendi Gorevim"}, empCookies); r.Code != http.StatusForbidden {
		t.Fatalf("employee create task expected 403, got %d", r.Code)
	}
	if r := doReq(srv, "GET", "/api/costs", nil, empCookies); r.Code != http.StatusForbidden {
		t.Fatalf("employee view costs expected 403, got %d", r.Code)
	}
	if r := doReq(srv, "GET", "/api/deals", nil, empCookies); r.Code != http.StatusForbidden {
		t.Fatalf("employee view deals expected 403, got %d", r.Code)
	}
	if r := doReq(srv, "POST", "/api/docs", map[string]any{"kind": "excel", "title": "Hack"}, empCookies); r.Code != http.StatusForbidden {
		t.Fatalf("employee create doc expected 403, got %d", r.Code)
	}
	if r := doReq(srv, "GET", "/api/analytics", nil, empCookies); r.Code != http.StatusForbidden {
		t.Fatalf("employee view analytics expected 403, got %d", r.Code)
	}

	// Admin assigns 1 task to emp and 1 task to nobody -> emp only sees assigned task and can only change status
	t1Rec := doReq(srv, "POST", "/api/tasks", map[string]any{"title": "Musteri Ara", "companyId": comp.ID, "assignedUserId": emp.ID}, adminCookies)
	var t1 models.TaskItem
	_ = json.Unmarshal(t1Rec.Body.Bytes(), &t1)
	doReq(srv, "POST", "/api/tasks", map[string]any{"title": "Gizli Yonetici Gorevi", "companyId": comp.ID}, adminCookies)

	listTasks := doReq(srv, "GET", "/api/tasks", nil, empCookies)
	var visTasks []models.TaskItem
	_ = json.Unmarshal(listTasks.Body.Bytes(), &visTasks)
	if len(visTasks) != 1 || visTasks[0].ID != t1.ID {
		t.Fatalf("expected employee to see only 1 assigned task, got %d", len(visTasks))
	}
	// Try changing both title and status -> status updates, title remains unchanged
	updTask := doReq(srv, "PUT", "/api/tasks/"+t1.ID, map[string]any{"title": "DEGISMIS", "status": "done"}, empCookies)
	if updTask.Code != http.StatusOK {
		t.Fatalf("employee status update failed: %d", updTask.Code)
	}
	var afterT models.TaskItem
	_ = json.Unmarshal(updTask.Body.Bytes(), &afterT)
	if afterT.Status != "done" || afterT.Title != "Musteri Ara" {
		t.Fatalf("expected status=done and unchanged title, got status=%s title=%s", afterT.Status, afterT.Title)
	}

	// 2) Sales employee with canEditTables=true can edit rows in sales table, still cannot create/delete table
	sPerms := models.DefaultPermissions(models.RoleEmployee)
	sPerms.CanEditTables = true
	doReq(srv, "POST", "/api/users", map[string]any{
		"username": "satis_eleman", "password": "Password123!", "displayName": "Satış Elemanı",
		"role": "employee", "companyIds": []string{comp.ID}, "groupIds": []string{salesGrp.ID}, "permissions": sPerms,
	}, adminCookies)
	salesCookies := doReq(srv, "POST", "/api/auth/login", map[string]string{"username": "satis_eleman", "password": "Password123!"}, nil).Result().Cookies()

	tblRec := doReq(srv, "POST", "/api/tables", map[string]any{
		"name": "Satış Takip", "companyId": comp.ID,
		"columns": []map[string]any{{"key": "musteri", "label": "Müşteri", "type": "text"}},
		"acl": map[string]any{"scope": "restricted", "groupAccess": map[string]string{salesGrp.ID: "edit"}},
	}, adminCookies)
	var tbl models.CustomTable
	_ = json.Unmarshal(tblRec.Body.Bytes(), &tbl)

	if r := doReq(srv, "POST", "/api/tables/"+tbl.ID+"/rows", map[string]any{"data": map[string]any{"musteri": "ABC"}}, salesCookies); r.Code != http.StatusCreated {
		t.Fatalf("sales employee row add expected 201, got %d %s", r.Code, r.Body.String())
	}
	if r := doReq(srv, "DELETE", "/api/tables/"+tbl.ID, nil, salesCookies); r.Code != http.StatusForbidden {
		t.Fatalf("sales employee table delete expected 403, got %d", r.Code)
	}

	// 3) Accountant role: manages costs + creates Excel docs + creates tables, blocked from creating users/deals/tasks
	doReq(srv, "POST", "/api/users", map[string]any{
		"username": "muhasebe_1", "password": "Password123!", "displayName": "Muhasebeci",
		"role": "accountant", "companyIds": []string{comp.ID},
	}, adminCookies)
	accCookies := doReq(srv, "POST", "/api/auth/login", map[string]string{"username": "muhasebe_1", "password": "Password123!"}, nil).Result().Cookies()

	if r := doReq(srv, "POST", "/api/costs", map[string]any{"title": "Kira", "companyId": comp.ID, "unitCost": 10000, "quantity": 1}, accCookies); r.Code != http.StatusCreated {
		t.Fatalf("accountant create cost expected 201, got %d", r.Code)
	}
	if r := doReq(srv, "POST", "/api/docs", map[string]any{"kind": "excel", "title": "Bütçe", "companyId": comp.ID}, accCookies); r.Code != http.StatusCreated {
		t.Fatalf("accountant create excel expected 201, got %d", r.Code)
	}
	if r := doReq(srv, "POST", "/api/users", map[string]any{"username": "x123", "password": "Password123!"}, accCookies); r.Code != http.StatusForbidden {
		t.Fatalf("accountant create user expected 403, got %d", r.Code)
	}
	if r := doReq(srv, "POST", "/api/tasks", map[string]any{"title": "No"}, accCookies); r.Code != http.StatusForbidden {
		t.Fatalf("accountant create task expected 403, got %d", r.Code)
	}
}

func TestFLSFinancialMaskingCompanyIsolationAndPreview(t *testing.T) {
	srv := setupTestServer(t)
	adminCookies := doReq(srv, "POST", "/api/auth/login", map[string]string{
		"username": "ALLAH48", "password": "Aynenkanka1881?/",
	}, nil).Result().Cookies()

	// Create 2 companies + partnership
	var c1, c2 models.Company
	_ = json.Unmarshal(doReq(srv, "POST", "/api/companies", map[string]any{"name": "03 Ajans"}, adminCookies).Body.Bytes(), &c1)
	_ = json.Unmarshal(doReq(srv, "POST", "/api/companies", map[string]any{"name": "BDY Company"}, adminCookies).Body.Bytes(), &c2)
	doReq(srv, "POST", "/api/partnerships", map[string]any{"name": "03+BDY", "companyIds": []string{c1.ID, c2.ID}}, adminCookies)

	// Try creating employee with illegal escalated flags -> EnforceRoleCeiling MUST strip them
	eRec := doReq(srv, "POST", "/api/users", map[string]any{
		"username": "izole_elaman", "password": "Password123!", "displayName": "İzole Eleman",
		"role": "employee", "employmentType": "company", "companyIds": []string{c1.ID},
		"permissions": map[string]bool{
			"canViewDeals": true, "canViewFinancials": true, "canViewReports": true,
			"canCreateTables": true, "canManageTasks": true, "canViewCosts": true,
		},
	}, adminCookies)
	var emp models.User
	_ = json.Unmarshal(eRec.Body.Bytes(), &emp)
	if emp.Permissions.CanCreateTables || emp.Permissions.CanViewFinancials || emp.Permissions.CanViewReports || emp.Permissions.CanManageTasks || emp.Permissions.CanViewCosts {
		t.Fatalf("role ceiling failed to strip forbidden employee perms: %+v", emp.Permissions)
	}

	// Create a high-value deal in c1 and another in c2
	now := time.Now().UTC()
	doReq(srv, "POST", "/api/deals", map[string]any{
		"businessName": "03 Musterisi", "companyId": c1.ID, "startAt": now, "endAt": now.Add(30 * 24 * time.Hour),
		"contractValue": 500000, "estimatedCost": 120000,
	}, adminCookies)
	doReq(srv, "POST", "/api/deals", map[string]any{
		"businessName": "BDY Gizli Musteri", "companyId": c2.ID, "startAt": now, "endAt": now.Add(30 * 24 * time.Hour),
		"contractValue": 900000, "estimatedCost": 200000,
	}, adminCookies)

	empCookies := doReq(srv, "POST", "/api/auth/login", map[string]string{"username": "izole_elaman", "password": "Password123!"}, nil).Result().Cookies()

	// Single-company employee sees ONLY c1 in workspace, NOT c2
	wsRec := doReq(srv, "GET", "/api/workspace", nil, empCookies)
	var ws struct {
		Companies []models.Company `json:"companies"`
	}
	_ = json.Unmarshal(wsRec.Body.Bytes(), &ws)
	if len(ws.Companies) != 1 || ws.Companies[0].ID != c1.ID {
		t.Fatalf("single-company employee company leak: got %d companies", len(ws.Companies))
	}

	// Deals FLS: sees only c1 deal AND contractValue/estimatedCost MUST be 0!
	dRec := doReq(srv, "GET", "/api/deals", nil, empCookies)
	var deals []models.Deal
	_ = json.Unmarshal(dRec.Body.Bytes(), &deals)
	if len(deals) != 1 || deals[0].BusinessName != "03 Musterisi" {
		t.Fatalf("expected only c1 deal, got %+v", deals)
	}
	if deals[0].ContractValue != 0 || deals[0].EstimatedCost != 0 {
		t.Fatalf("FLS financial leak! expected 0/0, got %.2f/%.2f", deals[0].ContractValue, deals[0].EstimatedCost)
	}

	// Admin View-As-User read-only preview works on GET and blocks POST
	pReq := httptest.NewRequest("GET", "/api/workspace", nil)
	pReq.Header.Set("X-Preview-User-Id", emp.ID)
	for _, c := range adminCookies { pReq.AddCookie(c) }
	pRec := httptest.NewRecorder()
	srv.ServeHTTP(pRec, pReq)
	if pRec.Code != http.StatusOK || pRec.Header().Get("X-Preview-Active") != "izole_elaman" {
		t.Fatalf("admin preview failed: code=%d header=%s", pRec.Code, pRec.Header().Get("X-Preview-Active"))
	}

	pMut := httptest.NewRequest("POST", "/api/tasks", strings.NewReader(`{"title":"No"}`))
	pMut.Header.Set("Content-Type", "application/json")
	pMut.Header.Set("X-Requested-With", "BDY-CRM")
	pMut.Header.Set("X-Preview-User-Id", emp.ID)
	for _, c := range adminCookies { pMut.AddCookie(c) }
	pMutRec := httptest.NewRecorder()
	srv.ServeHTTP(pMutRec, pMut)
	if pMutRec.Code != http.StatusForbidden {
		t.Fatalf("preview mutation must be 403, got %d", pMutRec.Code)
	}
}

func TestAssistantManagerAndDepartmentAutoGrouping(t *testing.T) {
	srv := setupTestServer(t)
	adminCookies := doReq(srv, "POST", "/api/auth/login", map[string]string{
		"username": "ALLAH48", "password": "Aynenkanka1881?/",
	}, nil).Result().Cookies()

	// Create company
	r := doReq(srv, "POST", "/api/companies", map[string]any{"name": "03 Ajans", "code": "03"}, adminCookies)
	var comp models.Company
	_ = json.NewDecoder(r.Body).Decode(&comp)

	// Admin creates a Deal with 50000 TRY
	r = doReq(srv, "POST", "/api/deals", map[string]any{
		"companyId": comp.ID, "businessName": "Müşteri X", "durationMonths": 6,
		"contractValue": 50000, "estimatedCost": 15000,
	}, adminCookies)
	var deal models.Deal
	_ = json.NewDecoder(r.Body).Decode(&deal)

	// Admin creates a Satış Elemanı with autoAssignGroup=true
	r = doReq(srv, "POST", "/api/users", map[string]any{
		"username": "satis_ali", "password": "TestPass123!", "displayName": "Ali Satış",
		"role": "employee", "department": "satis", "title": "Satış Elemanı",
		"employmentType": "company", "companyIds": []string{comp.ID},
		"autoAssignGroup": true,
	}, adminCookies)
	if r.Code != http.StatusCreated {
		t.Fatalf("create sales employee failed: %d %s", r.Code, r.Body.String())
	}
	var salesEmp models.User
	_ = json.NewDecoder(r.Body).Decode(&salesEmp)
	if salesEmp.Department != "satis" || salesEmp.Title != "Satış Elemanı" || len(salesEmp.GroupIDs) != 1 {
		t.Fatalf("expected canonical dept=satis, title=Satış Elemanı and 1 auto group, got dept=%s title=%s groups=%v", salesEmp.Department, salesEmp.Title, salesEmp.GroupIDs)
	}

	// Admin creates a Müdür Yardımcısı (attempting to pass forbidden canManageUsers=true, canManageCosts=true)
	amPerms := models.DefaultPermissions(models.RoleAssistantManager)
	amPerms.CanManageUsers = true
	amPerms.CanManageCosts = true
	r = doReq(srv, "POST", "/api/users", map[string]any{
		"username": "mudur_yrd", "password": "TestPass123!", "displayName": "Ayşe Müdür Yrd",
		"role": "assistant_manager", "department": "satis", "title": "Satış Müdür Yardımcısı",
		"employmentType": "company", "companyIds": []string{comp.ID},
		"autoAssignGroup": true, "permissions": amPerms,
	}, adminCookies)
	if r.Code != http.StatusCreated {
		t.Fatalf("create assistant_manager failed: %d %s", r.Code, r.Body.String())
	}
	var am models.User
	_ = json.NewDecoder(r.Body).Decode(&am)
	if am.Permissions.CanManageUsers || am.Permissions.CanManageCosts {
		t.Fatalf("assistant_manager ceiling violated: %+v", am.Permissions)
	}
	// Must join the exact same Satış Grubu without creating a duplicate
	if len(am.GroupIDs) != 1 || am.GroupIDs[0] != salesEmp.GroupIDs[0] {
		t.Fatalf("expected assistant_manager to join existing Satış Grubu %v, got %v", salesEmp.GroupIDs, am.GroupIDs)
	}

	// Login as Müdür Yardımcısı
	r = doReq(srv, "POST", "/api/auth/login", map[string]string{"username": "mudur_yrd", "password": "TestPass123!"}, nil)
	if r.Code != http.StatusOK {
		t.Fatalf("assistant_manager login failed: %d", r.Code)
	}
	amCookies := r.Result().Cookies()

	// Assistant Manager CAN create tables, tasks, and manage group members
	r = doReq(srv, "POST", "/api/tables", map[string]any{
		"name": "Ekip Takip", "companyId": comp.ID,
		"columns": []map[string]any{{"key": "ad", "label": "Ad", "type": "text"}},
	}, amCookies)
	if r.Code != http.StatusCreated {
		t.Fatalf("assistant_manager must create tables, got %d %s", r.Code, r.Body.String())
	}
	r = doReq(srv, "POST", "/api/tasks", map[string]any{"title": "Müşteri Ara", "companyId": comp.ID, "assignedUserId": salesEmp.ID}, amCookies)
	if r.Code != http.StatusCreated {
		t.Fatalf("assistant_manager must create tasks, got %d %s", r.Code, r.Body.String())
	}
	r = doReq(srv, "POST", "/api/groups/"+salesEmp.GroupIDs[0]+"/members", map[string]any{"userId": salesEmp.ID, "member": false}, amCookies)
	if r.Code != http.StatusOK {
		t.Fatalf("assistant_manager must manage group members, got %d %s", r.Code, r.Body.String())
	}

	// Assistant Manager CANNOT create users, CANNOT create costs, CANNOT delete admin's deal, CANNOT see deal TRY amounts by default
	r = doReq(srv, "POST", "/api/users", map[string]any{"username": "rogue", "password": "TestPass123!", "role": "employee"}, amCookies)
	if r.Code != http.StatusForbidden {
		t.Fatalf("assistant_manager must NOT create users (403), got %d", r.Code)
	}
	r = doReq(srv, "POST", "/api/costs", map[string]any{"companyId": comp.ID, "title": "Gizli", "unitCost": 100}, amCookies)
	if r.Code != http.StatusForbidden {
		t.Fatalf("assistant_manager must NOT manage costs (403), got %d", r.Code)
	}
	r = doReq(srv, "DELETE", "/api/deals/"+deal.ID, nil, amCookies)
	if r.Code != http.StatusForbidden {
		t.Fatalf("assistant_manager must NOT delete admin deal (403), got %d", r.Code)
	}
	r = doReq(srv, "GET", "/api/deals", nil, amCookies)
	var amDeals []models.Deal
	_ = json.NewDecoder(r.Body).Decode(&amDeals)
	if len(amDeals) != 1 || amDeals[0].ContractValue != 0 || amDeals[0].EstimatedCost != 0 {
		t.Fatalf("assistant_manager default FLS must mask deal amounts, got %+v", amDeals)
	}
}