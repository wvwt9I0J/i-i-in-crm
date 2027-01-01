export type Role = 'admin' | 'manager' | 'assistant_manager' | 'accountant' | 'employee'
export type AccessLevel = 'none' | 'view' | 'edit' | 'manage'

export interface Permissions {
  canManageUsers: boolean
  canManageGroups: boolean
  canViewReports: boolean
  canViewFinancials: boolean
  canViewDeals: boolean
  canSubmitDeals: boolean
  canManageDeals: boolean
  canViewCommissions: boolean
  canManageCommissions: boolean
  canViewCosts: boolean
  canManageCosts: boolean
  canViewTasks: boolean
  canUpdateOwnTasks: boolean
  canManageTasks: boolean
  canViewTables: boolean
  canEditTables: boolean
  canCreateTables: boolean
  canViewDocs: boolean
  canEditDocs: boolean
  canCreateDocs: boolean
  canViewFiles: boolean
  canManageFiles: boolean
}

export interface AccessRule {
  scope: 'all' | 'company' | 'partnership' | 'restricted'
  companyIds?: string[]
  roleAccess?: Record<string, AccessLevel>
  groupAccess?: Record<string, AccessLevel>
  userAccess?: Record<string, AccessLevel>
}

export interface WidgetConfig {
  id: string
  visible: boolean
}

export interface UserPreferences {
  theme: 'paper' | 'graphite' | 'obsidian'
  accent: 'ink' | 'emerald' | 'terracotta' | 'cobalt' | 'amber'
  density: 'comfortable' | 'compact'
  sidebarCollapsed: boolean
  showCharts: boolean
  dashboardWidgets: WidgetConfig[]
}

export interface User {
  id: string
  username: string
  displayName: string
  title: string
  department?: string
  role: Role
  employmentType: 'company' | 'shared'
  companyIds: string[]
  groupIds: string[]
  permissions: Permissions
  preferences: UserPreferences
  isActive: boolean
  failedAttempts?: number
  lockedUntil?: string
  tokenVersion?: number
  createdBy: string
  createdAt: string
  lastLoginAt?: string
}

export interface Company {
  id: string
  name: string
  code: string
  sector: string
  taxNo: string
  address: string
  phone: string
  notes: string
  isActive: boolean
  failedAttempts?: number
  lockedUntil?: string
  tokenVersion?: number
  createdAt: string
}

export interface Partnership {
  id: string
  name: string
  companyIds: string[]
  notes: string
  createdBy: string
  createdAt: string
}

export interface Group {
  id: string
  name: string
  department?: string
  companyId: string
  color: string
  description: string
  defaultPermissions: Permissions
  createdBy: string
  createdAt: string
}

export interface ManagerSplit {
  userId: string
  displayName?: string
  sharePercent: number
  totalAmount?: number
  monthlyAmount?: number
}

export interface CommissionPersonRollup {
  userId: string
  displayName: string
  dealCount: number
  totalAmount: number
  monthlyAmount: number
  activeMonthsMax: number
}

export interface CommissionSummary {
  scope: 'self' | 'portfolio' | 'company' | 'all'
  myDealsCount?: number
  myPendingCount?: number
  myApprovedCount?: number
  myRejectedCount?: number
  myApprovedVolume?: number
  myTotalCommission?: number
  myMonthlyCommission?: number
  monthlySeries?: { month: string; amount: number }[]
  visibleDealsCount?: number
  pendingApprovalsCount?: number
  approvedDealsCount?: number
  totalEmployeeCommissions?: number
  monthlyEmployeeCommissions?: number
  totalManagerPool?: number
  monthlyManagerPool?: number
  myManagerShareTotal?: number
  myManagerShareMonthly?: number
  byEmployee?: CommissionPersonRollup[]
  byManager?: CommissionPersonRollup[]
  deals?: Deal[]
}

export interface Deal {
  id: string
  folder: string
  companyId: string
  partnershipId?: string
  businessName: string
  website?: string
  instagram?: string
  contactName: string
  contactPhone: string
  contactEmail: string
  address: string
  durationMonths: number
  durationDays: number
  startAt: string
  endAt: string
  contractValue: number
  estimatedCost: number
  currency: string
  contractFileId?: string
  contractFileName?: string
  approvalStatus?: 'approved' | 'pending' | 'rejected'
  approvedBy?: string
  approvedAt?: string
  salespersonId?: string
  salespersonName?: string
  commissionBase?: 'revenue' | 'profit'
  billingCycle?: 'total' | 'monthly'
  commissionRate?: number
  commissionMonths?: number
  paymentDay?: number
  nextPaymentAt?: string
  daysUntilPayment?: number
  monthlyIncoming?: number
  monthlyExpense?: number
  managerSplits?: ManagerSplit[]
  elapsedMonths?: number
  remainingMonths?: number
  employeeCommissionTotal?: number
  employeeCommissionMonthly?: number
  managerPoolTotal?: number
  managerPoolMonthly?: number
  myManagerSharePercent?: number
  myManagerShareTotal?: number
  myManagerShareMonthly?: number
  status: string
  notes: string
  assignedUserId?: string
  acl: AccessRule
  createdBy: string
  createdAt: string
  updatedAt: string
  remainingDays: number
  remainingHours: number
  progressPercent: number
  computedStatus: string
  accessLevel?: AccessLevel
}

export interface CostItem {
  id: string
  companyId: string
  dealId?: string
  category: string
  title: string
  unitCost: number
  quantity: number
  total: number
  currency: string
  costDate: string
  status: string
  notes: string
  acl: AccessRule
  createdBy: string
  createdAt: string
  updatedAt: string
  accessLevel?: AccessLevel
}

export interface TaskItem {
  id: string
  companyId: string
  dealId?: string
  title: string
  description: string
  assignedUserId?: string
  assignedGroupId?: string
  priority: 'low' | 'medium' | 'high' | 'urgent'
  status: 'todo' | 'in_progress' | 'review' | 'done'
  dueAt?: string
  acl: AccessRule
  createdBy: string
  createdAt: string
  updatedAt: string
  accessLevel?: AccessLevel
}

export interface TableColumn {
  key: string
  label: string
  type: 'text' | 'number' | 'currency' | 'date' | 'datetime' | 'select' | 'checkbox' | 'phone' | 'email'
  options?: string[]
  required?: boolean
  width?: number
}

export interface CustomTable {
  id: string
  name: string
  description: string
  folder: string
  companyId: string
  columns: TableColumn[]
  acl: AccessRule
  rowCount?: number
  createdBy: string
  createdAt: string
  updatedAt: string
  accessLevel?: AccessLevel
}

export interface CustomRow {
  id: string
  tableId: string
  data: Record<string, unknown>
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface OfficeDoc {
  id: string
  kind: 'excel' | 'word' | 'slides'
  title: string
  folder: string
  companyId: string
  content: unknown
  acl: AccessRule
  createdBy: string
  createdAt: string
  updatedAt: string
  accessLevel?: AccessLevel
}

export interface PortalFile {
  id: string
  originalName: string
  mimeType: string
  originalSize: number
  compressedSize: number
  compressionRatio: number
  sha256: string
  storageBackend: string
  storageKey: string
  companyId: string
  dealId?: string
  folder: string
  acl: AccessRule
  uploadedBy: string
  createdAt: string
  accessLevel?: AccessLevel
}

export interface AuditLog {
  id: string
  actorId: string
  actorUsername: string
  action: string
  resource: string
  resourceId: string
  ip: string
  detail: string
  createdAt: string
}

export interface WorkspaceData {
  user: User
  companies: Company[]
  partnerships: Partnership[]
  groups: Group[]
  users: User[]
  backend: string
}

export interface AnalyticsData {
  summary: {
    totalRevenue: number
    totalCosts: number
    paidCosts: number
    estimatedDealCosts: number
    netProfit: number
    activeDeals: number
    expiringDeals: number
    expiredDeals: number
    portalOriginalBytes: number
    portalCompressedBytes: number
    portalSavedPercent: number
  }
  taskCounts: Record<string, number>
  costByCategory: Record<string, number>
  byCompany: Record<string, { revenue?: number; cost?: number; deals?: number }>
  byMonth: Record<string, { revenue?: number; cost?: number }>
}

export interface PaymentNotification {
  id: string
  dealId: string
  companyId: string
  cycleMonth: string
  dueDate: string
  paymentDay: number
  businessName: string
  salespersonId?: string
  salespersonName?: string
  incomingAmount: number
  commissionAmount: number
  expenseAmount: number
  netManagerAmount: number
  status: 'upcoming' | 'due' | 'paid'
  isRead: boolean
  paidBy?: string
  paidAt?: string
  createdAt: string
}

export interface NotificationsResponse {
  notifications: PaymentNotification[]
  unreadCount: number
  dueCount: number
  summary: {
    totalIncoming: number
    totalCommission: number
    totalExpense: number
    totalNetManager: number
  }
}