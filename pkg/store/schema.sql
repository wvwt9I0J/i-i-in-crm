CREATE TABLE IF NOT EXISTS companies (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT NOT NULL DEFAULT '',
    sector TEXT NOT NULL DEFAULT '',
    tax_no TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS partnerships (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    company_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    company_id TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#334155',
    description TEXT NOT NULL DEFAULT '',
    default_permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_groups_company_id ON groups(company_id);

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'employee',
    employment_type TEXT NOT NULL DEFAULT 'company',
    company_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    group_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
    preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_login_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

CREATE TABLE IF NOT EXISTS deals (
    id TEXT PRIMARY KEY,
    folder TEXT NOT NULL DEFAULT 'Genel',
    company_id TEXT NOT NULL DEFAULT '',
    partnership_id TEXT NOT NULL DEFAULT '',
    business_name TEXT NOT NULL,
    contact_name TEXT NOT NULL DEFAULT '',
    contact_phone TEXT NOT NULL DEFAULT '',
    contact_email TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    duration_months INTEGER NOT NULL DEFAULT 1,
    duration_days INTEGER NOT NULL DEFAULT 30,
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    contract_value NUMERIC(14,2) NOT NULL DEFAULT 0,
    estimated_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'TRY',
    status TEXT NOT NULL DEFAULT 'active',
    notes TEXT NOT NULL DEFAULT '',
    assigned_user_id TEXT NOT NULL DEFAULT '',
    acl JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_deals_company_id ON deals(company_id);
CREATE INDEX IF NOT EXISTS idx_deals_end_at ON deals(end_at);
CREATE INDEX IF NOT EXISTS idx_deals_folder ON deals(folder);

CREATE TABLE IF NOT EXISTS cost_items (
    id TEXT PRIMARY KEY,
    company_id TEXT NOT NULL DEFAULT '',
    deal_id TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Genel',
    title TEXT NOT NULL,
    unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
    quantity NUMERIC(14,2) NOT NULL DEFAULT 1,
    total NUMERIC(14,2) NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'TRY',
    cost_date TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'planned',
    notes TEXT NOT NULL DEFAULT '',
    acl JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cost_items_company_id ON cost_items(company_id);
CREATE INDEX IF NOT EXISTS idx_cost_items_deal_id ON cost_items(deal_id);

CREATE TABLE IF NOT EXISTS task_items (
    id TEXT PRIMARY KEY,
    company_id TEXT NOT NULL DEFAULT '',
    deal_id TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    assigned_user_id TEXT NOT NULL DEFAULT '',
    assigned_group_id TEXT NOT NULL DEFAULT '',
    priority TEXT NOT NULL DEFAULT 'medium',
    status TEXT NOT NULL DEFAULT 'todo',
    due_at TEXT NOT NULL DEFAULT '',
    acl JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_task_items_company_id ON task_items(company_id);
CREATE INDEX IF NOT EXISTS idx_task_items_status ON task_items(status);

CREATE TABLE IF NOT EXISTS custom_tables (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    folder TEXT NOT NULL DEFAULT 'Genel',
    company_id TEXT NOT NULL DEFAULT '',
    columns JSONB NOT NULL DEFAULT '[]'::jsonb,
    acl JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_custom_tables_company_id ON custom_tables(company_id);

CREATE TABLE IF NOT EXISTS custom_rows (
    id TEXT PRIMARY KEY,
    table_id TEXT NOT NULL REFERENCES custom_tables(id) ON DELETE CASCADE,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_custom_rows_table_id ON custom_rows(table_id);

CREATE TABLE IF NOT EXISTS office_docs (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    folder TEXT NOT NULL DEFAULT 'Genel',
    company_id TEXT NOT NULL DEFAULT '',
    content JSONB NOT NULL DEFAULT '{}'::jsonb,
    acl JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_office_docs_kind ON office_docs(kind);
CREATE INDEX IF NOT EXISTS idx_office_docs_company_id ON office_docs(company_id);

CREATE TABLE IF NOT EXISTS portal_files (
    id TEXT PRIMARY KEY,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    original_size BIGINT NOT NULL DEFAULT 0,
    compressed_size BIGINT NOT NULL DEFAULT 0,
    compression_ratio DOUBLE PRECISION NOT NULL DEFAULT 0,
    sha256 TEXT NOT NULL DEFAULT '',
    storage_backend TEXT NOT NULL DEFAULT 'postgres',
    storage_key TEXT NOT NULL DEFAULT '',
    company_id TEXT NOT NULL DEFAULT '',
    deal_id TEXT NOT NULL DEFAULT '',
    folder TEXT NOT NULL DEFAULT 'Genel',
    acl JSONB NOT NULL DEFAULT '{}'::jsonb,
    uploaded_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_portal_files_company_id ON portal_files(company_id);
CREATE INDEX IF NOT EXISTS idx_portal_files_deal_id ON portal_files(deal_id);

CREATE TABLE IF NOT EXISTS portal_file_blobs (
    file_id TEXT PRIMARY KEY REFERENCES portal_files(id) ON DELETE CASCADE,
    zip_data BYTEA NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL DEFAULT '',
    actor_username TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    resource TEXT NOT NULL,
    resource_id TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);

-- Hardened Auth Migrations (idempotent for existing Neon Postgres databases)
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username));

CREATE TABLE IF NOT EXISTS auth_rate_limits (
    bucket_key TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    window_start TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Normalized Department & Job Title Catalog Migrations (idempotent)
ALTER TABLE users ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_users_department ON users(department);
ALTER TABLE groups ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_groups_department ON groups(department);

-- Sales Portfolio, Contract Portal Link, Commission & Manager Profit Split Migrations (idempotent)
ALTER TABLE deals ADD COLUMN IF NOT EXISTS website TEXT NOT NULL DEFAULT '';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS instagram TEXT NOT NULL DEFAULT '';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS contract_file_id TEXT NOT NULL DEFAULT '';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS contract_file_name TEXT NOT NULL DEFAULT '';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS approved_by TEXT NOT NULL DEFAULT '';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS salesperson_id TEXT NOT NULL DEFAULT '';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS commission_base TEXT NOT NULL DEFAULT 'revenue';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS billing_cycle TEXT NOT NULL DEFAULT 'total';
ALTER TABLE deals ADD COLUMN IF NOT EXISTS commission_rate NUMERIC(6,2) NOT NULL DEFAULT 0;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS commission_months INTEGER NOT NULL DEFAULT 0;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS manager_splits JSONB NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS idx_deals_salesperson_id ON deals(salesperson_id);
CREATE INDEX IF NOT EXISTS idx_deals_approval_status ON deals(approval_status);

-- Monthly Payment Day & Automated Accounting/Commission Notifications (idempotent)
ALTER TABLE deals ADD COLUMN IF NOT EXISTS payment_day INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS payment_notifications (
    id TEXT PRIMARY KEY,
    deal_id TEXT NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
    company_id TEXT NOT NULL DEFAULT '',
    cycle_month TEXT NOT NULL,
    due_date TEXT NOT NULL,
    payment_day INTEGER NOT NULL DEFAULT 1,
    business_name TEXT NOT NULL DEFAULT '',
    salesperson_id TEXT NOT NULL DEFAULT '',
    salesperson_name TEXT NOT NULL DEFAULT '',
    incoming_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    commission_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    expense_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    net_manager_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'upcoming',
    read_by JSONB NOT NULL DEFAULT '[]'::jsonb,
    paid_by TEXT NOT NULL DEFAULT '',
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(deal_id, cycle_month)
);
CREATE INDEX IF NOT EXISTS idx_pay_notif_company_id ON payment_notifications(company_id);
CREATE INDEX IF NOT EXISTS idx_pay_notif_due_date ON payment_notifications(due_date);
CREATE INDEX IF NOT EXISTS idx_pay_notif_salesperson ON payment_notifications(salesperson_id);