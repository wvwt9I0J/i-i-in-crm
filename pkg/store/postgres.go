package store

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"time"

	"bdy-crm/pkg/config"
	"bdy-crm/pkg/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed schema.sql
var schemaSQL string

type PostgresStore struct {
	pool *pgxpool.Pool
}

func NewPostgresStore(ctx context.Context, databaseURL string) (*PostgresStore, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, err
	}
	cfg.MaxConns = 8
	cfg.MinConns = 0
	cfg.MaxConnIdleTime = 30 * time.Second
	cfg.MaxConnLifetime = 5 * time.Minute

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	if _, err := pool.Exec(ctx, schemaSQL); err != nil {
		pool.Close()
		return nil, err
	}
	return &PostgresStore{pool: pool}, nil
}

func (s *PostgresStore) Close()              { s.pool.Close() }
func (s *PostgresStore) BackendName() string { return "postgres" }

func mustJSON(v any) []byte {
	b, _ := json.Marshal(v)
	return b
}

func (s *PostgresStore) EnsureAdminSeed(ctx context.Context, cfg *config.Config) error {
	var count int
	if err := s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM users WHERE role = 'admin'`).Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	admin, err := BuildAdminUser(cfg)
	if err != nil {
		return err
	}
	return s.CreateUser(ctx, admin)
}

func scanUser(row pgx.Row) (*models.User, error) {
	var u models.User
	var compB, grpB, permB, prefB []byte
	err := row.Scan(
		&u.ID, &u.Username, &u.PasswordHash, &u.DisplayName, &u.Title, &u.Department,
		&u.Role, &u.EmploymentType, &compB, &grpB, &permB, &prefB,
		&u.IsActive, &u.FailedAttempts, &u.LockedUntil, &u.TokenVersion, &u.CreatedBy, &u.CreatedAt, &u.LastLoginAt,
	)
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(compB, &u.CompanyIDs)
	_ = json.Unmarshal(grpB, &u.GroupIDs)
	if u.Role == models.RoleAdmin || u.Role == models.RoleManager || u.Role == models.RoleAssistantManager || u.Role == models.RoleAccountant {
		u.Permissions = models.DefaultPermissions(u.Role)
	}
	_ = json.Unmarshal(permB, &u.Permissions)
	u.Permissions = models.EnforceRoleCeiling(u.Role, u.Permissions)
	u.Preferences = models.DefaultPreferences()
	if len(prefB) > 2 {
		_ = json.Unmarshal(prefB, &u.Preferences)
	}
	if u.CompanyIDs == nil {
		u.CompanyIDs = []string{}
	}
	if u.GroupIDs == nil {
		u.GroupIDs = []string{}
	}
	return &u, nil
}

func (s *PostgresStore) ListUsers(ctx context.Context) ([]models.User, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, username, password_hash, display_name, title, department, role, employment_type, company_ids, group_ids, permissions, preferences, is_active, failed_attempts, locked_until, token_version, created_by, created_at, last_login_at FROM users ORDER BY created_at ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.User{}
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *u)
	}
	return out, rows.Err()
}

func (s *PostgresStore) GetUserByID(ctx context.Context, id string) (*models.User, error) {
	row := s.pool.QueryRow(ctx, `SELECT id, username, password_hash, display_name, title, department, role, employment_type, company_ids, group_ids, permissions, preferences, is_active, failed_attempts, locked_until, token_version, created_by, created_at, last_login_at FROM users WHERE id = $1`, id)
	u, err := scanUser(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return u, err
}

func (s *PostgresStore) GetUserByUsername(ctx context.Context, username string) (*models.User, error) {
	row := s.pool.QueryRow(ctx, `SELECT id, username, password_hash, display_name, title, department, role, employment_type, company_ids, group_ids, permissions, preferences, is_active, failed_attempts, locked_until, token_version, created_by, created_at, last_login_at FROM users WHERE LOWER(username) = LOWER($1)`, username)
	u, err := scanUser(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return u, err
}

func (s *PostgresStore) CreateUser(ctx context.Context, u *models.User) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO users (id, username, password_hash, display_name, title, department, role, employment_type, company_ids, group_ids, permissions, preferences, is_active, created_by, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
		u.ID, u.Username, u.PasswordHash, u.DisplayName, u.Title, u.Department, string(u.Role), u.EmploymentType,
		mustJSON(u.CompanyIDs), mustJSON(u.GroupIDs), mustJSON(u.Permissions), mustJSON(u.Preferences),
		u.IsActive, u.CreatedBy, u.CreatedAt)
	return err
}

func (s *PostgresStore) UpdateUser(ctx context.Context, u *models.User) error {
	ver := u.TokenVersion
	if ver <= 0 {
		ver = 1
	}
	_, err := s.pool.Exec(ctx, `
		UPDATE users SET display_name=$2, title=$3, department=$4, role=$5, employment_type=$6, company_ids=$7, group_ids=$8, permissions=$9, is_active=$10, password_hash=$11, token_version=$12
		WHERE id=$1`,
		u.ID, u.DisplayName, u.Title, u.Department, string(u.Role), u.EmploymentType,
		mustJSON(u.CompanyIDs), mustJSON(u.GroupIDs), mustJSON(u.Permissions), u.IsActive, u.PasswordHash, ver)
	return err
}

func (s *PostgresStore) DeleteUser(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM users WHERE id = $1`, id)
	return err
}

func (s *PostgresStore) UpdateUserLastLogin(ctx context.Context, id string, t time.Time) error {
	_, err := s.pool.Exec(ctx, `UPDATE users SET last_login_at = $2 WHERE id = $1`, id, t)
	return err
}

func (s *PostgresStore) RecordFailedLogin(ctx context.Context, id string, maxAttempts int, lockDuration time.Duration) (int, *time.Time, error) {
	lockUntil := time.Now().UTC().Add(lockDuration)
	var attempts int
	var locked *time.Time
	err := s.pool.QueryRow(ctx, `
		UPDATE users
		SET failed_attempts = failed_attempts + 1,
		    locked_until = CASE WHEN failed_attempts + 1 >= $2 THEN $3 ELSE locked_until END
		WHERE id = $1
		RETURNING failed_attempts, locked_until`,
		id, maxAttempts, lockUntil,
	).Scan(&attempts, &locked)
	return attempts, locked, err
}

func (s *PostgresStore) RecordSuccessLogin(ctx context.Context, id string, t time.Time) error {
	_, err := s.pool.Exec(ctx, `UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = $2 WHERE id = $1`, id, t)
	return err
}

func (s *PostgresStore) UnlockUser(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = $1`, id)
	return err
}

func (s *PostgresStore) IncrementTokenVersion(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `UPDATE users SET token_version = token_version + 1 WHERE id = $1`, id)
	return err
}

func (s *PostgresStore) CheckLoginRateLimit(ctx context.Context, bucketKey string, limit int, window time.Duration) (bool, error) {
	now := time.Now().UTC()
	cutoff := now.Add(-window)
	var attempts int
	err := s.pool.QueryRow(ctx, `
		INSERT INTO auth_rate_limits (bucket_key, attempts, window_start)
		VALUES ($1, 1, $2)
		ON CONFLICT (bucket_key) DO UPDATE SET
			attempts = CASE WHEN auth_rate_limits.window_start < $3 THEN 1 ELSE auth_rate_limits.attempts + 1 END,
			window_start = CASE WHEN auth_rate_limits.window_start < $3 THEN $2 ELSE auth_rate_limits.window_start END
		RETURNING attempts`,
		bucketKey, now, cutoff,
	).Scan(&attempts)
	if err != nil {
		return true, err
	}
	return attempts <= limit, nil
}

func (s *PostgresStore) UpdateUserPreferences(ctx context.Context, id string, prefs models.UserPreferences) error {
	_, err := s.pool.Exec(ctx, `UPDATE users SET preferences = $2 WHERE id = $1`, id, mustJSON(prefs))
	return err
}

func (s *PostgresStore) ListCompanies(ctx context.Context) ([]models.Company, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, name, code, sector, tax_no, address, phone, notes, is_active, created_at FROM companies ORDER BY created_at ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.Company{}
	for rows.Next() {
		var c models.Company
		if err := rows.Scan(&c.ID, &c.Name, &c.Code, &c.Sector, &c.TaxNo, &c.Address, &c.Phone, &c.Notes, &c.IsActive, &c.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *PostgresStore) CreateCompany(ctx context.Context, c *models.Company) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO companies (id, name, code, sector, tax_no, address, phone, notes, is_active, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
		c.ID, c.Name, c.Code, c.Sector, c.TaxNo, c.Address, c.Phone, c.Notes, c.IsActive, c.CreatedAt)
	return err
}

func (s *PostgresStore) UpdateCompany(ctx context.Context, c *models.Company) error {
	_, err := s.pool.Exec(ctx, `UPDATE companies SET name=$2, code=$3, sector=$4, tax_no=$5, address=$6, phone=$7, notes=$8, is_active=$9 WHERE id=$1`,
		c.ID, c.Name, c.Code, c.Sector, c.TaxNo, c.Address, c.Phone, c.Notes, c.IsActive)
	return err
}

func (s *PostgresStore) DeleteCompany(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM companies WHERE id = $1`, id)
	return err
}

func (s *PostgresStore) ListPartnerships(ctx context.Context) ([]models.Partnership, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, name, company_ids, notes, created_by, created_at FROM partnerships ORDER BY created_at ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.Partnership{}
	for rows.Next() {
		var p models.Partnership
		var cids []byte
		if err := rows.Scan(&p.ID, &p.Name, &cids, &p.Notes, &p.CreatedBy, &p.CreatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(cids, &p.CompanyIDs)
		if p.CompanyIDs == nil {
			p.CompanyIDs = []string{}
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *PostgresStore) CreatePartnership(ctx context.Context, p *models.Partnership) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO partnerships (id, name, company_ids, notes, created_by, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
		p.ID, p.Name, mustJSON(p.CompanyIDs), p.Notes, p.CreatedBy, p.CreatedAt)
	return err
}

func (s *PostgresStore) UpdatePartnership(ctx context.Context, p *models.Partnership) error {
	_, err := s.pool.Exec(ctx, `UPDATE partnerships SET name=$2, company_ids=$3, notes=$4 WHERE id=$1`,
		p.ID, p.Name, mustJSON(p.CompanyIDs), p.Notes)
	return err
}

func (s *PostgresStore) DeletePartnership(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM partnerships WHERE id = $1`, id)
	return err
}

func (s *PostgresStore) ListGroups(ctx context.Context) ([]models.Group, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, name, department, company_id, color, description, default_permissions, created_by, created_at FROM groups ORDER BY created_at ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.Group{}
	for rows.Next() {
		var g models.Group
		var pb []byte
		if err := rows.Scan(&g.ID, &g.Name, &g.Department, &g.CompanyID, &g.Color, &g.Description, &pb, &g.CreatedBy, &g.CreatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(pb, &g.DefaultPermissions)
		out = append(out, g)
	}
	return out, rows.Err()
}

func (s *PostgresStore) CreateGroup(ctx context.Context, g *models.Group) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO groups (id, name, department, company_id, color, description, default_permissions, created_by, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		g.ID, g.Name, g.Department, g.CompanyID, g.Color, g.Description, mustJSON(g.DefaultPermissions), g.CreatedBy, g.CreatedAt)
	return err
}

func (s *PostgresStore) UpdateGroup(ctx context.Context, g *models.Group) error {
	_, err := s.pool.Exec(ctx, `UPDATE groups SET name=$2, department=$3, company_id=$4, color=$5, description=$6, default_permissions=$7 WHERE id=$1`,
		g.ID, g.Name, g.Department, g.CompanyID, g.Color, g.Description, mustJSON(g.DefaultPermissions))
	return err
}

func (s *PostgresStore) DeleteGroup(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM groups WHERE id = $1`, id)
	return err
}

const dealSelectCols = `id, folder, company_id, partnership_id, business_name, website, instagram, contact_name, contact_phone, contact_email, address, duration_months, duration_days, start_at, end_at, contract_value, estimated_cost, currency, status, notes, assigned_user_id, contract_file_id, contract_file_name, approval_status, approved_by, approved_at, salesperson_id, commission_base, billing_cycle, commission_rate, commission_months, payment_day, manager_splits, acl, created_by, created_at, updated_at`

func scanDeal(row pgx.Row) (*models.Deal, error) {
	var d models.Deal
	var aclB, splitsB []byte
	err := row.Scan(
		&d.ID, &d.Folder, &d.CompanyID, &d.PartnershipID, &d.BusinessName, &d.Website, &d.Instagram,
		&d.ContactName, &d.ContactPhone, &d.ContactEmail, &d.Address,
		&d.DurationMonths, &d.DurationDays, &d.StartAt, &d.EndAt,
		&d.ContractValue, &d.EstimatedCost, &d.Currency, &d.Status, &d.Notes,
		&d.AssignedUserID, &d.ContractFileID, &d.ContractFileName,
		&d.ApprovalStatus, &d.ApprovedBy, &d.ApprovedAt,
		&d.SalespersonID, &d.CommissionBase, &d.BillingCycle, &d.CommissionRate, &d.CommissionMonths, &d.PaymentDay,
		&splitsB, &aclB, &d.CreatedBy, &d.CreatedAt, &d.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(aclB, &d.ACL)
	_ = json.Unmarshal(splitsB, &d.ManagerSplits)
	EnrichDeal(&d)
	return &d, nil
}

func (s *PostgresStore) ListDeals(ctx context.Context) ([]models.Deal, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+dealSelectCols+` FROM deals ORDER BY created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.Deal{}
	for rows.Next() {
		d, err := scanDeal(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *d)
	}
	return out, rows.Err()
}

func (s *PostgresStore) GetDeal(ctx context.Context, id string) (*models.Deal, error) {
	row := s.pool.QueryRow(ctx, `SELECT `+dealSelectCols+` FROM deals WHERE id = $1`, id)
	d, err := scanDeal(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return d, err
}

func (s *PostgresStore) CreateDeal(ctx context.Context, d *models.Deal) error {
	splits := d.ManagerSplits
	if splits == nil {
		splits = []models.ManagerSplit{}
	}
	_, err := s.pool.Exec(ctx, `
		INSERT INTO deals (id, folder, company_id, partnership_id, business_name, website, instagram, contact_name, contact_phone, contact_email, address, duration_months, duration_days, start_at, end_at, contract_value, estimated_cost, currency, status, notes, assigned_user_id, contract_file_id, contract_file_name, approval_status, approved_by, approved_at, salesperson_id, commission_base, billing_cycle, commission_rate, commission_months, payment_day, manager_splits, acl, created_by, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37)`,
		d.ID, d.Folder, d.CompanyID, d.PartnershipID, d.BusinessName, d.Website, d.Instagram, d.ContactName, d.ContactPhone, d.ContactEmail, d.Address,
		d.DurationMonths, d.DurationDays, d.StartAt, d.EndAt, d.ContractValue, d.EstimatedCost, d.Currency, d.Status, d.Notes,
		d.AssignedUserID, d.ContractFileID, d.ContractFileName, d.ApprovalStatus, d.ApprovedBy, d.ApprovedAt,
		d.SalespersonID, d.CommissionBase, d.BillingCycle, d.CommissionRate, d.CommissionMonths, d.PaymentDay, mustJSON(splits),
		mustJSON(d.ACL), d.CreatedBy, d.CreatedAt, d.UpdatedAt)
	return err
}

func (s *PostgresStore) UpdateDeal(ctx context.Context, d *models.Deal) error {
	splits := d.ManagerSplits
	if splits == nil {
		splits = []models.ManagerSplit{}
	}
	_, err := s.pool.Exec(ctx, `
		UPDATE deals SET folder=$2, company_id=$3, partnership_id=$4, business_name=$5, website=$6, instagram=$7, contact_name=$8, contact_phone=$9, contact_email=$10, address=$11, duration_months=$12, duration_days=$13, start_at=$14, end_at=$15, contract_value=$16, estimated_cost=$17, currency=$18, status=$19, notes=$20, assigned_user_id=$21, contract_file_id=$22, contract_file_name=$23, approval_status=$24, approved_by=$25, approved_at=$26, salesperson_id=$27, commission_base=$28, billing_cycle=$29, commission_rate=$30, commission_months=$31, payment_day=$32, manager_splits=$33, acl=$34, updated_at=$35
		WHERE id=$1`,
		d.ID, d.Folder, d.CompanyID, d.PartnershipID, d.BusinessName, d.Website, d.Instagram, d.ContactName, d.ContactPhone, d.ContactEmail, d.Address,
		d.DurationMonths, d.DurationDays, d.StartAt, d.EndAt, d.ContractValue, d.EstimatedCost, d.Currency, d.Status, d.Notes,
		d.AssignedUserID, d.ContractFileID, d.ContractFileName, d.ApprovalStatus, d.ApprovedBy, d.ApprovedAt,
		d.SalespersonID, d.CommissionBase, d.BillingCycle, d.CommissionRate, d.CommissionMonths, d.PaymentDay, mustJSON(splits),
		mustJSON(d.ACL), d.UpdatedAt)
	return err
}

func (s *PostgresStore) DeleteDeal(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM deals WHERE id = $1`, id)
	return err
}

func scanCost(row pgx.Row) (*models.CostItem, error) {
	var c models.CostItem
	var aclB []byte
	err := row.Scan(&c.ID, &c.CompanyID, &c.DealID, &c.Category, &c.Title, &c.UnitCost, &c.Quantity, &c.Total, &c.Currency, &c.CostDate, &c.Status, &c.Notes, &aclB, &c.CreatedBy, &c.CreatedAt, &c.UpdatedAt)
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(aclB, &c.ACL)
	return &c, nil
}

func (s *PostgresStore) ListCosts(ctx context.Context) ([]models.CostItem, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, company_id, deal_id, category, title, unit_cost, quantity, total, currency, cost_date, status, notes, acl, created_by, created_at, updated_at FROM cost_items ORDER BY created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.CostItem{}
	for rows.Next() {
		c, err := scanCost(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *c)
	}
	return out, rows.Err()
}

func (s *PostgresStore) GetCost(ctx context.Context, id string) (*models.CostItem, error) {
	row := s.pool.QueryRow(ctx, `SELECT id, company_id, deal_id, category, title, unit_cost, quantity, total, currency, cost_date, status, notes, acl, created_by, created_at, updated_at FROM cost_items WHERE id = $1`, id)
	c, err := scanCost(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return c, err
}

func (s *PostgresStore) CreateCost(ctx context.Context, c *models.CostItem) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO cost_items (id, company_id, deal_id, category, title, unit_cost, quantity, total, currency, cost_date, status, notes, acl, created_by, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
		c.ID, c.CompanyID, c.DealID, c.Category, c.Title, c.UnitCost, c.Quantity, c.Total, c.Currency, c.CostDate, c.Status, c.Notes, mustJSON(c.ACL), c.CreatedBy, c.CreatedAt, c.UpdatedAt)
	return err
}

func (s *PostgresStore) UpdateCost(ctx context.Context, c *models.CostItem) error {
	_, err := s.pool.Exec(ctx, `UPDATE cost_items SET company_id=$2, deal_id=$3, category=$4, title=$5, unit_cost=$6, quantity=$7, total=$8, currency=$9, cost_date=$10, status=$11, notes=$12, acl=$13, updated_at=$14 WHERE id=$1`,
		c.ID, c.CompanyID, c.DealID, c.Category, c.Title, c.UnitCost, c.Quantity, c.Total, c.Currency, c.CostDate, c.Status, c.Notes, mustJSON(c.ACL), c.UpdatedAt)
	return err
}

func (s *PostgresStore) DeleteCost(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM cost_items WHERE id = $1`, id)
	return err
}

func scanTask(row pgx.Row) (*models.TaskItem, error) {
	var t models.TaskItem
	var aclB []byte
	err := row.Scan(&t.ID, &t.CompanyID, &t.DealID, &t.Title, &t.Description, &t.AssignedUserID, &t.AssignedGroupID, &t.Priority, &t.Status, &t.DueAt, &aclB, &t.CreatedBy, &t.CreatedAt, &t.UpdatedAt)
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(aclB, &t.ACL)
	return &t, nil
}

func (s *PostgresStore) ListTasks(ctx context.Context) ([]models.TaskItem, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, company_id, deal_id, title, description, assigned_user_id, assigned_group_id, priority, status, due_at, acl, created_by, created_at, updated_at FROM task_items ORDER BY created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.TaskItem{}
	for rows.Next() {
		t, err := scanTask(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *t)
	}
	return out, rows.Err()
}

func (s *PostgresStore) GetTask(ctx context.Context, id string) (*models.TaskItem, error) {
	row := s.pool.QueryRow(ctx, `SELECT id, company_id, deal_id, title, description, assigned_user_id, assigned_group_id, priority, status, due_at, acl, created_by, created_at, updated_at FROM task_items WHERE id = $1`, id)
	t, err := scanTask(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return t, err
}

func (s *PostgresStore) CreateTask(ctx context.Context, t *models.TaskItem) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO task_items (id, company_id, deal_id, title, description, assigned_user_id, assigned_group_id, priority, status, due_at, acl, created_by, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
		t.ID, t.CompanyID, t.DealID, t.Title, t.Description, t.AssignedUserID, t.AssignedGroupID, t.Priority, t.Status, t.DueAt, mustJSON(t.ACL), t.CreatedBy, t.CreatedAt, t.UpdatedAt)
	return err
}

func (s *PostgresStore) UpdateTask(ctx context.Context, t *models.TaskItem) error {
	_, err := s.pool.Exec(ctx, `UPDATE task_items SET company_id=$2, deal_id=$3, title=$4, description=$5, assigned_user_id=$6, assigned_group_id=$7, priority=$8, status=$9, due_at=$10, acl=$11, updated_at=$12 WHERE id=$1`,
		t.ID, t.CompanyID, t.DealID, t.Title, t.Description, t.AssignedUserID, t.AssignedGroupID, t.Priority, t.Status, t.DueAt, mustJSON(t.ACL), t.UpdatedAt)
	return err
}

func (s *PostgresStore) DeleteTask(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM task_items WHERE id = $1`, id)
	return err
}

func scanCustomTable(row pgx.Row) (*models.CustomTable, error) {
	var t models.CustomTable
	var colsB, aclB []byte
	err := row.Scan(&t.ID, &t.Name, &t.Description, &t.Folder, &t.CompanyID, &colsB, &aclB, &t.CreatedBy, &t.CreatedAt, &t.UpdatedAt, &t.RowCount)
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(colsB, &t.Columns)
	_ = json.Unmarshal(aclB, &t.ACL)
	if t.Columns == nil {
		t.Columns = []models.TableColumn{}
	}
	return &t, nil
}

func (s *PostgresStore) ListCustomTables(ctx context.Context) ([]models.CustomTable, error) {
	rows, err := s.pool.Query(ctx, `SELECT t.id, t.name, t.description, t.folder, t.company_id, t.columns, t.acl, t.created_by, t.created_at, t.updated_at, (SELECT COUNT(*) FROM custom_rows r WHERE r.table_id = t.id) FROM custom_tables t ORDER BY t.updated_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.CustomTable{}
	for rows.Next() {
		t, err := scanCustomTable(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *t)
	}
	return out, rows.Err()
}

func (s *PostgresStore) GetCustomTable(ctx context.Context, id string) (*models.CustomTable, error) {
	row := s.pool.QueryRow(ctx, `SELECT t.id, t.name, t.description, t.folder, t.company_id, t.columns, t.acl, t.created_by, t.created_at, t.updated_at, (SELECT COUNT(*) FROM custom_rows r WHERE r.table_id = t.id) FROM custom_tables t WHERE t.id = $1`, id)
	t, err := scanCustomTable(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return t, err
}

func (s *PostgresStore) CreateCustomTable(ctx context.Context, t *models.CustomTable) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO custom_tables (id, name, description, folder, company_id, columns, acl, created_by, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
		t.ID, t.Name, t.Description, t.Folder, t.CompanyID, mustJSON(t.Columns), mustJSON(t.ACL), t.CreatedBy, t.CreatedAt, t.UpdatedAt)
	return err
}

func (s *PostgresStore) UpdateCustomTable(ctx context.Context, t *models.CustomTable) error {
	_, err := s.pool.Exec(ctx, `UPDATE custom_tables SET name=$2, description=$3, folder=$4, company_id=$5, columns=$6, acl=$7, updated_at=$8 WHERE id=$1`,
		t.ID, t.Name, t.Description, t.Folder, t.CompanyID, mustJSON(t.Columns), mustJSON(t.ACL), t.UpdatedAt)
	return err
}

func (s *PostgresStore) DeleteCustomTable(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM custom_tables WHERE id = $1`, id)
	return err
}

func (s *PostgresStore) ListCustomRows(ctx context.Context, tableID string) ([]models.CustomRow, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, table_id, data, created_by, created_at, updated_at FROM custom_rows WHERE table_id = $1 ORDER BY created_at ASC`, tableID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.CustomRow{}
	for rows.Next() {
		var r models.CustomRow
		var dataB []byte
		if err := rows.Scan(&r.ID, &r.TableID, &dataB, &r.CreatedBy, &r.CreatedAt, &r.UpdatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(dataB, &r.Data)
		if r.Data == nil {
			r.Data = map[string]any{}
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *PostgresStore) CreateCustomRow(ctx context.Context, r *models.CustomRow) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO custom_rows (id, table_id, data, created_by, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6)`,
		r.ID, r.TableID, mustJSON(r.Data), r.CreatedBy, r.CreatedAt, r.UpdatedAt)
	return err
}

func (s *PostgresStore) UpdateCustomRow(ctx context.Context, r *models.CustomRow) error {
	_, err := s.pool.Exec(ctx, `UPDATE custom_rows SET data=$3, updated_at=$4 WHERE id=$1 AND table_id=$2`,
		r.ID, r.TableID, mustJSON(r.Data), r.UpdatedAt)
	return err
}

func (s *PostgresStore) DeleteCustomRow(ctx context.Context, tableID, rowID string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM custom_rows WHERE id = $1 AND table_id = $2`, rowID, tableID)
	return err
}

func scanOfficeDoc(row pgx.Row) (*models.OfficeDoc, error) {
	var d models.OfficeDoc
	var aclB, contentB []byte
	err := row.Scan(&d.ID, &d.Kind, &d.Title, &d.Folder, &d.CompanyID, &contentB, &aclB, &d.CreatedBy, &d.CreatedAt, &d.UpdatedAt)
	if err != nil {
		return nil, err
	}
	d.Content = json.RawMessage(contentB)
	_ = json.Unmarshal(aclB, &d.ACL)
	return &d, nil
}

func (s *PostgresStore) ListOfficeDocs(ctx context.Context, kind string) ([]models.OfficeDoc, error) {
	var rows pgx.Rows
	var err error
	if kind != "" {
		rows, err = s.pool.Query(ctx, `SELECT id, kind, title, folder, company_id, content, acl, created_by, created_at, updated_at FROM office_docs WHERE kind = $1 ORDER BY updated_at DESC`, kind)
	} else {
		rows, err = s.pool.Query(ctx, `SELECT id, kind, title, folder, company_id, content, acl, created_by, created_at, updated_at FROM office_docs ORDER BY updated_at DESC`)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.OfficeDoc{}
	for rows.Next() {
		d, err := scanOfficeDoc(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *d)
	}
	return out, rows.Err()
}

func (s *PostgresStore) GetOfficeDoc(ctx context.Context, id string) (*models.OfficeDoc, error) {
	row := s.pool.QueryRow(ctx, `SELECT id, kind, title, folder, company_id, content, acl, created_by, created_at, updated_at FROM office_docs WHERE id = $1`, id)
	d, err := scanOfficeDoc(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return d, err
}

func (s *PostgresStore) CreateOfficeDoc(ctx context.Context, d *models.OfficeDoc) error {
	content := d.Content
	if len(content) == 0 {
		content = json.RawMessage(`{}`)
	}
	_, err := s.pool.Exec(ctx, `INSERT INTO office_docs (id, kind, title, folder, company_id, content, acl, created_by, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
		d.ID, d.Kind, d.Title, d.Folder, d.CompanyID, []byte(content), mustJSON(d.ACL), d.CreatedBy, d.CreatedAt, d.UpdatedAt)
	return err
}

func (s *PostgresStore) UpdateOfficeDoc(ctx context.Context, d *models.OfficeDoc) error {
	content := d.Content
	if len(content) == 0 {
		content = json.RawMessage(`{}`)
	}
	_, err := s.pool.Exec(ctx, `UPDATE office_docs SET title=$2, folder=$3, company_id=$4, content=$5, acl=$6, updated_at=$7 WHERE id=$1`,
		d.ID, d.Title, d.Folder, d.CompanyID, []byte(content), mustJSON(d.ACL), d.UpdatedAt)
	return err
}

func (s *PostgresStore) DeleteOfficeDoc(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM office_docs WHERE id = $1`, id)
	return err
}

func scanPortalFile(row pgx.Row) (*models.PortalFile, error) {
	var f models.PortalFile
	var aclB []byte
	err := row.Scan(&f.ID, &f.OriginalName, &f.MimeType, &f.OriginalSize, &f.CompressedSize, &f.CompressionRatio, &f.SHA256, &f.StorageBackend, &f.StorageKey, &f.CompanyID, &f.DealID, &f.Folder, &aclB, &f.UploadedBy, &f.CreatedAt)
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(aclB, &f.ACL)
	return &f, nil
}

func (s *PostgresStore) ListPortalFiles(ctx context.Context) ([]models.PortalFile, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, original_name, mime_type, original_size, compressed_size, compression_ratio, sha256, storage_backend, storage_key, company_id, deal_id, folder, acl, uploaded_by, created_at FROM portal_files ORDER BY created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.PortalFile{}
	for rows.Next() {
		f, err := scanPortalFile(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *f)
	}
	return out, rows.Err()
}

func (s *PostgresStore) GetPortalFile(ctx context.Context, id string) (*models.PortalFile, error) {
	row := s.pool.QueryRow(ctx, `SELECT id, original_name, mime_type, original_size, compressed_size, compression_ratio, sha256, storage_backend, storage_key, company_id, deal_id, folder, acl, uploaded_by, created_at FROM portal_files WHERE id = $1`, id)
	f, err := scanPortalFile(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return f, err
}

func (s *PostgresStore) CreatePortalFile(ctx context.Context, f *models.PortalFile, zipData []byte) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	_, err = tx.Exec(ctx, `INSERT INTO portal_files (id, original_name, mime_type, original_size, compressed_size, compression_ratio, sha256, storage_backend, storage_key, company_id, deal_id, folder, acl, uploaded_by, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
		f.ID, f.OriginalName, f.MimeType, f.OriginalSize, f.CompressedSize, f.CompressionRatio, f.SHA256, f.StorageBackend, f.StorageKey, f.CompanyID, f.DealID, f.Folder, mustJSON(f.ACL), f.UploadedBy, f.CreatedAt)
	if err != nil {
		return err
	}
	if f.StorageBackend == "postgres" && len(zipData) > 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO portal_file_blobs (file_id, zip_data) VALUES ($1, $2)`, f.ID, zipData); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func (s *PostgresStore) GetPortalFileBlob(ctx context.Context, id string) ([]byte, error) {
	var data []byte
	err := s.pool.QueryRow(ctx, `SELECT zip_data FROM portal_file_blobs WHERE file_id = $1`, id).Scan(&data)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return data, err
}

func (s *PostgresStore) DeletePortalFile(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM portal_files WHERE id = $1`, id)
	return err
}

func (s *PostgresStore) AddAuditLog(ctx context.Context, l *models.AuditLog) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO audit_logs (id, actor_id, actor_username, action, resource, resource_id, ip, detail, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		l.ID, l.ActorID, l.ActorUsername, l.Action, l.Resource, l.ResourceID, l.IP, l.Detail, l.CreatedAt)
	return err
}

func (s *PostgresStore) ListAuditLogs(ctx context.Context, limit int) ([]models.AuditLog, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	rows, err := s.pool.Query(ctx, `SELECT id, actor_id, actor_username, action, resource, resource_id, ip, detail, created_at FROM audit_logs ORDER BY created_at DESC LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.AuditLog{}
	for rows.Next() {
		var l models.AuditLog
		if err := rows.Scan(&l.ID, &l.ActorID, &l.ActorUsername, &l.Action, &l.Resource, &l.ResourceID, &l.IP, &l.Detail, &l.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

func scanPaymentNotification(row pgx.Row) (*models.PaymentNotification, error) {
	var n models.PaymentNotification
	var readB []byte
	err := row.Scan(
		&n.ID, &n.DealID, &n.CompanyID, &n.CycleMonth, &n.DueDate, &n.PaymentDay,
		&n.BusinessName, &n.SalespersonID, &n.SalespersonName,
		&n.IncomingAmount, &n.CommissionAmount, &n.ExpenseAmount, &n.NetManagerAmount,
		&n.Status, &readB, &n.PaidBy, &n.PaidAt, &n.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	_ = json.Unmarshal(readB, &n.ReadBy)
	if n.ReadBy == nil {
		n.ReadBy = []string{}
	}
	return &n, nil
}

func (s *PostgresStore) ListPaymentNotifications(ctx context.Context) ([]models.PaymentNotification, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, deal_id, company_id, cycle_month, due_date, payment_day, business_name, salesperson_id, salesperson_name, incoming_amount, commission_amount, expense_amount, net_manager_amount, status, read_by, paid_by, paid_at, created_at FROM payment_notifications ORDER BY due_date ASC, created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.PaymentNotification{}
	for rows.Next() {
		n, err := scanPaymentNotification(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *n)
	}
	return out, rows.Err()
}

func (s *PostgresStore) GetPaymentNotification(ctx context.Context, id string) (*models.PaymentNotification, error) {
	row := s.pool.QueryRow(ctx, `SELECT id, deal_id, company_id, cycle_month, due_date, payment_day, business_name, salesperson_id, salesperson_name, incoming_amount, commission_amount, expense_amount, net_manager_amount, status, read_by, paid_by, paid_at, created_at FROM payment_notifications WHERE id = $1`, id)
	n, err := scanPaymentNotification(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return n, err
}

func (s *PostgresStore) UpsertPaymentNotification(ctx context.Context, n *models.PaymentNotification) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO payment_notifications (id, deal_id, company_id, cycle_month, due_date, payment_day, business_name, salesperson_id, salesperson_name, incoming_amount, commission_amount, expense_amount, net_manager_amount, status, read_by, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
		ON CONFLICT (deal_id, cycle_month) DO UPDATE SET
			company_id = EXCLUDED.company_id,
			due_date = EXCLUDED.due_date,
			payment_day = EXCLUDED.payment_day,
			business_name = EXCLUDED.business_name,
			salesperson_id = EXCLUDED.salesperson_id,
			salesperson_name = EXCLUDED.salesperson_name,
			incoming_amount = EXCLUDED.incoming_amount,
			commission_amount = EXCLUDED.commission_amount,
			expense_amount = EXCLUDED.expense_amount,
			net_manager_amount = EXCLUDED.net_manager_amount,
			status = CASE WHEN payment_notifications.status = 'paid' THEN 'paid' ELSE EXCLUDED.status END`,
		n.ID, n.DealID, n.CompanyID, n.CycleMonth, n.DueDate, n.PaymentDay,
		n.BusinessName, n.SalespersonID, n.SalespersonName,
		n.IncomingAmount, n.CommissionAmount, n.ExpenseAmount, n.NetManagerAmount,
		n.Status, mustJSON(n.ReadBy), n.CreatedAt,
	)
	return err
}

func (s *PostgresStore) MarkNotificationRead(ctx context.Context, id, userID string) error {
	n, err := s.GetPaymentNotification(ctx, id)
	if err != nil || n == nil {
		return err
	}
	for _, uid := range n.ReadBy {
		if uid == userID {
			return nil
		}
	}
	n.ReadBy = append(n.ReadBy, userID)
	_, err = s.pool.Exec(ctx, `UPDATE payment_notifications SET read_by = $2 WHERE id = $1`, id, mustJSON(n.ReadBy))
	return err
}

func (s *PostgresStore) MarkNotificationPaid(ctx context.Context, id, actorID string, paidAt time.Time) error {
	_, err := s.pool.Exec(ctx, `UPDATE payment_notifications SET status = 'paid', paid_by = $2, paid_at = $3 WHERE id = $1`, id, actorID, paidAt)
	return err
}