import type { Company, Group, Permissions, Role, User } from '../types/crm'
import type { NavTab } from '../components/Layout'

export const EMPTY_PERMS: Permissions = {
  canManageUsers: false,
  canManageGroups: false,
  canViewReports: false,
  canViewFinancials: false,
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
    desc: 'Yetkili tabloları sadece görür, kendi görevlerini tamamlar. Tablo/görev/belge açamaz, ₺/grafik göremez.',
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
    desc: 'Yetkili tablolarda satır değiştirir, anlaşma iş bilgilerini (₺ tutarsız) ve paylaşılan belgeleri görür. Tablo/görev açamaz.',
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
    desc: 'Maliyet, finans tutarları, grafik/raporlar, Excel/Word/Sunum ve tablolar tam yetkili; personel veya görev dağıtamaz.',
    role: 'accountant',
    perms: {
      ...EMPTY_PERMS,
      canViewReports: true,
      canViewFinancials: true,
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
    label: 'Müdür (Şirket Yönetimi)',
    desc: 'Yalnızca bağlı olduğu şirkette/ortaklıkta eleman & muhasebeci ekleme, klasman, tablo, görev, iş bağlama ve finans yönetimi.',
    role: 'manager',
    perms: {
      canManageUsers: true,
      canManageGroups: true,
      canViewReports: true,
      canViewFinancials: true,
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

// Mirrors Go models.EnforceRoleCeiling: defines which permissions are hard-forbidden for a role.
const EMPLOYEE_LOCKED: (keyof Permissions)[] = [
  'canManageUsers',
  'canManageGroups',
  'canViewReports',
  'canViewFinancials',
  'canManageDeals',
  'canViewCosts',
  'canManageCosts',
  'canManageTasks',
  'canCreateTables',
  'canCreateDocs',
]

const ACCOUNTANT_LOCKED: (keyof Permissions)[] = [
  'canManageUsers',
  'canManageGroups',
  'canManageDeals',
  'canManageTasks',
]

export function isPermAllowedForRole(role: Role, key: keyof Permissions): boolean {
  if (role === 'employee') return !EMPLOYEE_LOCKED.includes(key)
  if (role === 'accountant') return !ACCOUNTANT_LOCKED.includes(key)
  return true
}

export function enforceClientRoleCeiling(role: Role, p: Permissions): Permissions {
  if (role === 'admin') return { ...PERM_PRESETS.manager.perms }
  const out = { ...p }
  if (role === 'employee') {
    for (const k of EMPLOYEE_LOCKED) out[k] = false
  } else if (role === 'accountant') {
    for (const k of ACCOUNTANT_LOCKED) out[k] = false
  }
  return out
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

export const canSeeFinancials = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewFinancials)
export const canSeeDeals = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewDeals || u?.permissions.canManageDeals)
export const canSeeCosts = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewCosts || u?.permissions.canManageCosts)
export const canSeeTasks = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewTasks || u?.permissions.canUpdateOwnTasks || u?.permissions.canManageTasks)
export const canSeeTables = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewTables || u?.permissions.canEditTables || u?.permissions.canCreateTables)
export const canSeeDocs = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewDocs || u?.permissions.canEditDocs || u?.permissions.canCreateDocs)
export const canSeeFiles = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewFiles || u?.permissions.canManageFiles)
export const canSeeReports = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewReports && u?.permissions.canViewFinancials)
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

export function summarizeAccess(
  role: Role,
  employmentType: 'company' | 'shared',
  companyIds: string[],
  groupIds: string[],
  perms: Permissions,
  companies: Company[],
  groups: Group[]
) {
  const eff = enforceClientRoleCeiling(role, perms)
  const compMap = Object.fromEntries(companies.map((c) => [c.id, c.name]))
  const grpMap = Object.fromEntries(groups.map((g) => [g.id, g.name]))

  const companyScope =
    role === 'admin'
      ? 'Tüm Şirketler & Ortaklıklar (Tam Kapsam)'
      : companyIds.length === 0
      ? 'Şirket seçilmedi!'
      : employmentType === 'shared'
      ? `Ortak Çalışan: ${companyIds.map((id) => compMap[id] || id).join(' + ')}`
      : `Yalnızca: ${companyIds.map((id) => compMap[id] || id).join(', ')}`

  const canDo: string[] = ['Genel Bakış']
  const blocked: string[] = []

  if (role === 'admin' || eff.canCreateTables) canDo.push('Tablo Oluştur & Yönet')
  else if (eff.canEditTables) { canDo.push('Yetkili Tabloda Satır Değiştir'); blocked.push('Yeni Tablo Oluşturma') }
  else if (eff.canViewTables) { canDo.push('Yetkili Tabloları Sadece Gör'); blocked.push('Tablo Oluşturma & Düzenleme') }
  else blocked.push('Dinamik Tablolar')

  if (role === 'admin' || eff.canManageTasks) canDo.push('Görev Oluştur & Ata')
  else if (eff.canUpdateOwnTasks) { canDo.push('Kendi Görevini Tamamla'); blocked.push('Yeni Görev Ekleme') }
  else blocked.push('Görevler')

  if (role === 'admin' || eff.canManageCosts) canDo.push('Maliyet Tablosu Yönet')
  else if (eff.canViewCosts) canDo.push('Maliyet Gör')
  else blocked.push('Maliyet Tablosu')

  if (role === 'admin' || eff.canViewFinancials) canDo.push('₺ Gelir / Tutarlar')
  else blocked.push('₺ Gelir / Anlaşma Tutarları')

  if (role === 'admin' || (eff.canViewReports && eff.canViewFinancials)) canDo.push('Fiyat & Gelir Grafikleri')
  else blocked.push('Fiyat & Gelir Grafikleri')

  if (role === 'admin' || eff.canManageDeals) canDo.push('İş Bağla & Anlaşma Yönet')
  else if (eff.canViewDeals) canDo.push(eff.canViewFinancials ? 'Anlaşmaları Gör' : 'Anlaşmaları Gör (₺ Gizli)')
  else blocked.push('Anlaşmalar')

  if (role === 'admin' || eff.canCreateDocs) canDo.push('Excel/Word/Sunum Oluştur')
  else if (eff.canEditDocs) { canDo.push('Paylaşılan Belge Düzenle'); blocked.push('Yeni Belge Oluşturma') }
  else if (eff.canViewDocs) { canDo.push('Paylaşılan Belge Sadece Gör'); blocked.push('Belge Oluşturma') }
  else blocked.push('Ofis Stüdyosu')

  if (role === 'admin' || eff.canManageFiles) canDo.push('Dosya Yükle & Portal')
  else if (eff.canViewFiles) canDo.push('Dosya Portalı (İndir/Gör)')
  else blocked.push('Dosya Portalı')

  if (role === 'admin' || eff.canManageUsers || eff.canManageGroups) canDo.push('Klasman / Personel Yönetimi')
  else blocked.push('Yönetim & Yetkiler')

  const groupNames = groupIds.map((id) => grpMap[id]).filter(Boolean)
  return { companyScope, groupNames, canDo, blocked }
}