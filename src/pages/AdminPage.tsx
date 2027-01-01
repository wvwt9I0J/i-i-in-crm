import React, { useEffect, useState } from 'react'
import { Building2, Eye, EyeOff, Layers, Percent, Plus, ShieldAlert, Trash2, Users } from 'lucide-react'
import { apiFetch } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import {
  canManageCommissions,
  DEPARTMENTS,
  departmentLabel,
  enforceClientRoleCeiling,
  findDepartment,
  findJobTitle,
  getJobTitlesForRole,
  roleLabel,
  summarizeAccess,
} from '../lib/permissions'
import { PermissionMatrixEditor, RoleGuideStrip } from '../components/RoleGuideCard'
import { AdminCompaniesTab, AdminGroupsTab } from '../components/AdminCompanyGroups'
import { CommissionModal } from '../components/CommissionModal'
import type { AuditLog, Role, User } from '../types/crm'

function defaultJobForRole(role: Role) {
  const list = getJobTitlesForRole(role)
  return list[0]
}

export function AdminPage() {
  const { user, companies, groups, users, refreshWorkspace, startPreviewAs } = useAuth()
  const isAdmin = user?.role === 'admin'
  const canManageUsers = isAdmin || Boolean(user?.permissions.canManageUsers)
  const canManageGroups = isAdmin || Boolean(user?.permissions.canManageGroups)
  const canAssignComm = canManageCommissions(user)
  const [commTargetUser, setCommTargetUser] = useState<User | null>(null)

  const [subTab, setSubTab] = useState<'users' | 'groups' | 'companies' | 'audit'>(canManageUsers ? 'users' : 'groups')
  const [showRoleGuide, setShowRoleGuide] = useState(true)
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([])
  const [roleFilter, setRoleFilter] = useState<string>('all')
  const [deptFilter, setDeptFilter] = useState<string>('all')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const initialJob = defaultJobForRole('employee')
  const [editUserId, setEditUserId] = useState<string | null>(null)
  const [changePassMode, setChangePassMode] = useState(false)
  const [showUserPass, setShowUserPass] = useState(false)
  const [userForm, setUserForm] = useState({
    username: '',
    password: '',
    confirmPassword: '',
    displayName: '',
    role: 'employee' as Role,
    title: initialJob.title,
    department: initialJob.department,
    employmentType: 'company' as 'company' | 'shared',
    companyIds: [] as string[],
    groupIds: [] as string[],
    autoAssignGroup: true,
    permissions: enforceClientRoleCeiling('employee', initialJob.perms),
  })

  useEffect(() => {
    if (!canManageUsers && subTab === 'users') setSubTab('groups')
  }, [canManageUsers, subTab])

  useEffect(() => {
    if (!editUserId && userForm.companyIds.length === 0 && companies.length > 0) {
      setUserForm((f) => ({ ...f, companyIds: [companies[0].id] }))
    }
  }, [companies, editUserId])

  useEffect(() => {
    if (subTab === 'audit' && isAdmin) {
      apiFetch<AuditLog[]>('/api/audit?limit=120').then(setAuditLogs).catch(() => {})
    }
  }, [subTab, isAdmin])

  const resetUserForm = () => {
    const job = defaultJobForRole('employee')
    setEditUserId(null)
    setChangePassMode(false)
    setShowUserPass(false)
    setUserForm({
      username: '', password: '', confirmPassword: '', displayName: '',
      role: 'employee', title: job.title, department: job.department,
      employmentType: 'company',
      companyIds: companies[0] ? [companies[0].id] : [], groupIds: [],
      autoAssignGroup: true,
      permissions: enforceClientRoleCeiling('employee', job.perms),
    })
  }

  const flash = (ok: string) => { setErr(''); setMsg(ok); setTimeout(() => setMsg(''), 3500) }
  const fail = (e: unknown) => { setMsg(''); setErr(e instanceof Error ? e.message : 'İşlem başarısız') }
  const toggleArr = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id])

  const pickCompany = (cid: string) => {
    if (userForm.employmentType === 'company') setUserForm({ ...userForm, companyIds: [cid] })
    else setUserForm({ ...userForm, companyIds: toggleArr(userForm.companyIds, cid) })
  }

  const handleRoleChange = (nextRole: Role) => {
    const job = defaultJobForRole(nextRole)
    setUserForm({
      ...userForm,
      role: nextRole,
      title: job.title,
      department: job.department,
      permissions: enforceClientRoleCeiling(nextRole, job.perms),
    })
  }

  const handleTitleChange = (nextTitle: string) => {
    const job = findJobTitle(userForm.role, nextTitle)
    if (job) {
      setUserForm({
        ...userForm,
        title: job.title,
        department: job.department,
        permissions: enforceClientRoleCeiling(userForm.role, job.perms),
      })
    } else {
      setUserForm({ ...userForm, title: nextTitle })
    }
  }

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault()
    if (userForm.role !== 'admin' && companies.length > 0 && userForm.companyIds.length === 0) {
      setErr('Lütfen bu kullanıcının bağlanacağı en az bir şirket seçin.')
      return
    }
    const settingPassword = !editUserId || changePassMode
    if (settingPassword) {
      if (userForm.password.length < 6) { setErr('Şifre en az 6 karakter olmalıdır.'); return }
      if (userForm.password !== userForm.confirmPassword) { setErr('İki şifre eşleşmiyor.'); return }
    }
    const cleanPerms = enforceClientRoleCeiling(userForm.role, userForm.permissions)
    try {
      if (editUserId) {
        await apiFetch(`/api/users/${editUserId}`, {
          method: 'PUT',
          body: JSON.stringify({
            displayName: userForm.displayName,
            title: userForm.title,
            department: userForm.department,
            role: userForm.role,
            employmentType: userForm.employmentType,
            companyIds: userForm.companyIds,
            groupIds: userForm.groupIds,
            autoAssignGroup: userForm.autoAssignGroup,
            permissions: cleanPerms,
            newPassword: changePassMode ? userForm.password : undefined,
          }),
        })
        flash(changePassMode ? `${userForm.username} şifresi güncellendi.` : `${userForm.username} görevi, yetkileri ve klasmanı güncellendi.`)
      } else {
        await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            username: userForm.username.trim(),
            password: userForm.password,
            displayName: userForm.displayName,
            title: userForm.title,
            department: userForm.department,
            role: userForm.role,
            employmentType: userForm.employmentType,
            companyIds: userForm.companyIds,
            groupIds: userForm.groupIds,
            autoAssignGroup: userForm.autoAssignGroup,
            permissions: cleanPerms,
          }),
        })
        flash(`${userForm.username.trim()} (${userForm.title}) oluşturuldu ve grubuna bağlandı.`)
      }
      resetUserForm()
      await refreshWorkspace()
    } catch (e) { fail(e) }
  }

  const startEditUser = (u: User) => {
    const matched = findJobTitle(u.role, u.title) || defaultJobForRole(u.role)
    setEditUserId(u.id)
    setChangePassMode(false)
    setShowUserPass(false)
    setErr('')
    setUserForm({
      username: u.username,
      password: '',
      confirmPassword: '',
      displayName: u.displayName,
      role: u.role,
      title: u.title || matched.title,
      department: u.department || matched.department,
      employmentType: u.employmentType,
      companyIds: u.companyIds || [],
      groupIds: u.groupIds || [],
      autoAssignGroup: false,
      permissions: enforceClientRoleCeiling(u.role, u.permissions),
    })
  }

  const roleTitles = getJobTitlesForRole(userForm.role)
  const hasCurrentTitleInList = roleTitles.some((j) => j.title === userForm.title)
  const activeJobDef = findJobTitle(userForm.role, userForm.title)
  const activeDeptDef = findDepartment(userForm.department)

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== 'all' && u.role !== roleFilter) return false
    if (deptFilter !== 'all' && (u.department || '') !== deptFilter) return false
    return true
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
        <div className="flex flex-wrap items-center gap-1">
          {canManageUsers && (
            <button onClick={() => setSubTab('users')} className="px-3.5 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 cursor-pointer" style={{ background: subTab === 'users' ? 'var(--accent-soft)' : 'transparent', color: subTab === 'users' ? 'var(--accent)' : 'var(--text-muted)' }}>
              <Users size={14} /> Kullanıcılar & Yetkiler ({users.length})
            </button>
          )}
          {canManageGroups && (
            <button onClick={() => setSubTab('groups')} className="px-3.5 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 cursor-pointer" style={{ background: subTab === 'groups' ? 'var(--accent-soft)' : 'transparent', color: subTab === 'groups' ? 'var(--accent)' : 'var(--text-muted)' }}>
              <Layers size={14} /> Eleman Grupları / Klasman ({groups.length})
            </button>
          )}
          {isAdmin && (
            <button onClick={() => setSubTab('companies')} className="px-3.5 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 cursor-pointer" style={{ background: subTab === 'companies' ? 'var(--accent-soft)' : 'transparent', color: subTab === 'companies' ? 'var(--accent)' : 'var(--text-muted)' }}>
              <Building2 size={14} /> Şirketler & Ortaklık ({companies.length})
            </button>
          )}
          {isAdmin && (
            <button onClick={() => setSubTab('audit')} className="px-3.5 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 cursor-pointer" style={{ background: subTab === 'audit' ? 'var(--accent-soft)' : 'transparent', color: subTab === 'audit' ? 'var(--accent)' : 'var(--text-muted)' }}>
              <ShieldAlert size={14} /> Güvenlik Denetimi
            </button>
          )}
        </div>
        <button onClick={() => setShowRoleGuide(!showRoleGuide)} className="crm-btn !py-1 text-xs">
          {showRoleGuide ? 'Rol Rehberini Gizle' : 'Roller Ne Yapar? (Rehber)'}
        </button>
      </div>

      {showRoleGuide && <RoleGuideStrip />}
      {msg && <div className="text-xs px-3 py-2 rounded" style={{ background: 'var(--ok-bg)', color: 'var(--ok)' }}>{msg}</div>}
      {err && <div className="text-xs px-3 py-2 rounded" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>{err}</div>}

      {subTab === 'companies' && isAdmin && <AdminCompaniesTab onFlash={flash} onFail={fail} />}
      {subTab === 'groups' && canManageGroups && <AdminGroupsTab onFlash={flash} onFail={fail} />}

      {subTab === 'users' && canManageUsers && (
        <div className="grid grid-cols-1 xl:grid-cols-[470px_1fr] gap-8">
          <form onSubmit={saveUser} autoComplete="off" className="space-y-3.5 pb-6 xl:border-r xl:border-[var(--line)] xl:pr-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{editUserId ? `Düzenle: ${userForm.username}` : 'Yeni Personel / Rol Oluştur'}</h2>
              {editUserId && <button type="button" onClick={resetUserForm} className="text-xs text-[var(--text-subtle)] underline cursor-pointer">Yeni Ekleme Moduna Dön</button>}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Kullanıcı Adı *</label>
                <input required disabled={Boolean(editUserId)} autoComplete="off" name="crm_new_username" className="crm-input font-mono-num" placeholder="Örn: ahmet_satis" value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value.replace(/\s+/g, '') })} />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Ad Soyad *</label>
                <input required className="crm-input" placeholder="Örn: Ahmet Yılmaz" value={userForm.displayName} onChange={(e) => setUserForm({ ...userForm, displayName: e.target.value })} />
              </div>
              {editUserId && (
                <label className="col-span-2 flex items-center gap-2 text-xs font-medium cursor-pointer py-1">
                  <input type="checkbox" checked={changePassMode} onChange={(e) => { setChangePassMode(e.target.checked); setUserForm({ ...userForm, password: '', confirmPassword: '' }) }} />
                  <span>Bu kullanıcının şifresini değiştir</span>
                </label>
              )}
              {(!editUserId || changePassMode) && (
                <>
                  <div>
                    <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Şifre *</label>
                    <div className="relative">
                      <input type={showUserPass ? 'text' : 'password'} required minLength={6} autoComplete="new-password" name="crm_new_pass_1" className="crm-input !pr-9 font-mono-num" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} />
                      <button type="button" onClick={() => setShowUserPass(!showUserPass)} className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] cursor-pointer">{showUserPass ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Şifre Tekrar *</label>
                    <input type={showUserPass ? 'text' : 'password'} required minLength={6} autoComplete="new-password" name="crm_new_pass_2" className="crm-input font-mono-num" value={userForm.confirmPassword} onChange={(e) => setUserForm({ ...userForm, confirmPassword: e.target.value })} />
                  </div>
                </>
              )}
            </div>

            <div className="pt-3 border-t border-[var(--line)] space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">1. Rol (Yetki Seviyesi) *</label>
                  <select className="crm-input" value={userForm.role} onChange={(e) => handleRoleChange(e.target.value as Role)}>
                    <option value="employee">Eleman (Tablo/Görev açamaz, ₺ gizli)</option>
                    <option value="accountant">Muhasebeci (Maliyet + Excel + Rapor)</option>
                    <option value="assistant_manager">Müdür Yardımcısı (Ekip/Görev/Tablo)</option>
                    {isAdmin && <option value="manager">Müdür (Şirket Tam Yönetim)</option>}
                    {isAdmin && <option value="admin">Sistem Yöneticisi (Tüm Şirketler)</option>}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">2. Ünvan / Görev (Standart Seçim) *</label>
                  <select className="crm-input" value={userForm.title} onChange={(e) => handleTitleChange(e.target.value)}>
                    {!hasCurrentTitleInList && userForm.title && (
                      <option value={userForm.title}>{userForm.title} (Mevcut)</option>
                    )}
                    {roleTitles.map((j) => (
                      <option key={j.title} value={j.title}>
                        {j.title} ({departmentLabel(j.department)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {activeJobDef && (
                <div className="text-[11px] px-2.5 py-2 rounded bg-[var(--surface-2)] border border-[var(--line)] flex flex-col gap-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text)]">{activeJobDef.title}</span>
                    {activeDeptDef && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--line)]">
                        <span className="w-2 h-2 rounded-full" style={{ background: activeDeptDef.color }} />
                        Birim: {activeDeptDef.label}
                      </span>
                    )}
                  </div>
                  <div className="text-[var(--text-muted)]">{activeJobDef.desc}</div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">3. Şirket Bağlantı Tipi *</label>
                <select className="crm-input" disabled={userForm.role === 'admin'} value={userForm.employmentType} onChange={(e) => {
                  const nt = e.target.value as 'company' | 'shared'
                  setUserForm({ ...userForm, employmentType: nt, companyIds: nt === 'company' ? userForm.companyIds.slice(0, 1) : userForm.companyIds })
                }}>
                  <option value="company">Tek İşletme Çalışanı (Sadece Seçili Şirket — İzole)</option>
                  <option value="shared">Ortak Çalışan (Seçili Şirketler + Ortaklık)</option>
                </select>
              </div>

              {userForm.role !== 'admin' && companies.length > 0 && (
                <div>
                  <div className="text-[11px] font-medium text-[var(--text-muted)] mb-1.5">
                    4. Hangi Şirkete Bağlanacak? * <span className="font-normal text-[var(--text-subtle)]">({userForm.employmentType === 'company' ? '1 şirket seçin' : 'çoklu seçim'})</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {companies.map((c) => {
                      const active = userForm.companyIds.includes(c.id)
                      return (
                        <button type="button" key={c.id} onClick={() => pickCompany(c.id)} className="text-left px-3 py-2 rounded border cursor-pointer" style={{ borderColor: active ? 'var(--accent)' : 'var(--line)', background: active ? 'var(--accent-soft)' : 'transparent' }}>
                          <div className="text-xs font-semibold" style={{ color: active ? 'var(--accent)' : 'var(--text)' }}>{active ? '✓ ' : ''}{c.name}</div>
                          <div className="text-[10px] text-[var(--text-subtle)]">{active ? 'Bağlı' : 'Erişim kapalı'}</div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {userForm.role !== 'admin' && (
                <div className="space-y-2">
                  <label className="flex items-start gap-2 text-xs cursor-pointer p-2 rounded border border-[var(--line)] bg-[var(--surface-2)]">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={userForm.autoAssignGroup}
                      onChange={(e) => setUserForm({ ...userForm, autoAssignGroup: e.target.checked })}
                    />
                    <span>
                      <strong>Görevine göre grubuna otomatik ata</strong>
                      {activeDeptDef && (
                        <span className="block text-[11px] text-[var(--text-subtle)]">
                          Kaydedilince <strong>{activeDeptDef.defaultGroupName}</strong> klasmanına eklenir (yoksa otomatik oluşturulur).
                        </span>
                      )}
                    </span>
                  </label>

                  {groups.length > 0 && (
                    <div>
                      <div className="text-[11px] font-medium text-[var(--text-muted)] mb-1.5">Ek Klasman / Eleman Grubu Seçimi</div>
                      <div className="flex flex-wrap gap-1.5">
                        {groups.map((g) => {
                          const active = userForm.groupIds.includes(g.id)
                          return (
                            <button type="button" key={g.id} onClick={() => setUserForm({ ...userForm, groupIds: toggleArr(userForm.groupIds, g.id) })} className="text-xs px-2.5 py-1 rounded border cursor-pointer flex items-center gap-1.5" style={{ borderColor: active ? g.color : 'var(--line)', background: active ? 'var(--accent-soft)' : 'transparent' }}>
                              <span className="w-2 h-2 rounded-full" style={{ background: g.color }} />{g.name}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <PermissionMatrixEditor
              actor={user}
              role={userForm.role}
              employmentType={userForm.employmentType}
              companyIds={userForm.companyIds}
              groupIds={userForm.groupIds}
              permissions={userForm.permissions}
              companies={companies}
              groups={groups}
              onSelectPreset={(r, perms) => {
                const job = defaultJobForRole(r)
                setUserForm({ ...userForm, role: r, title: job.title, department: job.department, permissions: enforceClientRoleCeiling(r, perms) })
              }}
              onChangePermissions={(permissions) => setUserForm({ ...userForm, permissions })}
            />

            <button type="submit" className="crm-btn crm-btn-primary text-xs w-full !py-2">
              <Plus size={14} /> {editUserId ? 'Değişiklikleri Kaydet' : 'Kullanıcıyı Oluştur'}
            </button>
          </form>

          <div className="space-y-3 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--line)]">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select className="crm-input !w-auto !py-1 text-xs" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                  <option value="all">Tüm Roller ({users.length})</option>
                  <option value="admin">Sistem Yöneticisi</option>
                  <option value="manager">Müdür</option>
                  <option value="assistant_manager">Müdür Yardımcısı</option>
                  <option value="accountant">Muhasebeci</option>
                  <option value="employee">Eleman</option>
                </select>
                <select className="crm-input !w-auto !py-1 text-xs" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
                  <option value="all">Tüm Departmanlar</option>
                  {DEPARTMENTS.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}
                </select>
              </div>
              <span className="text-[11px] font-mono-num text-[var(--text-subtle)]">{filteredUsers.length} kayıt</span>
            </div>

            <table className="crm-table">
              <thead>
                <tr>
                  <th>Kullanıcı & Görev</th>
                  <th>Rol & Şirket Sınırı</th>
                  <th>Gördüğü / Kapalı Alanlar</th>
                  <th className="text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const sum = summarizeAccess(u.role, u.employmentType, u.companyIds || [], u.groupIds || [], u.permissions, companies, groups)
                  const dept = findDepartment(u.department)
                  return (
                    <tr key={u.id}>
                      <td className="align-top">
                        <div className="font-medium text-sm flex flex-wrap items-center gap-1.5">
                          <span>{u.displayName}</span>
                          {u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now() && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>Kilitli</span>
                          )}
                        </div>
                        <div className="text-xs font-mono-num text-[var(--text-subtle)]">
                          <strong>{u.username}</strong> {u.title && `· ${u.title}`}
                        </div>
                        {dept && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)]">
                            <span className="w-1.5 h-1.5 rounded-full" style={{ background: dept.color }} />
                            {dept.label}
                          </div>
                        )}
                      </td>
                      <td className="text-xs align-top">
                        <div className="font-semibold">{roleLabel(u.role)}</div>
                        <div className="text-[var(--text-muted)] mt-0.5">{sum.companyScope}</div>
                        {sum.groupNames.length > 0 && <div className="text-[11px] text-[var(--text-subtle)] mt-0.5">Klasman: {sum.groupNames.join(', ')}</div>}
                      </td>
                      <td className="text-[11px] align-top max-w-[260px]">
                        <div className="flex flex-wrap gap-1">
                          {sum.canDo.slice(0, 4).map((x) => <span key={x} className="px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)]">{x}</span>)}
                          {sum.canDo.length > 4 && <span className="text-[var(--text-subtle)]">+{sum.canDo.length - 4}</span>}
                        </div>
                        {u.role !== 'admin' && (!u.permissions.canViewFinancials || !u.permissions.canCreateTables) && (
                          <div className="text-[10px] mt-1" style={{ color: 'var(--danger)' }}>
                            {[
                              !u.permissions.canViewFinancials ? '₺ Tutar & Grafik Gizli' : '',
                              !u.permissions.canCreateTables ? 'Tablo Açma Kapalı' : '',
                              !u.permissions.canManageUsers && u.role === 'assistant_manager' ? 'Personel/Maliyet Kilitli' : '',
                            ].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="text-right align-top whitespace-nowrap">
                        <div className="flex flex-wrap justify-end gap-1">
                          {canAssignComm && u.role !== 'admin' && (
                            <button onClick={() => setCommTargetUser(u)} className="crm-btn !py-1 !px-2 text-[11px]" title="Bu çalışana doğrudan anlaşma & komisyon % ata">
                              <Percent size={12} /> Komisyon / İş Ata
                            </button>
                          )}
                          {isAdmin && u.id !== user?.id && (
                            <button onClick={() => startPreviewAs(u.id)} className="crm-btn !py-1 !px-2 text-[11px]" title="Bu kullanıcının gözüyle canlı ekranı gör">
                              <Eye size={12} /> Gözüyle Gör
                            </button>
                          )}
                          {u.id !== user?.id && (isAdmin || (u.role !== 'admin' && u.role !== 'manager')) && (
                            <>
                              {u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now() && (
                                <button onClick={async () => { await apiFetch(`/api/users/${u.id}/unlock`, { method: 'POST' }); await refreshWorkspace(); flash('Kilit açıldı.') }} className="crm-btn crm-btn-ghost !py-1 !px-2 text-[11px]" style={{ color: 'var(--ok)' }}>Kilidi Aç</button>
                              )}
                              <button onClick={() => startEditUser(u)} className="crm-btn crm-btn-ghost !py-1 !px-2 text-[11px]">Düzenle</button>
                              <button onClick={async () => { if (confirm(`${u.username} silinsin mi?`)) { await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' }); refreshWorkspace() } }} className="crm-btn crm-btn-danger !p-1"><Trash2 size={13} /></button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {commTargetUser && (
        <CommissionModal
          preselectedUser={commTargetUser}
          onClose={() => setCommTargetUser(null)}
          onSaved={() => flash(`${commTargetUser.displayName} için anlaşma ve komisyon kaydedildi.`)}
        />
      )}

      {subTab === 'audit' && isAdmin && (
        <div className="overflow-x-auto">
          <table className="crm-table">
            <thead><tr><th>Zaman</th><th>Kullanıcı</th><th>İşlem</th><th>Kaynak</th><th>IP</th><th>Detay</th></tr></thead>
            <tbody>
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="font-mono-num text-xs text-[var(--text-subtle)]">{new Date(l.createdAt).toLocaleString('tr-TR')}</td>
                  <td className="text-xs font-mono-num">{l.actorUsername}</td>
                  <td className="text-xs">{l.action}</td>
                  <td className="text-xs">{l.resource}</td>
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