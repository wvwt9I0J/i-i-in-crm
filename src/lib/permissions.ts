import type { Company, Group, Permissions, Role, User } from '../types/crm'
import type { NavTab } from '../components/Layout'

export interface DepartmentDef {
  code: string
  label: string
  defaultGroupName: string
  color: string
}

export interface JobTitleDef {
  title: string
  role: Role
  department: string
  desc: string
  perms: Permissions
}

export const EMPTY_PERMS: Permissions = {
  canManageUsers: false,
  canManageGroups: false,
  canViewReports: false,
  canViewFinancials: false,
  canViewDeals: false,
  canSubmitDeals: false,
  canManageDeals: false,
  canViewCommissions: false,
  canManageCommissions: false,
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

const FULL_MANAGER_PERMS: Permissions = {
  canManageUsers: true,
  canManageGroups: true,
  canViewReports: true,
  canViewFinancials: true,
  canViewDeals: true,
  canSubmitDeals: true,
  canManageDeals: true,
  canViewCommissions: true,
  canManageCommissions: true,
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
}

const ASSISTANT_MANAGER_PERMS: Permissions = {
  ...EMPTY_PERMS,
  canManageGroups: true,
  canViewDeals: true,
  canSubmitDeals: true,
  canManageDeals: true,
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
}

const ACCOUNTANT_PERMS: Permissions = {
  ...EMPTY_PERMS,
  canViewReports: true,
  canViewFinancials: true,
  canViewDeals: true,
  canViewCommissions: true,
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
}

export const DEPARTMENTS: DepartmentDef[] = [
  { code: 'yonetim', label: 'Yönetim', defaultGroupName: 'Yönetim Grubu', color: '#1e293b' },
  { code: 'satis', label: 'Satış', defaultGroupName: 'Satış Grubu', color: '#0f766e' },
  { code: 'muhasebe', label: 'Muhasebe & Finans', defaultGroupName: 'Muhasebe Grubu', color: '#b45309' },
  { code: 'yazilim', label: 'Yazılım & Teknoloji', defaultGroupName: 'Yazılım Grubu', color: '#1d4ed8' },
  { code: 'grafik', label: 'Grafik & Tasarım', defaultGroupName: 'Grafik Grubu', color: '#7c3aed' },
  { code: 'pazarlama', label: 'Pazarlama & Sosyal Medya', defaultGroupName: 'Pazarlama Grubu', color: '#be185d' },
  { code: 'operasyon', label: 'Operasyon & Saha', defaultGroupName: 'Operasyon Grubu', color: '#047857' },
  { code: 'musteri_iliskileri', label: 'Müşteri İlişkileri', defaultGroupName: 'Müşteri İlişkileri Grubu', color: '#0369a1' },
  { code: 'teknik_destek', label: 'Teknik Destek', defaultGroupName: 'Teknik Destek Grubu', color: '#4338ca' },
  { code: 'idari', label: 'İdari İşler & İK', defaultGroupName: 'İdari İşler Grubu', color: '#475569' },
  { code: 'genel', label: 'Genel / Stajyer', defaultGroupName: 'Genel Grup', color: '#64748b' },
]

export const JOB_TITLES: JobTitleDef[] = [
  // Eleman (Employee — least privilege per department, hard-capped by EnforceRoleCeiling)
  {
    title: 'Satış Elemanı',
    role: 'employee',
    department: 'satis',
    desc: 'Bağladığı müşteri portföyü & sözleşmesini müdüre gönderir, yalnız kendi komisyonunu görür, yetkili tabloları düzenler.',
    perms: { ...EMPTY_PERMS, canViewDeals: true, canSubmitDeals: true, canViewTasks: true, canUpdateOwnTasks: true, canViewTables: true, canEditTables: true, canViewDocs: true, canViewFiles: true },
  },
  {
    title: 'Muhasebe Elemanı',
    role: 'employee',
    department: 'muhasebe',
    desc: 'Yetkili veri tablolarında ve paylaşılan Excel/Word belgelerinde giriş yapar; şirket kâr/maliyet defterini ve grafikleri göremez.',
    perms: { ...EMPTY_PERMS, canViewTasks: true, canUpdateOwnTasks: true, canViewTables: true, canEditTables: true, canViewDocs: true, canEditDocs: true, canViewFiles: true },
  },
  {
    title: 'Yazılım Elemanı',
    role: 'employee',
    department: 'yazilim',
    desc: 'Atanan görevleri, teknik tabloları, belgeleri ve portal dosyalarını görür/günceller; müşteri anlaşmaları ve finans kapalı.',
    perms: { ...EMPTY_PERMS, canViewTasks: true, canUpdateOwnTasks: true, canViewTables: true, canEditTables: true, canViewDocs: true, canEditDocs: true, canViewFiles: true },
  },
  {
    title: 'Grafik Tasarım Elemanı',
    role: 'employee',
    department: 'grafik',
    desc: 'Atanan tasarım görevlerini, sunum/belgeleri ve Portal tasarım dosyalarını kullanır; anlaşma ve finans kapalı.',
    perms: { ...EMPTY_PERMS, canViewTasks: true, canUpdateOwnTasks: true, canViewTables: true, canViewDocs: true, canEditDocs: true, canViewFiles: true },
  },
  {
    title: 'Pazarlama / Sosyal Medya Elemanı',
    role: 'employee',
    department: 'pazarlama',
    desc: 'Kampanya görevleri, içerik tabloları, belgeler ve Portal medya dosyaları açık; finans ve anlaşmalar kapalı.',
    perms: { ...EMPTY_PERMS, canViewTasks: true, canUpdateOwnTasks: true, canViewTables: true, canEditTables: true, canViewDocs: true, canEditDocs: true, canViewFiles: true },
  },
  {
    title: 'Müşteri Temsilcisi',
    role: 'employee',
    department: 'musteri_iliskileri',
    desc: 'Müşteri portföyü & sözleşmesi gönderir, yalnız kendi komisyonunu ve takip tablolarını görür.',
    perms: { ...EMPTY_PERMS, canViewDeals: true, canSubmitDeals: true, canViewTasks: true, canUpdateOwnTasks: true, canViewTables: true, canEditTables: true, canViewDocs: true, canViewFiles: true },
  },
  {
    title: 'Operasyon / Saha Elemanı',
    role: 'employee',
    department: 'operasyon',
    desc: 'Saha görevleri, operasyon tabloları ve portal dosyaları açık; anlaşma/finans kapalı.',
    perms: { ...EMPTY_PERMS, canViewTasks: true, canUpdateOwnTasks: true, canViewTables: true, canEditTables: true, canViewFiles: true },
  },
  {
    title: 'Teknik Destek Elemanı',
    role: 'employee',
    department: 'teknik_destek',
    desc: 'Destek görevleri, takip tabloları ve kılavuz belgeleri açık; anlaşma/finans kapalı.',
    perms: { ...EMPTY_PERMS, canViewTasks: true, canUpdateOwnTasks: true, canViewTables: true, canEditTables: true, canViewDocs: true, canViewFiles: true },
  },
  {
    title: 'İdari İşler / Sekreterya',
    role: 'employee',
    department: 'idari',
    desc: 'İdari görevler, tablolar, belgeler ve dosya arşivi açık; finans/maliyet kapalı.',
    perms: { ...EMPTY_PERMS, canViewTasks: true, canUpdateOwnTasks: true, canViewTables: true, canEditTables: true, canViewDocs: true, canEditDocs: true, canViewFiles: true },
  },
  {
    title: 'Stajyer',
    role: 'employee',
    department: 'genel',
    desc: 'En düşük yetki: yalnızca kendi görevlerini günceller ve yetkili tabloları salt okunur görür.',
    perms: { ...EMPTY_PERMS, canViewTasks: true, canUpdateOwnTasks: true, canViewTables: true },
  },

  // Muhasebeci (Accountant)
  { title: 'Baş Muhasebeci / Mali Müşavir', role: 'accountant', department: 'muhasebe', desc: 'Maliyet, finans ₺ tutarları, raporlar, Excel/Word ve dinamik tablolar tam yetkili.', perms: ACCOUNTANT_PERMS },
  { title: 'Ön Muhasebe Uzmanı', role: 'accountant', department: 'muhasebe', desc: 'Günlük maliyet, fatura tabloları ve finans raporları yönetimi.', perms: ACCOUNTANT_PERMS },
  { title: 'Finans ve Maliyet Uzmanı', role: 'accountant', department: 'muhasebe', desc: 'Maliyet analizi, gelir/gider grafikleri ve bütçe tabloları.', perms: ACCOUNTANT_PERMS },
  { title: 'Faturalama ve Cari Takip Uzmanı', role: 'accountant', department: 'muhasebe', desc: 'Anlaşma tutarları takibi, cari tablolar ve maliyet kayıtları.', perms: ACCOUNTANT_PERMS },

  // Müdür Yardımcısı (Assistant Manager)
  { title: 'Genel Müdür Yardımcısı', role: 'assistant_manager', department: 'yonetim', desc: 'Klasman, görev, tablo, anlaşma, ofis ve portal yönetimi; personel hesabı ve maliyet defteri kilitli.', perms: ASSISTANT_MANAGER_PERMS },
  { title: 'Satış Müdür Yardımcısı', role: 'assistant_manager', department: 'satis', desc: 'Satış grubunu, anlaşma takibini, görevleri ve satış tablolarını yönetir.', perms: ASSISTANT_MANAGER_PERMS },
  { title: 'Operasyon Müdür Yardımcısı', role: 'assistant_manager', department: 'operasyon', desc: 'Operasyon ekiplerini, görev dağılımını ve takip tablolarını yönetir.', perms: ASSISTANT_MANAGER_PERMS },
  { title: 'Yazılım / Teknik Müdür Yardımcısı', role: 'assistant_manager', department: 'yazilim', desc: 'Yazılım grubunu, sprint görevlerini, teknik tabloları ve belgeleri yönetir.', perms: ASSISTANT_MANAGER_PERMS },
  { title: 'Grafik / Kreatif Müdür Yardımcısı', role: 'assistant_manager', department: 'grafik', desc: 'Grafik ekibini, tasarım görevlerini, sunumları ve Portal dosyalarını yönetir.', perms: ASSISTANT_MANAGER_PERMS },
  { title: 'Pazarlama Müdür Yardımcısı', role: 'assistant_manager', department: 'pazarlama', desc: 'Pazarlama ekibini, kampanya görevlerini ve içerik tablolarını yönetir.', perms: ASSISTANT_MANAGER_PERMS },
  {
    title: 'Finans Müdür Yardımcısı',
    role: 'assistant_manager',
    department: 'muhasebe',
    desc: 'Ekip/tablo yönetimine ek olarak finans ve maliyet verilerini salt okunur görür (maliyet defterini değiştiremez).',
    perms: { ...ASSISTANT_MANAGER_PERMS, canViewCosts: true, canViewFinancials: true, canViewReports: true },
  },
  { title: 'İdari İşler Müdür Yardımcısı', role: 'assistant_manager', department: 'idari', desc: 'İdari birimi, klasmanları, belgeleri ve görev akışını yönetir.', perms: ASSISTANT_MANAGER_PERMS },

  // Müdür (Manager)
  { title: 'Genel Müdür', role: 'manager', department: 'yonetim', desc: 'Bağlı şirkette tam yönetim: personel, klasman, finans, maliyet, anlaşma, tablo ve grafikler.', perms: FULL_MANAGER_PERMS },
  { title: 'Şirket Müdürü', role: 'manager', department: 'yonetim', desc: 'Şirket içi tüm modüller, eleman/muhasebeci/müdür yardımcısı yönetimi.', perms: FULL_MANAGER_PERMS },
  { title: 'Satış Müdürü', role: 'manager', department: 'satis', desc: 'Satış ekibi, anlaşmalar, hedefler ve şirket gelir grafikleri tam yetkili.', perms: FULL_MANAGER_PERMS },
  { title: 'Operasyon Müdürü', role: 'manager', department: 'operasyon', desc: 'Operasyon birimleri, görevler, maliyet ve şirket içi tam kontrol.', perms: FULL_MANAGER_PERMS },
  { title: 'Yazılım / Teknoloji Müdürü', role: 'manager', department: 'yazilim', desc: 'Yazılım ekibi, teknik projeler ve bağlı şirket içi tam yönetim.', perms: FULL_MANAGER_PERMS },
  { title: 'Kreatif / Tasarım Müdürü', role: 'manager', department: 'grafik', desc: 'Grafik/kreatif ekibi, medya portalı ve bağlı şirket içi tam yönetim.', perms: FULL_MANAGER_PERMS },
  { title: 'Finans Müdürü', role: 'manager', department: 'muhasebe', desc: 'Finans, maliyet, bütçe, muhasebe ekibi ve bağlı şirket içi tam yönetim.', perms: FULL_MANAGER_PERMS },
  { title: 'Pazarlama Müdürü', role: 'manager', department: 'pazarlama', desc: 'Pazarlama ekibi, kampanyalar ve bağlı şirket içi tam yönetim.', perms: FULL_MANAGER_PERMS },

  // Admin
  { title: 'Sistem Yöneticisi (Kurucu)', role: 'admin', department: 'yonetim', desc: 'Tüm şirketler, ortaklıklar, kullanıcılar ve sistem denetimi tam yetki.', perms: FULL_MANAGER_PERMS },
]

export const PERM_PRESETS: Record<string, { label: string; desc: string; role: Role; perms: Permissions }> = {
  employee_view: {
    label: 'Eleman (Sadece Gör)',
    desc: 'Yetkili tabloları sadece görür, kendi görevlerini tamamlar. Tablo/görev/belge açamaz, ₺/grafik göremez.',
    role: 'employee',
    perms: { ...EMPTY_PERMS, canViewTasks: true, canUpdateOwnTasks: true, canViewTables: true },
  },
  employee_sales: {
    label: 'Satış / Saha Elemanı',
    desc: 'Müşteri portföyü & sözleşmesi gönderir, yalnız kendi komisyonunu görür, yetkili tablolarda satır değiştirir.',
    role: 'employee',
    perms: { ...EMPTY_PERMS, canViewDeals: true, canSubmitDeals: true, canViewTasks: true, canUpdateOwnTasks: true, canViewTables: true, canEditTables: true, canViewDocs: true, canViewFiles: true },
  },
  accountant: {
    label: 'Muhasebeci',
    desc: 'Maliyet, finans tutarları, grafik/raporlar, Excel/Word/Sunum ve tablolar tam yetkili; personel veya görev dağıtamaz.',
    role: 'accountant',
    perms: ACCOUNTANT_PERMS,
  },
  assistant_manager: {
    label: 'Müdür Yardımcısı',
    desc: 'Klasman, görev, tablo, anlaşma ve ofis yönetir; personel hesabı oluşturamaz ve maliyet defterini değiştiremez.',
    role: 'assistant_manager',
    perms: ASSISTANT_MANAGER_PERMS,
  },
  manager: {
    label: 'Müdür (Şirket Yönetimi)',
    desc: 'Yalnızca bağlı olduğu şirkette/ortaklıkta müdür yardımcısı, eleman & muhasebeci ekleme, klasman, tablo, görev, iş bağlama ve finans yönetimi.',
    role: 'manager',
    perms: FULL_MANAGER_PERMS,
  },
}

// Mirrors Go models.EnforceRoleCeiling: defines which permissions are hard-forbidden for a role.
const EMPLOYEE_LOCKED: (keyof Permissions)[] = [
  'canManageUsers',
  'canManageGroups',
  'canViewReports',
  'canViewFinancials',
  'canManageDeals',
  'canViewCommissions',
  'canManageCommissions',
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

const ASSISTANT_MANAGER_LOCKED: (keyof Permissions)[] = [
  'canManageUsers',
  'canManageCosts',
]

export function isPermAllowedForRole(role: Role, key: keyof Permissions): boolean {
  if (role === 'employee') return !EMPLOYEE_LOCKED.includes(key)
  if (role === 'accountant') return !ACCOUNTANT_LOCKED.includes(key)
  if (role === 'assistant_manager') return !ASSISTANT_MANAGER_LOCKED.includes(key)
  return true
}

export function enforceClientRoleCeiling(role: Role, p: Permissions): Permissions {
  if (role === 'admin') return { ...FULL_MANAGER_PERMS }
  const out = { ...p }
  if (role === 'employee') {
    for (const k of EMPLOYEE_LOCKED) out[k] = false
  } else if (role === 'accountant') {
    for (const k of ACCOUNTANT_LOCKED) out[k] = false
  } else if (role === 'assistant_manager') {
    for (const k of ASSISTANT_MANAGER_LOCKED) out[k] = false
  }
  return out
}

export function getJobTitlesForRole(role: Role): JobTitleDef[] {
  return JOB_TITLES.filter((j) => j.role === role)
}

export function findJobTitle(role: Role, title: string): JobTitleDef | undefined {
  return JOB_TITLES.find((j) => j.role === role && j.title === title)
}

export function findDepartment(code?: string): DepartmentDef | undefined {
  if (!code) return undefined
  return DEPARTMENTS.find((d) => d.code === code)
}

export function departmentLabel(code?: string): string {
  return findDepartment(code)?.label || ''
}

export function roleLabel(role: Role): string {
  switch (role) {
    case 'admin': return 'Sistem Yöneticisi'
    case 'manager': return 'Müdür'
    case 'assistant_manager': return 'Müdür Yardımcısı'
    case 'accountant': return 'Muhasebeci'
    default: return 'Eleman'
  }
}

export function isAdmin(u: User | null): boolean {
  return u?.role === 'admin'
}

export const canSeeFinancials = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewFinancials)
export const canSeeDeals = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewDeals || u?.permissions.canSubmitDeals || u?.permissions.canManageDeals || u?.permissions.canViewCommissions)
export const canSubmitDeals = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canSubmitDeals || u?.permissions.canManageDeals)
export const canSeeCommissions = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canViewCommissions || u?.permissions.canManageCommissions)
export const canManageCommissions = (u: User | null) => isAdmin(u) || Boolean(u?.permissions.canManageCommissions)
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
  else if (eff.canViewCosts) { canDo.push('Maliyet Gör (Salt Okunur)'); blocked.push('Maliyet Değiştirme') }
  else blocked.push('Maliyet Tablosu')

  if (role === 'admin' || eff.canViewFinancials) canDo.push('₺ Gelir / Tutarlar')
  else blocked.push('₺ Gelir / Anlaşma Tutarları')

  if (role === 'admin' || (eff.canViewReports && eff.canViewFinancials)) canDo.push('Fiyat & Gelir Grafikleri')
  else blocked.push('Fiyat & Gelir Grafikleri')

  if (role === 'admin' || eff.canManageDeals) canDo.push(eff.canViewFinancials || role === 'admin' ? 'Anlaşma Yönet' : 'Anlaşma Yönet (₺ Gizli)')
  else if (eff.canViewDeals) canDo.push(eff.canViewFinancials ? 'Anlaşmaları Gör' : 'Anlaşma İş Bilgisi (₺ Gizli)')
  else blocked.push('İş Bağlama / Anlaşmalar')

  if (role === 'admin' || eff.canCreateDocs) canDo.push('Ofis (Excel/Word/Sunum) Oluştur')
  else if (eff.canEditDocs) { canDo.push('Paylaşılan Belge Düzenle'); blocked.push('Yeni Ofis Belgesi Açma') }
  else if (eff.canViewDocs) { canDo.push('Paylaşılan Belgeleri Gör'); blocked.push('Belge Oluşturma') }
  else blocked.push('Ofis Belgeleri')

  if (role === 'admin' || eff.canManageFiles) canDo.push('Portal Dosya Yükle')
  else if (eff.canViewFiles) canDo.push('Portal Dosya İndir')
  else blocked.push('Dosya Portalı')

  if (role === 'admin' || eff.canManageUsers) canDo.push('Personel Yönet')
  else blocked.push('Personel Hesabı Yönetimi')

  if (role === 'admin' || eff.canManageGroups) canDo.push('Klasman Yönet')

  return {
    companyScope,
    groupNames: groupIds.map((id) => grpMap[id]).filter(Boolean),
    canDo,
    blocked,
  }
}