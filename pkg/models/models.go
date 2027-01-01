package models

import (
	"encoding/json"
	"time"
)

type Role string

const (
	RoleAdmin            Role = "admin"
	RoleManager          Role = "manager"
	RoleAssistantManager Role = "assistant_manager"
	RoleAccountant       Role = "accountant"
	RoleEmployee         Role = "employee"
)

// Permissions implements a strict module-level CRUD matrix (inspired by EspoCRM / Frappe CRM).
// Employees default to least-privilege: they CANNOT create tables, tasks, or office docs unless explicitly granted.
type Permissions struct {
	// Organization & Financial Visibility (Field-Level Security)
	CanManageUsers    bool `json:"canManageUsers"`
	CanManageGroups   bool `json:"canManageGroups"`
	CanViewReports    bool `json:"canViewReports"`
	CanViewFinancials bool `json:"canViewFinancials"` // Revenue, contract amounts, profit/margin figures (FLS)

	// Deals & Commissions (İş Bağlama, Portföy Gönderimi & Komisyon)
	CanViewDeals         bool `json:"canViewDeals"`
	CanSubmitDeals       bool `json:"canSubmitDeals"`       // Satış elemanı müşteri portföyü & sözleşme gönderir (müdür onayına)
	CanManageDeals       bool `json:"canManageDeals"`
	CanViewCommissions   bool `json:"canViewCommissions"`   // Şirket geneli komisyon oranları & tutarları (Muhasebeci/Müdür/Admin)
	CanManageCommissions bool `json:"canManageCommissions"` // Komisyon % ayarlama, onaylama, müdür payı dağıtımı (Müdür/Admin; izinle devredilebilir)

	// Costs (Maliyet Tablosu)
	CanViewCosts   bool `json:"canViewCosts"`
	CanManageCosts bool `json:"canManageCosts"`

	// Tasks (Görev Tablosu)
	CanViewTasks      bool `json:"canViewTasks"`
	CanUpdateOwnTasks bool `json:"canUpdateOwnTasks"` // update status of assigned / klasman tasks
	CanManageTasks    bool `json:"canManageTasks"`    // create, assign, edit all, delete tasks

	// Dynamic Access-Style Tables
	CanViewTables   bool `json:"canViewTables"`
	CanEditTables   bool `json:"canEditTables"`   // add/edit rows in ACL-granted tables (NOT create/delete table)
	CanCreateTables bool `json:"canCreateTables"` // create/alter/delete tables (Admin, Manager, Accountant only)

	// Office Suite (Excel / Word / Slides)
	CanViewDocs   bool `json:"canViewDocs"`
	CanEditDocs   bool `json:"canEditDocs"`   // edit ACL-granted documents
	CanCreateDocs bool `json:"canCreateDocs"` // create/delete documents (Admin, Manager, Accountant only)

	// File Portal
	CanViewFiles   bool `json:"canViewFiles"`
	CanManageFiles bool `json:"canManageFiles"` // upload/delete portal files
}

func DefaultPermissions(role Role) Permissions {
	switch role {
	case RoleAdmin, RoleManager:
		return Permissions{
			CanManageUsers: true, CanManageGroups: true, CanViewReports: true, CanViewFinancials: true,
			CanViewDeals: true, CanSubmitDeals: true, CanManageDeals: true,
			CanViewCommissions: true, CanManageCommissions: true,
			CanViewCosts: true, CanManageCosts: true,
			CanViewTasks: true, CanUpdateOwnTasks: true, CanManageTasks: true,
			CanViewTables: true, CanEditTables: true, CanCreateTables: true,
			CanViewDocs: true, CanEditDocs: true, CanCreateDocs: true,
			CanViewFiles: true, CanManageFiles: true,
		}
	case RoleAssistantManager:
		// Operational deputy: leads Klasman teams, tasks, tables, deals, docs, portal files.
		// Separation of duties: cannot manage user accounts/passwords or modify company cost ledger;
		// financial amounts and commission configuration default off (delegatable by Manager/Admin).
		return Permissions{
			CanManageGroups:   true,
			CanViewDeals:      true, CanSubmitDeals: true, CanManageDeals: true,
			CanViewTasks:      true, CanUpdateOwnTasks: true, CanManageTasks: true,
			CanViewTables:     true, CanEditTables: true, CanCreateTables: true,
			CanViewDocs:       true, CanEditDocs: true, CanCreateDocs: true,
			CanViewFiles:      true, CanManageFiles: true,
		}
	case RoleAccountant:
		return Permissions{
			CanViewReports: true, CanViewFinancials: true,
			CanViewDeals: true, CanViewCommissions: true,
			CanViewCosts: true, CanManageCosts: true,
			CanViewTasks: true, CanUpdateOwnTasks: true,
			CanViewTables: true, CanEditTables: true, CanCreateTables: true,
			CanViewDocs: true, CanEditDocs: true, CanCreateDocs: true,
			CanViewFiles: true, CanManageFiles: true,
		}
	default:
		// Strict least-privilege for Employees:
		// Sees assigned tasks (status update) and ACL-shared tables (view only).
		// Hard-blocked from creating tables/tasks/docs, viewing costs, financials, revenue charts, or managing users.
		return Permissions{
			CanViewTasks:      true,
			CanUpdateOwnTasks: true,
			CanViewTables:     true,
		}
	}
}

// EnforceRoleCeiling applies hard enterprise CRM security boundaries per role.
// Guarantees an Employee can NEVER create tables/tasks/docs or view company financials/costs/revenue charts,
// even for legacy DB records created before permission schema updates.
func EnforceRoleCeiling(role Role, p Permissions) Permissions {
	if role == RoleAdmin {
		return DefaultPermissions(RoleAdmin)
	}
	// Normalize implied view permissions first
	if p.CanManageDeals { p.CanViewDeals = true; p.CanSubmitDeals = true }
	if p.CanSubmitDeals { p.CanViewDeals = true }
	if p.CanManageCommissions { p.CanViewCommissions = true }
	if p.CanManageCosts { p.CanViewCosts = true }
	if p.CanManageTasks { p.CanViewTasks = true; p.CanUpdateOwnTasks = true }
	if p.CanUpdateOwnTasks { p.CanViewTasks = true }
	if p.CanCreateTables { p.CanViewTables = true; p.CanEditTables = true }
	if p.CanEditTables { p.CanViewTables = true }
	if p.CanCreateDocs { p.CanViewDocs = true; p.CanEditDocs = true }
	if p.CanEditDocs { p.CanViewDocs = true }
	if p.CanManageFiles { p.CanViewFiles = true }

	switch role {
	case RoleEmployee:
		// Hard ceiling: Employees NEVER create tables/tasks/docs, NEVER see company costs/financials/revenue charts,
		// NEVER view other employees' commissions or set commission rates, NEVER manage users/groups/deals.
		// Employees MAY hold CanSubmitDeals to submit their own customer portfolio + contract PDF to Managers.
		p.CanManageUsers = false
		p.CanManageGroups = false
		p.CanViewReports = false
		p.CanViewFinancials = false
		p.CanManageDeals = false
		p.CanViewCommissions = false
		p.CanManageCommissions = false
		p.CanViewCosts = false
		p.CanManageCosts = false
		p.CanManageTasks = false
		p.CanCreateTables = false
		p.CanCreateDocs = false
	case RoleAssistantManager:
		// Hard ceiling: Assistant Managers NEVER provision/delete users or edit company cost ledger (SoD)
		p.CanManageUsers = false
		p.CanManageCosts = false
	case RoleAccountant:
		// Hard ceiling: Accountants manage financials/costs/tables/docs/reports, NEVER manage users/groups/deals/tasks
		p.CanManageUsers = false
		p.CanManageGroups = false
		p.CanManageDeals = false
		p.CanManageTasks = false
	case RoleManager:
		// Managers operate within their assigned company/partnership scope
	}
	return p
}

// AccessRule controls granular visibility and edit rights per resource.
// Access level strings: "none", "view", "edit", "manage".
type AccessRule struct {
	Scope       string            `json:"scope"`                 // "all" | "company" | "partnership" | "restricted"
	CompanyIDs  []string          `json:"companyIds,omitempty"`
	RoleAccess  map[string]string `json:"roleAccess,omitempty"`  // "manager" | "employee" -> "view" | "edit" | "manage"
	GroupAccess map[string]string `json:"groupAccess,omitempty"` // groupId (klasman) -> "view" | "edit" | "manage"
	UserAccess  map[string]string `json:"userAccess,omitempty"`  // userId -> "view" | "edit" | "manage"
}

type WidgetConfig struct {
	ID      string `json:"id"`
	Visible bool   `json:"visible"`
}

type UserPreferences struct {
	Theme            string         `json:"theme"`            // "paper" | "graphite" | "obsidian"
	Accent           string         `json:"accent"`           // "ink" | "emerald" | "terracotta" | "cobalt" | "amber"
	Density          string         `json:"density"`          // "comfortable" | "compact"
	SidebarCollapsed bool           `json:"sidebarCollapsed"`
	ShowCharts       bool           `json:"showCharts"`
	DashboardWidgets []WidgetConfig `json:"dashboardWidgets"`
}

func DefaultPreferences() UserPreferences {
	return UserPreferences{
		Theme:            "paper",
		Accent:           "ink",
		Density:          "comfortable",
		SidebarCollapsed: false,
		ShowCharts:       true,
		DashboardWidgets: []WidgetConfig{
			{ID: "kpis", Visible: true},
			{ID: "charts", Visible: true},
			{ID: "deals", Visible: true},
			{ID: "tasks", Visible: true},
			{ID: "costs", Visible: true},
		},
	}
}

type Company struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Code        string    `json:"code"`
	Sector      string    `json:"sector"`
	TaxNo       string    `json:"taxNo"`
	Address     string    `json:"address"`
	Phone       string    `json:"phone"`
	Notes       string    `json:"notes"`
	IsActive    bool      `json:"isActive"`
	CreatedAt   time.Time `json:"createdAt"`
}

type Partnership struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	CompanyIDs  []string  `json:"companyIds"`
	Notes       string    `json:"notes"`
	CreatedBy   string    `json:"createdBy"`
	CreatedAt   time.Time `json:"createdAt"`
}

// Group represents a "Klasman" (e.g. Satış Grubu, Operasyon, Finans).
type Group struct {
	ID                 string      `json:"id"`
	Name               string      `json:"name"`
	Department         string      `json:"department"` // canonical department code (satis, yazilim, grafik, muhasebe, ...)
	CompanyID          string      `json:"companyId"`  // empty means shared across partnership
	Color              string      `json:"color"`
	Description        string      `json:"description"`
	DefaultPermissions Permissions `json:"defaultPermissions"`
	CreatedBy          string      `json:"createdBy"`
	CreatedAt          time.Time   `json:"createdAt"`
}

type User struct {
	ID             string          `json:"id"`
	Username       string          `json:"username"`
	PasswordHash   string          `json:"-"`
	DisplayName    string          `json:"displayName"`
	Title          string          `json:"title"`
	Department     string          `json:"department"` // canonical SQL department code
	Role           Role            `json:"role"`
	EmploymentType string          `json:"employmentType"` // "company" | "shared"
	CompanyIDs     []string        `json:"companyIds"`
	GroupIDs       []string        `json:"groupIds"`
	Permissions    Permissions     `json:"permissions"`
	Preferences    UserPreferences `json:"preferences"`
	IsActive       bool            `json:"isActive"`
	FailedAttempts int             `json:"failedAttempts"`
	LockedUntil    *time.Time      `json:"lockedUntil,omitempty"`
	TokenVersion   int             `json:"tokenVersion"`
	CreatedBy      string          `json:"createdBy"`
	CreatedAt      time.Time       `json:"createdAt"`
	LastLoginAt    *time.Time      `json:"lastLoginAt,omitempty"`
}

type ManagerSplit struct {
	UserID        string  `json:"userId"`
	DisplayName   string  `json:"displayName,omitempty"`
	SharePercent  float64 `json:"sharePercent"`
	TotalAmount   float64 `json:"totalAmount"`
	MonthlyAmount float64 `json:"monthlyAmount"`
}

type Deal struct {
	ID               string         `json:"id"`
	Folder           string         `json:"folder"`
	CompanyID        string         `json:"companyId"`
	PartnershipID    string         `json:"partnershipId,omitempty"`
	BusinessName     string         `json:"businessName"`
	Website          string         `json:"website"`
	Instagram        string         `json:"instagram"`
	ContactName      string         `json:"contactName"`
	ContactPhone     string         `json:"contactPhone"`
	ContactEmail     string         `json:"contactEmail"`
	Address          string         `json:"address"`
	DurationMonths   int            `json:"durationMonths"`
	DurationDays     int            `json:"durationDays"`
	StartAt          time.Time      `json:"startAt"`
	EndAt            time.Time      `json:"endAt"`
	ContractValue    float64        `json:"contractValue"`
	EstimatedCost    float64        `json:"estimatedCost"`
	Currency         string         `json:"currency"`
	Status           string         `json:"status"` // "active" | "draft" | "completed" | "cancelled"
	Notes            string         `json:"notes"`
	AssignedUserID   string         `json:"assignedUserId,omitempty"`
	ContractFileID   string         `json:"contractFileId,omitempty"`
	ContractFileName string         `json:"contractFileName,omitempty"`
	ApprovalStatus   string         `json:"approvalStatus"` // "approved" | "pending" | "rejected"
	ApprovedBy       string         `json:"approvedBy,omitempty"`
	ApprovedAt       *time.Time     `json:"approvedAt,omitempty"`
	SalespersonID    string         `json:"salespersonId,omitempty"`
	CommissionBase   string         `json:"commissionBase"` // "revenue" | "profit"
	BillingCycle     string         `json:"billingCycle"`   // "total" | "monthly"
	CommissionRate   float64        `json:"commissionRate"`
	CommissionMonths int            `json:"commissionMonths"`
	PaymentDay       int            `json:"paymentDay"` // Day of month (1..31) when monthly payment/commission is due
	ManagerSplits    []ManagerSplit `json:"managerSplits,omitempty"`
	ACL              AccessRule     `json:"acl"`
	CreatedBy        string         `json:"createdBy"`
	CreatedAt        time.Time      `json:"createdAt"`
	UpdatedAt        time.Time      `json:"updatedAt"`

	// Computed fields returned by API
	SalespersonName           string  `json:"salespersonName,omitempty"`
	RemainingDays             int     `json:"remainingDays"`
	RemainingHours            int     `json:"remainingHours"`
	ElapsedMonths             int     `json:"elapsedMonths"`
	RemainingMonths           int     `json:"remainingMonths"`
	ProgressPercent           float64 `json:"progressPercent"`
	ComputedStatus            string  `json:"computedStatus"`
	NextPaymentAt             *time.Time `json:"nextPaymentAt,omitempty"`
	DaysUntilPayment          int        `json:"daysUntilPayment"`
	MonthlyIncoming           float64    `json:"monthlyIncoming"`
	MonthlyExpense            float64    `json:"monthlyExpense"`
	EmployeeCommissionTotal   float64    `json:"employeeCommissionTotal"`
	EmployeeCommissionMonthly float64    `json:"employeeCommissionMonthly"`
	ManagerPoolTotal          float64    `json:"managerPoolTotal"`
	ManagerPoolMonthly        float64    `json:"managerPoolMonthly"`
	MyManagerSharePercent     float64 `json:"myManagerSharePercent,omitempty"`
	MyManagerShareTotal       float64 `json:"myManagerShareTotal,omitempty"`
	MyManagerShareMonthly     float64 `json:"myManagerShareMonthly,omitempty"`
	AccessLevel               string  `json:"accessLevel,omitempty"`
}

type CostItem struct {
	ID          string     `json:"id"`
	CompanyID   string     `json:"companyId"`
	DealID      string     `json:"dealId,omitempty"`
	Category    string     `json:"category"`
	Title       string     `json:"title"`
	UnitCost    float64    `json:"unitCost"`
	Quantity    float64    `json:"quantity"`
	Total       float64    `json:"total"`
	Currency    string     `json:"currency"`
	CostDate    string     `json:"costDate"` // YYYY-MM-DD
	Status      string     `json:"status"`   // "planned" | "pending" | "paid" | "cancelled"
	Notes       string     `json:"notes"`
	ACL         AccessRule `json:"acl"`
	CreatedBy   string     `json:"createdBy"`
	CreatedAt   time.Time  `json:"createdAt"`
	UpdatedAt   time.Time  `json:"updatedAt"`
	AccessLevel string     `json:"accessLevel,omitempty"`
}

type TaskItem struct {
	ID              string     `json:"id"`
	CompanyID       string     `json:"companyId"`
	DealID          string     `json:"dealId,omitempty"`
	Title           string     `json:"title"`
	Description     string     `json:"description"`
	AssignedUserID  string     `json:"assignedUserId,omitempty"`
	AssignedGroupID string     `json:"assignedGroupId,omitempty"`
	Priority        string     `json:"priority"` // "low" | "medium" | "high" | "urgent"
	Status          string     `json:"status"`   // "todo" | "in_progress" | "review" | "done"
	DueAt           string     `json:"dueAt,omitempty"`
	ACL             AccessRule `json:"acl"`
	CreatedBy       string     `json:"createdBy"`
	CreatedAt       time.Time  `json:"createdAt"`
	UpdatedAt       time.Time  `json:"updatedAt"`
	AccessLevel     string     `json:"accessLevel,omitempty"`
}

type TableColumn struct {
	Key      string   `json:"key"`
	Label    string   `json:"label"`
	Type     string   `json:"type"` // "text"|"number"|"currency"|"date"|"datetime"|"select"|"checkbox"|"phone"|"email"
	Options  []string `json:"options,omitempty"`
	Required bool     `json:"required,omitempty"`
	Width    int      `json:"width,omitempty"`
}

type CustomTable struct {
	ID          string        `json:"id"`
	Name        string        `json:"name"`
	Description string        `json:"description"`
	Folder      string        `json:"folder"`
	CompanyID   string        `json:"companyId"`
	Columns     []TableColumn `json:"columns"`
	ACL         AccessRule    `json:"acl"`
	RowCount    int           `json:"rowCount,omitempty"`
	CreatedBy   string        `json:"createdBy"`
	CreatedAt   time.Time     `json:"createdAt"`
	UpdatedAt   time.Time     `json:"updatedAt"`
	AccessLevel string        `json:"accessLevel,omitempty"`
}

type CustomRow struct {
	ID        string         `json:"id"`
	TableID   string         `json:"tableId"`
	Data      map[string]any `json:"data"`
	CreatedBy string         `json:"createdBy"`
	CreatedAt time.Time      `json:"createdAt"`
	UpdatedAt time.Time      `json:"updatedAt"`
}

type OfficeDoc struct {
	ID          string          `json:"id"`
	Kind        string          `json:"kind"` // "excel" | "word" | "slides"
	Title       string          `json:"title"`
	Folder      string          `json:"folder"`
	CompanyID   string          `json:"companyId"`
	Content     json.RawMessage `json:"content"`
	ACL         AccessRule      `json:"acl"`
	CreatedBy   string          `json:"createdBy"`
	CreatedAt   time.Time       `json:"createdAt"`
	UpdatedAt   time.Time       `json:"updatedAt"`
	AccessLevel string          `json:"accessLevel,omitempty"`
}

type PortalFile struct {
	ID               string     `json:"id"`
	OriginalName     string     `json:"originalName"`
	MimeType         string     `json:"mimeType"`
	OriginalSize     int64      `json:"originalSize"`
	CompressedSize   int64      `json:"compressedSize"`
	CompressionRatio float64    `json:"compressionRatio"`
	SHA256           string     `json:"sha256"`
	StorageBackend   string     `json:"storageBackend"` // "blob" | "postgres" | "local"
	StorageKey       string     `json:"storageKey"`
	CompanyID        string     `json:"companyId"`
	DealID           string     `json:"dealId,omitempty"`
	Folder           string     `json:"folder"`
	ACL              AccessRule `json:"acl"`
	UploadedBy       string     `json:"uploadedBy"`
	CreatedAt        time.Time  `json:"createdAt"`
	AccessLevel      string     `json:"accessLevel,omitempty"`
}

type AuditLog struct {
	ID            string    `json:"id"`
	ActorID       string    `json:"actorId"`
	ActorUsername string    `json:"actorUsername"`
	Action        string    `json:"action"`
	Resource      string    `json:"resource"`
	ResourceID    string    `json:"resourceId"`
	IP            string    `json:"ip"`
	Detail        string    `json:"detail"`
	CreatedAt     time.Time `json:"createdAt"`
}

// PaymentNotification represents an idempotent monthly payment/commission alert for a deal cycle.
type PaymentNotification struct {
	ID               string     `json:"id"`
	DealID           string     `json:"dealId"`
	CompanyID        string     `json:"companyId"`
	CycleMonth       string     `json:"cycleMonth"` // YYYY-MM
	DueDate          string     `json:"dueDate"`    // YYYY-MM-DD
	PaymentDay       int        `json:"paymentDay"` // 1..31
	BusinessName     string     `json:"businessName"`
	SalespersonID    string     `json:"salespersonId,omitempty"`
	SalespersonName  string     `json:"salespersonName,omitempty"`
	IncomingAmount   float64    `json:"incomingAmount"`   // Monthly incoming client payment
	CommissionAmount float64    `json:"commissionAmount"` // Monthly employee commission payout
	ExpenseAmount    float64    `json:"expenseAmount"`    // Monthly estimated cost/expense
	NetManagerAmount float64    `json:"netManagerAmount"` // Net remaining for manager pool
	Status           string     `json:"status"`           // "upcoming" | "due" | "paid"
	ReadBy           []string   `json:"readBy"`
	IsRead           bool       `json:"isRead"` // Computed per caller
	PaidBy           string     `json:"paidBy,omitempty"`
	PaidAt           *time.Time `json:"paidAt,omitempty"`
	CreatedAt        time.Time  `json:"createdAt"`
}