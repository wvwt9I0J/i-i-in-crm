import type { Permissions, Role, User } from '../types/crm'
import type { NavTab } from '../components/Layout'

export const EMPTY_PERMS: Permissions = {
  canManageUsers: false,
  canManageGroups: false,
  canViewReports: false,
  canViewDeals: false,
  canManageDeals: false,
  canViewCosts: false,
  canManageCosts: false,
  canViewTasks: false,
  canUpdateOwnTasks: false,
  canManageTasks: false,
  canViewTables: false,
  canEditTables: false,
  canCreateTables: false,
  canViewDocs: false,
  canEditDocs: false,
  canCreateDocs: false,
  canViewFiles: false,
  canManageFiles: false,
}

export const PERM_PRESETS: Record<string, { label: string; desc: string; role: Role; perms: Permissions }> = {
  employee_view: {
    label: 'Eleman (Sadece Gör)',
    desc: 'Yetkili tabloları sadece görür, kendisine atanan görevleri tamamlar. Tablo/görev/belge ekleyemez.',
    role: 'employee',
    perms: {
      ...EMPTY_PERMS,
      canViewTasks: true,
      canUpdateOwnTasks: true,
      canViewTables: true,
    },
  },
  employee_sales: {
    label: 'Satış / Saha Elemanı',
    desc: 'Yetkili tablolarda satır değiştirir, anlaşmaları ve belgeleri görür. Yeni tablo/görev oluşturamaz.',
    role: 'employee',
    perms: {
      ...EMPTY_PERMS,
      canViewDeals: true,
      canViewTasks: true,
      canUpdateOwnTasks: true,
      canViewTables: true,
      canEditTables: true,
      canViewDocs: true,
      canEditDocs: true,
      canViewFiles: true,
    },
  },
  accountant: {
    label: 'Muhasebeci',
    desc: 'Maliyet tablosu, Excel/Word/Sunum, dinamik tablolar, raporlar ve dosya portalı yetkili; personel yönetemez.',
    role: 'accountant',
    perms: {
      ...EMPTY_PERMS,
      canViewReports: true,
      canViewDeals: true,
      canViewCosts: true,
      canManageCosts: true,
      canViewTasks: true,
      canUpdateOwnTasks: true,
      canViewTables: true,
      canEditTables: true,
      canCreateTables: true,
      canViewDocs: true,
      canEditDocs: true,
      canCreateDocs: true,
      canViewFiles: true,
      canManageFiles: true,
    },
  },
  manager: {
    label: 'Müdür (Tam Operasyon)',
    desc: 'Şirketi / ortaklığı kapsamında eleman ekleme, klasman, tablo, görev, anlaşma, maliyet ve ofis yönetimi.',
    role: 'manager',
    perms: {
      canManageUsers: true,
      canManageGroups: true,
      canViewReports: true,
      canViewDeals: true,
      canManageDeals: true,
      canViewCosts: true,
      canManageCosts: true,
      canViewTasks: true,
      canUpdateOwnTasks: true,
      canManageTasks: true,
      canViewTables: true,
      canEditTables: true,
      canCreateTables: true,
      canViewDocs: true,
      canEditDocs: true,
      canCreateDocs: true,
      canViewFiles: true,
      canManageFiles: true,
    },
  },
}

export function roleLabel(role: Role): string {
  switch (role) {
    case 'admin': return 'Sistem Yöneticisi'
    case 'manager': return 'Müdür'
    case 'accountant': return 'Muhasebeci'
    default: return 'Eleman'
  }
}

export function isAdmin(u: User | null): boolean {
  return u?.role === 'admin'
}

export const canSeeDeals = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewDeals || u?.permissions.canManageDeals)
export const canSeeCosts = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewCosts || u?.permissions.canManageCosts)
export const canSeeTasks = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewTasks || u?.permissions.canUpdateOwnTasks || u?.permissions.canManageTasks)
export const canSeeTables = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewTables || u?.permissions.canEditTables || u?.permissions.canCreateTables)
export const canSeeDocs = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewDocs || u?.permissions.canEditDocs || u?.permissions.canCreateDocs)
export const canSeeFiles = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewFiles || u?.permissions.canManageFiles)
export const canSeeReports = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewReports)
export const canSeeAdmin = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canManageUsers || u?.permissions.canManageGroups)

export function canAccessTab(u: User | null, tab: NavTab): boolean {
  if (!u) return false
  switch (tab) {
    case 'dashboard': return true
    case 'deals': return canSeeDeals(u)
    case 'costs_tasks': return canSeeCosts(u) || canSeeTasks(u)
    case 'tables': return canSeeTables(u)
    case 'office': return canSeeDocs(u)
    case 'portal': return canSeeFiles(u)
    case 'admin': return canSeeAdmin(u)
  }
}