import React, { useEffect, useState } from 'react'
import { Building2, Eye, EyeOff, Link2, Plus, ShieldAlert, Trash2, Users, Layers } from 'lucide-react'
import { apiFetch } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { PERM_PRESETS, roleLabel } from '../lib/permissions'
import type { AuditLog, Permissions, Role, User } from '../types/crm'

const DEFAULT_EMP_PERMS: Permissions = PERM_PRESETS.employee_view.perms
const DEFAULT_MGR_PERMS: Permissions = PERM_PRESETS.manager.perms

const MODULE_MATRIX: {
  label: string
  view?: keyof Permissions
  edit?: keyof Permissions
  create?: keyof Permissions
  editTitle?: string
  createTitle?: string
}[] = [
  { label: 'Dinamik Tablolar', view: 'canViewTables', edit: 'canEditTables', create: 'canCreateTables', editTitle: 'Satır değiştir', createTitle: 'Yeni tablo aç' },
  { label: 'Görevler', view: 'canViewTasks', edit: 'canUpdateOwnTasks', create: 'canManageTasks', editTitle: 'Kendi görevi durumu', createTitle: 'Görev ekle/ata' },
  { label: 'Maliyet Tablosu', view: 'canViewCosts', create: 'canManageCosts', createTitle: 'Ekle/düzenle' },
  { label: 'İş Bağlama / Anlaşma', view: 'canViewDeals', create: 'canManageDeals', createTitle: 'Ekle/düzenle' },
  { label: 'Ofis (Excel/Word/Sunum)', view: 'canViewDocs', edit: 'canEditDocs', create: 'canCreateDocs', editTitle: 'Paylaşılanı düzenle', createTitle: 'Yeni belge aç' },
  { label: 'Dosya Portalı', view: 'canViewFiles', create: 'canManageFiles', createTitle: 'Yükle/sil' },
  { label: 'İstatistik & Rapor', view: 'canViewReports' },
  { label: 'Klasman / Personel', edit: 'canManageGroups', create: 'canManageUsers', editTitle: 'Klasman', createTitle: 'Kullanıcı' },
]

export function AdminPage() {
  const { user, companies, partnerships, groups, users, refreshWorkspace } = useAuth()
  const isAdmin = user?.role === 'admin'
  const [subTab, setSubTab] = useState<'users' | 'groups' | 'companies' | 'audit'>(isAdmin ? 'companies' : 'users')
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([])
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  // Company form
  const [compForm, setCompForm] = useState({ name: '', code: '', sector: '', phone: '', address: '' })
  // Partnership form
  const [partForm, setPartForm] = useState({ name: '', companyIds: [] as string[], notes: '' })
  // Group (Klasman) form
  const [grpForm, setGrpForm] = useState({ name: '', companyId: '', color: '#0f766e', description: '' })
  // User form
  const [editUserId, setEditUserId] = useState<string | null>(null)
  const [changePassMode, setChangePassMode] = useState(false)
  const [showUserPass, setShowUserPass] = useState(false)
  const [userForm, setUserForm] = useState({
    username: '', password: '', confirmPassword: '', displayName: '', title: '', role: 'employee' as Role,
    employmentType: 'company' as 'company' | 'shared', companyIds: [] as string[], groupIds: [] as string[],
    permissions: DEFAULT_EMP_PERMS,
  })
  const resetUserForm = () => {
    setEditUserId(null)
    setChangePassMode(false)
    setShowUserPass(false)
    setUserForm({
      username: '', password: '', confirmPassword: '', displayName: '', title: '', role: 'employee',
      employmentType: 'company', companyIds: [], groupIds: [], permissions: DEFAULT_EMP_PERMS,
    })
  }

  useEffect(() => {
    if (subTab === 'audit' && isAdmin) {
      apiFetch<AuditLog[]>('/api/audit?limit=120').then(setAuditLogs).catch(() => {})
    }
  }, [subTab, isAdmin])

  const flash = (ok: string) => { setErr(''); setMsg(ok); setTimeout(() => setMsg(''), 3000) }
  const fail = (e: unknown) => { setMsg(''); setErr(e instanceof Error ? e.message : 'İşlem başarısız') }

  const createCompany = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await apiFetch('/api/companies', { method: 'POST', body: JSON.stringify(compForm) })
      setCompForm({ name: '', code: '', sector: '', phone: '', address: '' })
      await refreshWorkspace()
      flash('Şirket oluşturuldu.')
    } catch (e) { fail(e) }
  }

  const createPartnership = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await apiFetch('/api/partnerships', { method: 'POST', body: JSON.stringify(partForm) })
      setPartForm({ name: '', companyIds: [], notes: '' })
      await refreshWorkspace()
      flash('Ortaklık bağlantısı kuruldu.')
    } catch (e) { fail(e) }
  }

  const createGroup = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await apiFetch('/api/groups', { method: 'POST', body: JSON.stringify(grpForm) })
      setGrpForm({ name: '', companyId: '', color: '#0f766e', description: '' })
      await refreshWorkspace()
      flash('Klasman oluşturuldu.')
    } catch (e) { fail(e) }
  }

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault()
    const settingPassword = !editUserId || changePassMode
    if (settingPassword) {
      if (userForm.password.length < 6) {
        setErr('Şifre en az 6 karakter olmalıdır.')
        return
      }
      if (userForm.password !== userForm.confirmPassword) {
        setErr('Girilen iki şifre birbiriyle eşleşmiyor. Lütfen göz ikonundan kontrol edin.')
        return
      }
    }
    try {
      if (editUserId) {
        await apiFetch(`/api/users/${editUserId}`, {
          method: 'PUT',
          body: JSON.stringify({
            displayName: userForm.displayName,
            title: userForm.title,
            role: userForm.role,
            employmentType: userForm.employmentType,
            companyIds: userForm.companyIds,
            groupIds: userForm.groupIds,
            permissions: userForm.permissions,
            newPassword: changePassMode ? userForm.password : undefined,
          }),
        })
        flash(changePassMode ? `${userForm.username} şifresi güncellendi ve veritabanında doğrulandı.` : 'Kullanıcı bilgileri güncellendi.')
      } else {
        await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            username: userForm.username.trim(),
            password: userForm.password,
            displayName: userForm.displayName,
            title: userForm.title,
            role: userForm.role,
            employmentType: userForm.employmentType,
            companyIds: userForm.companyIds,
            groupIds: userForm.groupIds,
            permissions: userForm.permissions,
          }),
        })
        flash(`${userForm.username.trim()} oluşturuldu ve giriş şifresi veritabanında doğrulandı.`)
      }
      resetUserForm()
      await refreshWorkspace()
    } catch (e) { fail(e) }
  }

  const startEditUser = (u: User) => {
    setEditUserId(u.id)
    setChangePassMode(false)
    setShowUserPass(false)
    setErr('')
    setUserForm({
      username: u.username,
      password: '',
      confirmPassword: '',
      displayName: u.displayName,
      title: u.title,
      role: u.role,
      employmentType: u.employmentType,
      companyIds: u.companyIds || [],
      groupIds: u.groupIds || [],
      permissions: u.permissions,
    })
  }

  const compMap = Object.fromEntries(companies.map((c) => [c.id, c.name]))
  const grpMap = Object.fromEntries(groups.map((g) => [g.id, g.name]))

  const toggleArr = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-1 border-b border-[var(--line)] pb-3">
        {isAdmin && (
          <button
            onClick={() => setSubTab('companies')}
            className="px-3.5 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 cursor-pointer"
            style={{ background: subTab === 'companies' ? 'var(--accent-soft)' : 'transparent', color: subTab === 'companies' ? 'var(--accent)' : 'var(--text-muted)' }}
          >
            <Building2 size={14} /> Şirketler & Ortaklık ({companies.length})
          </button>
        )}
        <button
          onClick={() => setSubTab('groups')}
          className="px-3.5 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 cursor-pointer"
          style={{ background: subTab === 'groups' ? 'var(--accent-soft)' : 'transparent', color: subTab === 'groups' ? 'var(--accent)' : 'var(--text-muted)' }}
        >
          <Layers size={14} /> Klasmanlar ({groups.length})
        </button>
        <button
          onClick={() => setSubTab('users')}
          className="px-3.5 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 cursor-pointer"
          style={{ background: subTab === 'users' ? 'var(--accent-soft)' : 'transparent', color: subTab === 'users' ? 'var(--accent)' : 'var(--text-muted)' }}
        >
          <Users size={14} /> Kullanıcılar & Yetkiler ({users.length})
        </button>
        {isAdmin && (
          <button
            onClick={() => setSubTab('audit')}
            className="px-3.5 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 cursor-pointer"
            style={{ background: subTab === 'audit' ? 'var(--accent-soft)' : 'transparent', color: subTab === 'audit' ? 'var(--accent)' : 'var(--text-muted)' }}
          >
            <ShieldAlert size={14} /> Güvenlik Denetimi
          </button>
        )}
      </div>

      {msg && <div className="text-xs px-3 py-2 rounded" style={{ background: 'var(--ok-bg)', color: 'var(--ok)' }}>{msg}</div>}
      {err && <div className="text-xs px-3 py-2 rounded" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>{err}</div>}

      {/* COMPANIES & PARTNERSHIPS */}
      {subTab === 'companies' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
          <div className="space-y-4">
            <h2 className="text-sm font-semibold flex items-center gap-2"><Building2 size={15} /> İşletme / Şirket Oluştur</h2>
            <form onSubmit={createCompany} className="space-y-3 pb-5 border-b border-[var(--line)]">
              <div className="grid grid-cols-2 gap-2.5">
                <input required className="crm-input" placeholder="Şirket / İşletme Adı *" value={compForm.name} onChange={(e) => setCompForm({ ...compForm, name: e.target.value })} />
                <input className="crm-input" placeholder="Kısa Kod (Örn: BDY-A)" value={compForm.code} onChange={(e) => setCompForm({ ...compForm, code: e.target.value })} />
                <input className="crm-input" placeholder="Sektör" value={compForm.sector} onChange={(e) => setCompForm({ ...compForm, sector: e.target.value })} />
                <input className="crm-input" placeholder="Telefon" value={compForm.phone} onChange={(e) => setCompForm({ ...compForm, phone: e.target.value })} />
              </div>
              <input className="crm-input" placeholder="Adres" value={compForm.address} onChange={(e) => setCompForm({ ...compForm, address: e.target.value })} />
              <button type="submit" className="crm-btn crm-btn-primary text-xs"><Plus size={14} /> Şirketi Kaydet</button>
            </form>

            <div className="divide-y divide-[var(--line)]">
              {companies.map((c) => (
                <div key={c.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-sm">{c.name} {c.code && <span className="font-mono-num text-xs text-[var(--text-subtle)]">({c.code})</span>}</div>
                    <div className="text-xs text-[var(--text-subtle)]">{c.sector || 'Sektör belirtilmedi'} · {c.phone || '—'}</div>
                  </div>
                  <button
                    onClick={async () => { if (confirm(`${c.name} silinsin mi?`)) { await apiFetch(`/api/companies/${c.id}`, { method: 'DELETE' }); refreshWorkspace() } }}
                    className="crm-btn crm-btn-danger !p-1.5"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              {companies.length === 0 && <div className="py-6 text-xs text-[var(--text-subtle)]">Henüz işletme eklenmedi.</div>}
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-sm font-semibold flex items-center gap-2"><Link2 size={15} /> Şirket Bağlama (Ortaklık Kur)</h2>
            <form onSubmit={createPartnership} className="space-y-3 pb-5 border-b border-[var(--line)]">
              <input required className="crm-input" placeholder="Ortaklık Adı (Örn: A + B Ortaklığı) *" value={partForm.name} onChange={(e) => setPartForm({ ...partForm, name: e.target.value })} />
              <div>
                <div className="text-xs text-[var(--text-muted)] mb-1.5">Bağlanacak Şirketleri Seçin (en az 2):</div>
                <div className="flex flex-wrap gap-2">
                  {companies.map((c) => {
                    const active = partForm.companyIds.includes(c.id)
                    return (
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => setPartForm({ ...partForm, companyIds: toggleArr(partForm.companyIds, c.id) })}
                        className="text-xs px-3 py-1.5 rounded border cursor-pointer"
                        style={{
                          borderColor: active ? 'var(--accent)' : 'var(--line)',
                          background: active ? 'var(--accent-soft)' : 'transparent',
                          color: active ? 'var(--accent)' : 'var(--text-muted)',
                        }}
                      >
                        {c.name}
                      </button>
                    )
                  })}
                </div>
              </div>
              <input className="crm-input" placeholder="Ortaklık notu" value={partForm.notes} onChange={(e) => setPartForm({ ...partForm, notes: e.target.value })} />
              <button type="submit" disabled={partForm.companyIds.length < 2} className="crm-btn crm-btn-primary text-xs">
                <Link2 size={14} /> Ortaklığı Bağla
              </button>
            </form>

            <div className="divide-y divide-[var(--line)]">
              {partnerships.map((p) => (
                <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-sm">{p.name}</div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      Bağlı İşletmeler: {p.companyIds.map((id) => compMap[id] || id).join(' ↔ ')}
                    </div>
                  </div>
                  <button
                    onClick={async () => { if (confirm('Ortaklık kaldırılsın mı?')) { await apiFetch(`/api/partnerships/${p.id}`, { method: 'DELETE' }); refreshWorkspace() } }}
                    className="crm-btn crm-btn-danger !p-1.5"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              {partnerships.length === 0 && <div className="py-6 text-xs text-[var(--text-subtle)]">Henüz ortaklık bağlantısı yok.</div>}
            </div>
          </div>
        </div>
      )}

      {/* GROUPS (KLASMANLAR) */}
      {subTab === 'groups' && (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-8">
          <form onSubmit={createGroup} className="space-y-3">
            <h2 className="text-sm font-semibold">Yeni Klasman (Birim / Grup)</h2>
            <p className="text-xs text-[var(--text-subtle)]">Örn: Satış Grubu, Saha Ekibi, Muhasebe. Tablolarda bu klasmanlara "sadece gör" veya "düzenle" yetkisi verebilirsiniz.</p>
            <input required className="crm-input" placeholder="Klasman Adı *" value={grpForm.name} onChange={(e) => setGrpForm({ ...grpForm, name: e.target.value })} />
            <select className="crm-input" value={grpForm.companyId} onChange={(e) => setGrpForm({ ...grpForm, companyId: e.target.value })}>
              <option value="">Ortak Klasman (Tüm Ortaklık)</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-muted)]">Etiket Rengi:</span>
              <input type="color" value={grpForm.color} onChange={(e) => setGrpForm({ ...grpForm, color: e.target.value })} className="h-7 w-10 bg-transparent border-0 cursor-pointer" />
            </div>
            <input className="crm-input" placeholder="Açıklama" value={grpForm.description} onChange={(e) => setGrpForm({ ...grpForm, description: e.target.value })} />
            <button type="submit" className="crm-btn crm-btn-primary text-xs"><Plus size={14} /> Klasmanı Ekle</button>
          </form>

          <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
            {groups.map((g) => (
              <div key={g.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ background: g.color }} />
                  <div>
                    <div className="font-medium text-sm">{g.name}</div>
                    <div className="text-xs text-[var(--text-subtle)]">{compMap[g.companyId] || 'Ortak Klasman'} {g.description && `· ${g.description}`}</div>
                  </div>
                </div>
                <button
                  onClick={async () => { if (confirm(`${g.name} silinsin mi?`)) { await apiFetch(`/api/groups/${g.id}`, { method: 'DELETE' }); refreshWorkspace() } }}
                  className="crm-btn crm-btn-danger !p-1.5"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {groups.length === 0 && <div className="py-8 text-xs text-[var(--text-subtle)]">Henüz klasman oluşturulmadı.</div>}
          </div>
        </div>
      )}

      {/* USERS & PERMISSIONS */}
      {subTab === 'users' && (
        <div className="grid grid-cols-1 xl:grid-cols-[420px_1fr] gap-8">
          <form onSubmit={saveUser} autoComplete="off" className="space-y-3.5 pb-6 xl:border-r xl:border-[var(--line)] xl:pr-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{editUserId ? 'Kullanıcı Yetkilerini Düzenle' : 'Yeni Müdür / Eleman Ekle'}</h2>
              {editUserId && (
                <button type="button" onClick={resetUserForm} className="text-xs text-[var(--text-subtle)] underline cursor-pointer">
                  Yeni Ekleme Moduna Dön
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2">
                <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Kullanıcı Adı * (Girişte aynen yazılır)</label>
                <input
                  required
                  disabled={Boolean(editUserId)}
                  autoComplete="off"
                  name="crm_new_username"
                  className="crm-input font-mono-num"
                  placeholder="Örn: deniz03ceo"
                  value={userForm.username}
                  onChange={(e) => setUserForm({ ...userForm, username: e.target.value.replace(/\s+/g, '') })}
                />
              </div>

              {editUserId && (
                <div className="col-span-2">
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer py-1">
                    <input
                      type="checkbox"
                      checked={changePassMode}
                      onChange={(e) => {
                        setChangePassMode(e.target.checked)
                        setUserForm({ ...userForm, password: '', confirmPassword: '' })
                      }}
                    />
                    <span>Bu kullanıcının şifresini değiştir</span>
                  </label>
                </div>
              )}

              {(!editUserId || changePassMode) && (
                <>
                  <div>
                    <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Şifre * (en az 6 karakter)</label>
                    <div className="relative">
                      <input
                        type={showUserPass ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        name="crm_new_pass_1"
                        className="crm-input !pr-9 font-mono-num"
                        value={userForm.password}
                        onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                      />
                      <button
                        type="button"
                        onClick={() => setShowUserPass(!showUserPass)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] cursor-pointer"
                        title={showUserPass ? 'Gizle' : 'Göster'}
                      >
                        {showUserPass ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Şifre Tekrar *</label>
                    <input
                      type={showUserPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      name="crm_new_pass_2"
                      className="crm-input font-mono-num"
                      value={userForm.confirmPassword}
                      onChange={(e) => setUserForm({ ...userForm, confirmPassword: e.target.value })}
                    />
                  </div>
                  {(userForm.password !== userForm.password.trim()) && (
                    <div className="col-span-2 text-[11px] px-2.5 py-1.5 rounded" style={{ background: 'var(--warn-bg)', color: 'var(--warn)' }}>
                      Uyarı: Şifrenin başında veya sonunda boşluk karakteri var.
                    </div>
                  )}
                </>
              )}
              <div>
                <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Ad Soyad *</label>
                <input required className="crm-input" value={userForm.displayName} onChange={(e) => setUserForm({ ...userForm, displayName: e.target.value })} />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Ünvan</label>
                <input className="crm-input" placeholder="Örn: Satış Müdürü" value={userForm.title} onChange={(e) => setUserForm({ ...userForm, title: e.target.value })} />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Rol</label>
                <select
                  className="crm-input"
                  value={userForm.role}
                  onChange={(e) => {
                    const r = e.target.value as Role
                    const preset =
                      r === 'manager' || r === 'admin' ? PERM_PRESETS.manager.perms :
                      r === 'accountant' ? PERM_PRESETS.accountant.perms :
                      PERM_PRESETS.employee_view.perms
                    setUserForm({ ...userForm, role: r, permissions: preset })
                  }}
                >
                  <option value="employee">Eleman</option>
                  <option value="accountant">Muhasebeci</option>
                  {isAdmin && <option value="manager">Müdür</option>}
                  {isAdmin && <option value="admin">Sistem Yöneticisi</option>}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Çalışma Kapsamı</label>
                <select
                  className="crm-input"
                  value={userForm.employmentType}
                  onChange={(e) => setUserForm({ ...userForm, employmentType: e.target.value as 'company' | 'shared' })}
                >
                  <option value="company">Tek İşletme Çalışanı</option>
                  <option value="shared">Ortak Çalışan (Bağlı Şirketler)</option>
                </select>
              </div>
            </div>

            {companies.length > 0 && (
              <div>
                <div className="text-[11px] text-[var(--text-subtle)] mb-1">Bağlı Şirketler</div>
                <div className="flex flex-wrap gap-1.5">
                  {companies.map((c) => {
                    const active = userForm.companyIds.includes(c.id)
                    return (
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => setUserForm({ ...userForm, companyIds: toggleArr(userForm.companyIds, c.id) })}
                        className="text-xs px-2.5 py-1 rounded border cursor-pointer"
                        style={{
                          borderColor: active ? 'var(--accent)' : 'var(--line)',
                          background: active ? 'var(--accent-soft)' : 'transparent',
                          color: active ? 'var(--accent)' : 'var(--text-muted)',
                        }}
                      >
                        {c.name}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {groups.length > 0 && (
              <div>
                <div className="text-[11px] text-[var(--text-subtle)] mb-1">Atanan Klasmanlar</div>
                <div className="flex flex-wrap gap-1.5">
                  {groups.map((g) => {
                    const active = userForm.groupIds.includes(g.id)
                    return (
                      <button
                        type="button"
                        key={g.id}
                        onClick={() => setUserForm({ ...userForm, groupIds: toggleArr(userForm.groupIds, g.id) })}
                        className="text-xs px-2.5 py-1 rounded border cursor-pointer flex items-center gap-1.5"
                        style={{
                          borderColor: active ? g.color : 'var(--line)',
                          background: active ? 'var(--accent-soft)' : 'transparent',
                        }}
                      >
                        <span className="w-2 h-2 rounded-full" style={{ background: g.color }} />
                        {g.name}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-[var(--line)] space-y-2.5">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">Hazır Yetki Şablonları (Tek Tık)</div>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(PERM_PRESETS)
                  .filter(([, p]) => isAdmin || p.role !== 'manager')
                  .map(([key, preset]) => (
                    <button
                      type="button"
                      key={key}
                      title={preset.desc}
                      onClick={() => setUserForm({ ...userForm, role: preset.role, permissions: { ...preset.perms } })}
                      className="text-[11px] px-2.5 py-1 rounded border border-[var(--line)] hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
              </div>

              <div className="overflow-x-auto border border-[var(--line)] rounded-md">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="bg-[var(--surface-2)] text-[var(--text-subtle)] border-b border-[var(--line)]">
                      <th className="text-left py-1.5 px-2 font-medium">Modül</th>
                      <th className="text-center py-1.5 px-1.5 font-medium">Gör</th>
                      <th className="text-center py-1.5 px-1.5 font-medium">Değiştir</th>
                      <th className="text-center py-1.5 px-1.5 font-medium">Oluştur/Yönet</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {MODULE_MATRIX.map((row) => {
                      const canGrant = (k?: keyof Permissions) => (!k ? false : isAdmin || Boolean(user?.permissions[k]))
                      const setKey = (k: keyof Permissions, v: boolean) => {
                        const next = { ...userForm.permissions, [k]: v }
                        if (v && row.view) next[row.view] = true
                        if (v && row.create === k && row.edit) next[row.edit] = true
                        if (!v && row.view === k) {
                          if (row.edit) next[row.edit] = false
                          if (row.create) next[row.create] = false
                        }
                        setUserForm({ ...userForm, permissions: next })
                      }
                      return (
                        <tr key={row.label}>
                          <td className="py-1.5 px-2 font-medium text-[var(--text)]">{row.label}</td>
                          <td className="text-center py-1.5 px-1.5">
                            {row.view ? (
                              <input
                                type="checkbox"
                                disabled={!canGrant(row.view)}
                                checked={Boolean(userForm.permissions[row.view])}
                                onChange={(e) => setKey(row.view!, e.target.checked)}
                              />
                            ) : '—'}
                          </td>
                          <td className="text-center py-1.5 px-1.5" title={row.editTitle}>
                            {row.edit ? (
                              <input
                                type="checkbox"
                                disabled={!canGrant(row.edit)}
                                checked={Boolean(userForm.permissions[row.edit])}
                                onChange={(e) => setKey(row.edit!, e.target.checked)}
                              />
                            ) : '—'}
                          </td>
                          <td className="text-center py-1.5 px-1.5" title={row.createTitle}>
                            {row.create ? (
                              <input
                                type="checkbox"
                                disabled={!canGrant(row.create)}
                                checked={Boolean(userForm.permissions[row.create])}
                                onChange={(e) => setKey(row.create!, e.target.checked)}
                              />
                            ) : '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <button type="submit" className="crm-btn crm-btn-primary text-xs w-full">
              <Plus size={14} /> {editUserId ? 'Değişiklikleri Kaydet' : 'Kullanıcıyı Oluştur'}
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Kullanıcı</th>
                  <th>Rol & Kapsam</th>
                  <th>Şirketler</th>
                  <th>Klasmanlar</th>
                  <th className="text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className="font-medium text-sm flex items-center gap-2">
                        <span>{u.displayName}</span>
                        {u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now() && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                            Kilitli
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono-num text-[var(--text-subtle)]">
                        Kullanıcı adı: <strong>{u.username}</strong> {u.title && `· ${u.title}`}
                      </div>
                    </td>
                    <td className="text-xs">
                      <div className="font-medium">{roleLabel(u.role)}</div>
                      <div className="text-[var(--text-subtle)]">{u.employmentType === 'shared' ? 'Ortak Çalışan' : 'İşletme Çalışanı'}</div>
                    </td>
                    <td className="text-xs text-[var(--text-muted)]">
                      {u.role === 'admin' ? 'Tüm Şirketler' : (u.companyIds || []).map((id) => compMap[id] || id).join(', ') || '—'}
                    </td>
                    <td className="text-xs text-[var(--text-muted)]">
                      {(u.groupIds || []).map((id) => grpMap[id] || id).join(', ') || '—'}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {u.id !== user?.id && (isAdmin || u.role !== 'admin') && (
                        <>
                          {u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now() && (
                            <button
                              onClick={async () => { await apiFetch(`/api/users/${u.id}/unlock`, { method: 'POST' }); await refreshWorkspace(); flash('Hesap kilidi kaldırıldı.') }}
                              className="crm-btn crm-btn-ghost !py-1 !px-2 text-xs"
                              style={{ color: 'var(--ok)' }}
                            >
                              Kilidi Aç
                            </button>
                          )}
                          <button
                            onClick={async () => { await apiFetch(`/api/users/${u.id}/revoke-sessions`, { method: 'POST' }); flash(`${u.username} tüm oturumları kapatıldı.`) }}
                            className="crm-btn crm-btn-ghost !py-1 !px-2 text-xs"
                            title="Tüm aktif oturumları anında sonlandır"
                          >
                            Oturum Kapat
                          </button>
                          <button onClick={() => startEditUser(u)} className="crm-btn crm-btn-ghost !py-1 !px-2 text-xs">Düzenle</button>
                          <button
                            onClick={async () => { if (confirm(`${u.username} silinsin mi?`)) { await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' }); refreshWorkspace() } }}
                            className="crm-btn crm-btn-danger !p-1.5"
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECURITY AUDIT LOG */}
      {subTab === 'audit' && isAdmin && (
        <div className="overflow-x-auto">
          <table className="crm-table">
            <thead>
              <tr>
                <th>Zaman</th>
                <th>Kullanıcı</th>
                <th>İşlem</th>
                <th>Kaynak</th>
                <th>IP</th>
                <th>Detay</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="font-mono-num text-xs text-[var(--text-muted)] whitespace-nowrap">
                    {new Date(l.createdAt).toLocaleString('tr-TR')}
                  </td>
                  <td className="font-mono-num text-xs">{l.actorUsername}</td>
                  <td className="text-xs font-medium">{l.action}</td>
                  <td className="text-xs text-[var(--text-muted)]">{l.resource}</td>
                  <td className="font-mono-num text-xs text-[var(--text-subtle)]">{l.ip}</td>
                  <td className="text-xs text-[var(--text-muted)]">{l.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}