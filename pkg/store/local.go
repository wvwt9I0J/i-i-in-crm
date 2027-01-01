package store

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"bdy-crm/pkg/config"
	"bdy-crm/pkg/models"
)

type localSnapshot struct {
	Users        []models.User        `json:"users"`
	Companies    []models.Company     `json:"companies"`
	Partnerships []models.Partnership `json:"partnerships"`
	Groups       []models.Group       `json:"groups"`
	Deals        []models.Deal        `json:"deals"`
	Costs        []models.CostItem    `json:"costs"`
	Tasks        []models.TaskItem    `json:"tasks"`
	CustomTables []models.CustomTable `json:"customTables"`
	CustomRows   []models.CustomRow   `json:"customRows"`
	OfficeDocs   []models.OfficeDoc   `json:"officeDocs"`
	PortalFiles          []models.PortalFile          `json:"portalFiles"`
	PaymentNotifications []models.PaymentNotification `json:"paymentNotifications"`
	AuditLogs            []models.AuditLog            `json:"auditLogs"`
}

type LocalStore struct {
	mu       sync.RWMutex
	dir      string
	filePath string
	blobDir  string
	data     localSnapshot
}

func NewLocalStore(dir string) (*LocalStore, error) {
	blobDir := filepath.Join(dir, "portal")
	if err := os.MkdirAll(blobDir, 0o700); err != nil {
		return nil, err
	}
	s := &LocalStore{
		dir:      dir,
		filePath: filepath.Join(dir, "crm_db.json"),
		blobDir:  blobDir,
	}
	if b, err := os.ReadFile(s.filePath); err == nil && len(b) > 0 {
		_ = json.Unmarshal(b, &s.data)
	}
	return s, nil
}

func (s *LocalStore) Close()              {}
func (s *LocalStore) BackendName() string { return "local-dev" }

func (s *LocalStore) saveLocked() error {
	b, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.filePath + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.filePath)
}

func (s *LocalStore) EnsureAdminSeed(ctx context.Context, cfg *config.Config) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, u := range s.data.Users {
		if u.Role == models.RoleAdmin {
			return nil
		}
	}
	admin, err := BuildAdminUser(cfg)
	if err != nil {
		return err
	}
	s.data.Users = append(s.data.Users, *admin)
	return s.saveLocked()
}

func (s *LocalStore) ListUsers(ctx context.Context) ([]models.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]models.User, len(s.data.Users))
	copy(out, s.data.Users)
	return out, nil
}

func (s *LocalStore) GetUserByID(ctx context.Context, id string) (*models.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for i := range s.data.Users {
		if s.data.Users[i].ID == id {
			u := s.data.Users[i]
			u.Permissions = models.EnforceRoleCeiling(u.Role, u.Permissions)
			return &u, nil
		}
	}
	return nil, nil
}

func (s *LocalStore) GetUserByUsername(ctx context.Context, username string) (*models.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for i := range s.data.Users {
		if strings.EqualFold(s.data.Users[i].Username, username) {
			u := s.data.Users[i]
			u.Permissions = models.EnforceRoleCeiling(u.Role, u.Permissions)
			return &u, nil
		}
	}
	return nil, nil
}

func (s *LocalStore) CreateUser(ctx context.Context, u *models.User) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.Users = append(s.data.Users, *u)
	return s.saveLocked()
}

func (s *LocalStore) UpdateUser(ctx context.Context, u *models.User) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Users {
		if s.data.Users[i].ID == u.ID {
			s.data.Users[i] = *u
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) DeleteUser(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.data.Users[:0]
	for _, u := range s.data.Users {
		if u.ID != id {
			out = append(out, u)
		}
	}
	s.data.Users = out
	return s.saveLocked()
}

func (s *LocalStore) UpdateUserLastLogin(ctx context.Context, id string, t time.Time) error {
	return s.RecordSuccessLogin(ctx, id, t)
}

func (s *LocalStore) RecordFailedLogin(ctx context.Context, id string, maxAttempts int, lockDuration time.Duration) (int, *time.Time, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Users {
		if s.data.Users[i].ID == id {
			s.data.Users[i].FailedAttempts++
			if s.data.Users[i].FailedAttempts >= maxAttempts {
				lu := time.Now().UTC().Add(lockDuration)
				s.data.Users[i].LockedUntil = &lu
			}
			_ = s.saveLocked()
			return s.data.Users[i].FailedAttempts, s.data.Users[i].LockedUntil, nil
		}
	}
	return 0, nil, nil
}

func (s *LocalStore) RecordSuccessLogin(ctx context.Context, id string, t time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Users {
		if s.data.Users[i].ID == id {
			tt := t
			s.data.Users[i].FailedAttempts = 0
			s.data.Users[i].LockedUntil = nil
			s.data.Users[i].LastLoginAt = &tt
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) UnlockUser(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Users {
		if s.data.Users[i].ID == id {
			s.data.Users[i].FailedAttempts = 0
			s.data.Users[i].LockedUntil = nil
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) IncrementTokenVersion(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Users {
		if s.data.Users[i].ID == id {
			if s.data.Users[i].TokenVersion <= 0 {
				s.data.Users[i].TokenVersion = 1
			}
			s.data.Users[i].TokenVersion++
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) CheckLoginRateLimit(ctx context.Context, bucketKey string, limit int, window time.Duration) (bool, error) {
	return true, nil
}

func (s *LocalStore) UpdateUserPreferences(ctx context.Context, id string, prefs models.UserPreferences) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Users {
		if s.data.Users[i].ID == id {
			s.data.Users[i].Preferences = prefs
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) ListCompanies(ctx context.Context) ([]models.Company, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]models.Company, len(s.data.Companies))
	copy(out, s.data.Companies)
	return out, nil
}

func (s *LocalStore) CreateCompany(ctx context.Context, c *models.Company) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.Companies = append(s.data.Companies, *c)
	return s.saveLocked()
}

func (s *LocalStore) UpdateCompany(ctx context.Context, c *models.Company) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Companies {
		if s.data.Companies[i].ID == c.ID {
			s.data.Companies[i] = *c
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) DeleteCompany(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.data.Companies[:0]
	for _, c := range s.data.Companies {
		if c.ID != id {
			out = append(out, c)
		}
	}
	s.data.Companies = out
	return s.saveLocked()
}

func (s *LocalStore) ListPartnerships(ctx context.Context) ([]models.Partnership, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]models.Partnership, len(s.data.Partnerships))
	copy(out, s.data.Partnerships)
	return out, nil
}

func (s *LocalStore) CreatePartnership(ctx context.Context, p *models.Partnership) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.Partnerships = append(s.data.Partnerships, *p)
	return s.saveLocked()
}

func (s *LocalStore) UpdatePartnership(ctx context.Context, p *models.Partnership) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Partnerships {
		if s.data.Partnerships[i].ID == p.ID {
			s.data.Partnerships[i] = *p
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) DeletePartnership(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.data.Partnerships[:0]
	for _, p := range s.data.Partnerships {
		if p.ID != id {
			out = append(out, p)
		}
	}
	s.data.Partnerships = out
	return s.saveLocked()
}

func (s *LocalStore) ListGroups(ctx context.Context) ([]models.Group, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]models.Group, len(s.data.Groups))
	copy(out, s.data.Groups)
	return out, nil
}

func (s *LocalStore) CreateGroup(ctx context.Context, g *models.Group) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.Groups = append(s.data.Groups, *g)
	return s.saveLocked()
}

func (s *LocalStore) UpdateGroup(ctx context.Context, g *models.Group) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Groups {
		if s.data.Groups[i].ID == g.ID {
			s.data.Groups[i] = *g
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) DeleteGroup(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.data.Groups[:0]
	for _, g := range s.data.Groups {
		if g.ID != id {
			out = append(out, g)
		}
	}
	s.data.Groups = out
	return s.saveLocked()
}

func (s *LocalStore) ListDeals(ctx context.Context) ([]models.Deal, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]models.Deal, len(s.data.Deals))
	for i := range s.data.Deals {
		d := s.data.Deals[i]
		EnrichDeal(&d)
		out[i] = d
	}
	sort.Slice(out, func(i, j int) bool { return out[i].EndAt.Before(out[j].EndAt) })
	return out, nil
}

func (s *LocalStore) GetDeal(ctx context.Context, id string) (*models.Deal, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for i := range s.data.Deals {
		if s.data.Deals[i].ID == id {
			d := s.data.Deals[i]
			EnrichDeal(&d)
			return &d, nil
		}
	}
	return nil, nil
}

func (s *LocalStore) CreateDeal(ctx context.Context, d *models.Deal) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.Deals = append(s.data.Deals, *d)
	return s.saveLocked()
}

func (s *LocalStore) UpdateDeal(ctx context.Context, d *models.Deal) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Deals {
		if s.data.Deals[i].ID == d.ID {
			s.data.Deals[i] = *d
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) DeleteDeal(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.data.Deals[:0]
	for _, d := range s.data.Deals {
		if d.ID != id {
			out = append(out, d)
		}
	}
	s.data.Deals = out
	return s.saveLocked()
}

func (s *LocalStore) ListCosts(ctx context.Context) ([]models.CostItem, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]models.CostItem, len(s.data.Costs))
	copy(out, s.data.Costs)
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
	return out, nil
}

func (s *LocalStore) GetCost(ctx context.Context, id string) (*models.CostItem, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for i := range s.data.Costs {
		if s.data.Costs[i].ID == id {
			c := s.data.Costs[i]
			return &c, nil
		}
	}
	return nil, nil
}

func (s *LocalStore) CreateCost(ctx context.Context, c *models.CostItem) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.Costs = append(s.data.Costs, *c)
	return s.saveLocked()
}

func (s *LocalStore) UpdateCost(ctx context.Context, c *models.CostItem) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Costs {
		if s.data.Costs[i].ID == c.ID {
			s.data.Costs[i] = *c
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) DeleteCost(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.data.Costs[:0]
	for _, c := range s.data.Costs {
		if c.ID != id {
			out = append(out, c)
		}
	}
	s.data.Costs = out
	return s.saveLocked()
}

func (s *LocalStore) ListTasks(ctx context.Context) ([]models.TaskItem, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]models.TaskItem, len(s.data.Tasks))
	copy(out, s.data.Tasks)
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
	return out, nil
}

func (s *LocalStore) GetTask(ctx context.Context, id string) (*models.TaskItem, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for i := range s.data.Tasks {
		if s.data.Tasks[i].ID == id {
			t := s.data.Tasks[i]
			return &t, nil
		}
	}
	return nil, nil
}

func (s *LocalStore) CreateTask(ctx context.Context, t *models.TaskItem) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.Tasks = append(s.data.Tasks, *t)
	return s.saveLocked()
}

func (s *LocalStore) UpdateTask(ctx context.Context, t *models.TaskItem) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.Tasks {
		if s.data.Tasks[i].ID == t.ID {
			s.data.Tasks[i] = *t
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) DeleteTask(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.data.Tasks[:0]
	for _, t := range s.data.Tasks {
		if t.ID != id {
			out = append(out, t)
		}
	}
	s.data.Tasks = out
	return s.saveLocked()
}

func (s *LocalStore) ListCustomTables(ctx context.Context) ([]models.CustomTable, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	counts := make(map[string]int)
	for _, r := range s.data.CustomRows {
		counts[r.TableID]++
	}
	out := make([]models.CustomTable, len(s.data.CustomTables))
	for i, t := range s.data.CustomTables {
		t.RowCount = counts[t.ID]
		out[i] = t
	}
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt.After(out[j].UpdatedAt) })
	return out, nil
}

func (s *LocalStore) GetCustomTable(ctx context.Context, id string) (*models.CustomTable, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, t := range s.data.CustomTables {
		if t.ID == id {
			cp := t
			for _, r := range s.data.CustomRows {
				if r.TableID == id {
					cp.RowCount++
				}
			}
			return &cp, nil
		}
	}
	return nil, nil
}

func (s *LocalStore) CreateCustomTable(ctx context.Context, t *models.CustomTable) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.CustomTables = append(s.data.CustomTables, *t)
	return s.saveLocked()
}

func (s *LocalStore) UpdateCustomTable(ctx context.Context, t *models.CustomTable) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.CustomTables {
		if s.data.CustomTables[i].ID == t.ID {
			s.data.CustomTables[i] = *t
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) DeleteCustomTable(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.data.CustomTables[:0]
	for _, t := range s.data.CustomTables {
		if t.ID != id {
			out = append(out, t)
		}
	}
	s.data.CustomTables = out
	rowsOut := s.data.CustomRows[:0]
	for _, r := range s.data.CustomRows {
		if r.TableID != id {
			rowsOut = append(rowsOut, r)
		}
	}
	s.data.CustomRows = rowsOut
	return s.saveLocked()
}

func (s *LocalStore) ListCustomRows(ctx context.Context, tableID string) ([]models.CustomRow, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := []models.CustomRow{}
	for _, r := range s.data.CustomRows {
		if r.TableID == tableID {
			out = append(out, r)
		}
	}
	return out, nil
}

func (s *LocalStore) CreateCustomRow(ctx context.Context, r *models.CustomRow) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.CustomRows = append(s.data.CustomRows, *r)
	return s.saveLocked()
}

func (s *LocalStore) UpdateCustomRow(ctx context.Context, r *models.CustomRow) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.CustomRows {
		if s.data.CustomRows[i].ID == r.ID && s.data.CustomRows[i].TableID == r.TableID {
			s.data.CustomRows[i] = *r
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) DeleteCustomRow(ctx context.Context, tableID, rowID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.data.CustomRows[:0]
	for _, r := range s.data.CustomRows {
		if !(r.TableID == tableID && r.ID == rowID) {
			out = append(out, r)
		}
	}
	s.data.CustomRows = out
	return s.saveLocked()
}

func (s *LocalStore) ListOfficeDocs(ctx context.Context, kind string) ([]models.OfficeDoc, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := []models.OfficeDoc{}
	for _, d := range s.data.OfficeDocs {
		if kind == "" || d.Kind == kind {
			out = append(out, d)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt.After(out[j].UpdatedAt) })
	return out, nil
}

func (s *LocalStore) GetOfficeDoc(ctx context.Context, id string) (*models.OfficeDoc, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for i := range s.data.OfficeDocs {
		if s.data.OfficeDocs[i].ID == id {
			d := s.data.OfficeDocs[i]
			return &d, nil
		}
	}
	return nil, nil
}

func (s *LocalStore) CreateOfficeDoc(ctx context.Context, d *models.OfficeDoc) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.OfficeDocs = append(s.data.OfficeDocs, *d)
	return s.saveLocked()
}

func (s *LocalStore) UpdateOfficeDoc(ctx context.Context, d *models.OfficeDoc) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.OfficeDocs {
		if s.data.OfficeDocs[i].ID == d.ID {
			s.data.OfficeDocs[i] = *d
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) DeleteOfficeDoc(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.data.OfficeDocs[:0]
	for _, d := range s.data.OfficeDocs {
		if d.ID != id {
			out = append(out, d)
		}
	}
	s.data.OfficeDocs = out
	return s.saveLocked()
}

func (s *LocalStore) ListPortalFiles(ctx context.Context) ([]models.PortalFile, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]models.PortalFile, len(s.data.PortalFiles))
	copy(out, s.data.PortalFiles)
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
	return out, nil
}

func (s *LocalStore) GetPortalFile(ctx context.Context, id string) (*models.PortalFile, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for i := range s.data.PortalFiles {
		if s.data.PortalFiles[i].ID == id {
			f := s.data.PortalFiles[i]
			return &f, nil
		}
	}
	return nil, nil
}

func (s *LocalStore) CreatePortalFile(ctx context.Context, f *models.PortalFile, zipData []byte) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if f.StorageBackend == "local" && len(zipData) > 0 {
		if err := os.WriteFile(filepath.Join(s.blobDir, f.ID+".zip"), zipData, 0o600); err != nil {
			return err
		}
	}
	s.data.PortalFiles = append(s.data.PortalFiles, *f)
	return s.saveLocked()
}

func (s *LocalStore) GetPortalFileBlob(ctx context.Context, id string) ([]byte, error) {
	b, err := os.ReadFile(filepath.Join(s.blobDir, id+".zip"))
	if os.IsNotExist(err) {
		return nil, nil
	}
	return b, err
}

func (s *LocalStore) DeletePortalFile(ctx context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_ = os.Remove(filepath.Join(s.blobDir, id+".zip"))
	out := s.data.PortalFiles[:0]
	for _, f := range s.data.PortalFiles {
		if f.ID != id {
			out = append(out, f)
		}
	}
	s.data.PortalFiles = out
	return s.saveLocked()
}

func (s *LocalStore) AddAuditLog(ctx context.Context, l *models.AuditLog) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.data.AuditLogs = append(s.data.AuditLogs, *l)
	if len(s.data.AuditLogs) > 1000 {
		s.data.AuditLogs = s.data.AuditLogs[len(s.data.AuditLogs)-1000:]
	}
	return s.saveLocked()
}

func (s *LocalStore) ListAuditLogs(ctx context.Context, limit int) ([]models.AuditLog, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	n := len(s.data.AuditLogs)
	out := make([]models.AuditLog, 0, min(n, limit))
	for i := n - 1; i >= 0 && len(out) < limit; i-- {
		out = append(out, s.data.AuditLogs[i])
	}
	return out, nil
}

func (s *LocalStore) ListPaymentNotifications(ctx context.Context) ([]models.PaymentNotification, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]models.PaymentNotification, len(s.data.PaymentNotifications))
	copy(out, s.data.PaymentNotifications)
	sort.Slice(out, func(i, j int) bool { return out[i].DueDate < out[j].DueDate })
	return out, nil
}

func (s *LocalStore) GetPaymentNotification(ctx context.Context, id string) (*models.PaymentNotification, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for i := range s.data.PaymentNotifications {
		if s.data.PaymentNotifications[i].ID == id {
			cp := s.data.PaymentNotifications[i]
			return &cp, nil
		}
	}
	return nil, nil
}

func (s *LocalStore) UpsertPaymentNotification(ctx context.Context, n *models.PaymentNotification) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.PaymentNotifications {
		cur := &s.data.PaymentNotifications[i]
		if cur.DealID == n.DealID && cur.CycleMonth == n.CycleMonth {
			cur.CompanyID = n.CompanyID
			cur.DueDate = n.DueDate
			cur.PaymentDay = n.PaymentDay
			cur.BusinessName = n.BusinessName
			cur.SalespersonID = n.SalespersonID
			cur.SalespersonName = n.SalespersonName
			cur.IncomingAmount = n.IncomingAmount
			cur.CommissionAmount = n.CommissionAmount
			cur.ExpenseAmount = n.ExpenseAmount
			cur.NetManagerAmount = n.NetManagerAmount
			if cur.Status != "paid" {
				cur.Status = n.Status
			}
			return s.saveLocked()
		}
	}
	cp := *n
	if cp.ReadBy == nil {
		cp.ReadBy = []string{}
	}
	s.data.PaymentNotifications = append(s.data.PaymentNotifications, cp)
	return s.saveLocked()
}

func (s *LocalStore) MarkNotificationRead(ctx context.Context, id, userID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.PaymentNotifications {
		if s.data.PaymentNotifications[i].ID == id {
			for _, uid := range s.data.PaymentNotifications[i].ReadBy {
				if uid == userID {
					return nil
				}
			}
			s.data.PaymentNotifications[i].ReadBy = append(s.data.PaymentNotifications[i].ReadBy, userID)
			return s.saveLocked()
		}
	}
	return nil
}

func (s *LocalStore) MarkNotificationPaid(ctx context.Context, id, actorID string, paidAt time.Time) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.data.PaymentNotifications {
		if s.data.PaymentNotifications[i].ID == id {
			s.data.PaymentNotifications[i].Status = "paid"
			s.data.PaymentNotifications[i].PaidBy = actorID
			t := paidAt
			s.data.PaymentNotifications[i].PaidAt = &t
			return s.saveLocked()
		}
	}
	return nil
}