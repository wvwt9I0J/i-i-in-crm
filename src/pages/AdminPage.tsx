import React, { useEffect, useState } from 'react'
import { Building2, Eye, EyeOff, Layers, Plus, ShieldAlert, Trash2, Users } from 'lucide-react'
import { apiFetch } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { enforceClientRoleCeiling, PERM_PRESETS, roleLabel, summarizeAccess } from '../lib/permissions'
import { PermissionMatrixEditor, RoleGuideStrip } from '../components/RoleGuideCard'
import { AdminCompaniesTab, AdminGroupsTab } from '../components/AdminCompanyGroups'
import type { AuditLog, Role, User } from '../types/crm'

export function AdminPage() {
  const { user, companies, groups, users, refreshWorkspace, startPreviewAs } = useAuth()
  const isAdmin = user?.role === 'admin'
  const [subTab, setSubTab] = useState<'users' | 'groups' | 'companies' | 'audit'>('users')
  const [showRoleGuide, setShowRoleGuide] = useState(true)
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([])
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const [editUserId, setEditUserId] = useState<string | null>(null)
  const [changePassMode, setChangePassMode] = useState(false)
  const [showUserPass, setShowUserPass] = useState(false)
  const [userForm, setUserForm] = useState({
    username: '',
    password: '',
    confirmPassword: '',
    displayName: '',
    title: '',
    role: 'employee' as Role,
    employmentType: 'company' as 'company' | 'shared',
    companyIds: [] as string[],
    groupIds: [] as string[],
    permissions: PERM_PRESETS.employee_view.perms,
  })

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
    setEditUserId(null)
    setChangePassMode(false)
    setShowUserPass(false)
    setUserForm({
      username: '', password: '', confirmPassword: '', displayName: '', title: '',
      role: 'employee', employmentType: 'company',
      companyIds: companies[0] ? [companies[0].id] : [], groupIds: [],
      permissions: PERM_PRESETS.employee_view.perms,
    })
  }

  const flash = (ok: string) => { setErr(''); setMsg(ok); setTimeout(() => setMsg(''), 3500) }
  const fail = (e: unknown) => { setMsg(''); setErr(e instanceof Error ? e.message : 'İşlem başarısız') }
  const toggleArr = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id])

  const pickCompany = (cid: string) => {
    if (userForm.employmentType === 'company') setUserForm({ ...userForm, companyIds: [cid] })
    else setUserForm({ ...userForm, companyIds: toggleArr(userForm.companyIds, cid) })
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
            displayName: userForm.displayName, title: userForm.title, role: userForm.role,
            employmentType: userForm.employmentType, companyIds: userForm.companyIds,
            groupIds: userForm.groupIds, permissions: cleanPerms,
            newPassword: changePassMode ? userForm.password : undefined,
          }),
        })
        flash(changePassMode ? `${userForm.username} şifresi güncellendi.` : `${userForm.username} yetkileri ve şirket bağlantısı güncellendi.`)
      } else {
        await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            username: userForm.username.trim(), password: userForm.password,
            displayName: userForm.displayName, title: userForm.title, role: userForm.role,
            employmentType: userForm.employmentType, companyIds: userForm.companyIds,
            groupIds: userForm.groupIds, permissions: cleanPerms,
          }),
        })
        flash(`${userForm.username.trim()} oluşturuldu ve yetkileri uygulandı.`)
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
      username: u.username, password: '', confirmPassword: '',
      displayName: u.displayName, title: u.title, role: u.role,
      employmentType: u.employmentType, companyIds: u.companyIds || [],
      groupIds: u.groupIds || [], permissions: enforceClientRoleCeiling(u.role, u.permissions),
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
        <div className="flex flex-wrap items-center gap-1">
          <button onClick={() => setSubTab('users')} className="px-3.5 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 cursor-pointer" style={{ background: subTab === 'users' ? 'var(--accent-soft)' : 'transparent', color: subTab === 'users' ? 'var(--accent)' : 'var(--text-muted)' }}>
            <Users size={14} /> Kullanıcılar & Yetkiler ({users.length})
          </button>
          <button onClick={() => setSubTab('groups')} className="px-3.5 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 cursor-pointer" style={{ background: subTab === 'groups' ? 'var(--accent-soft)' : 'transparent', color: subTab === 'groups' ? 'var(--accent)' : 'var(--text-muted)' }}>
            <Layers size={14} /> Eleman Grupları / Klasman ({groups.length})
          </button>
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
      {subTab === 'groups' && <AdminGroupsTab onFlash={flash} onFail={fail} />}

      {subTab === 'users' && (
        <div className="grid grid-cols-1 xl:grid-cols-[460px_1fr] gap-8">
          <form onSubmit={saveUser} autoComplete="off" className="space-y-3.5 pb-6 xl:border-r xl:border-[var(--line)] xl:pr-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{editUserId ? `Düzenle: ${userForm.username}` : 'Yeni Personel / Rol Oluştur'}</h2>
              {editUserId && <button type="button" onClick={resetUserForm} className="text-xs text-[var(--text-subtle)] underline cursor-pointer">Yeni Ekleme Moduna Dön</button>}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2">
                <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Kullanıcı Adı *</label>
                <input required disabled={Boolean(editUserId)} autoComplete="off" name="crm_new_username" className="crm-input font-mono-num" placeholder="Örn: ahmet_satis" value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value.replace(/\s+/g, '') })} />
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
              <div>
                <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Ad Soyad *</label>
                <input required className="crm-input" value={userForm.displayName} onChange={(e) => setUserForm({ ...userForm, displayName: e.target.value })} />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Ünvan / Görev</label>
                <input className="crm-input" placeholder="Örn: Satış Temsilcisi" value={userForm.title} onChange={(e) => setUserForm({ ...userForm, title: e.target.value })} />
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--line)] space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">1. Rol *</label>
                  <select className="crm-input" value={userForm.role} onChange={(e) => {
                    const r = e.target.value as Role
                    const preset = r === 'manager' || r === 'admin' ? PERM_PRESETS.manager.perms : r === 'accountant' ? PERM_PRESETS.accountant.perms : PERM_PRESETS.employee_view.perms
                    setUserForm({ ...userForm, role: r, permissions: enforceClientRoleCeiling(r, preset) })
                  }}>
                    <option value="employee">Eleman (Tablo/Görev açamaz, ₺ gizli)</option>
                    <option value="accountant">Muhasebeci (Maliyet + Excel + Rapor)</option>
                    {isAdmin && <option value="manager">Müdür (Şirket Tam Yönetim)</option>}
                    {isAdmin && <option value="admin">Sistem Yöneticisi (Tüm Şirketler)</option>}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">2. Şirket Bağlantı Tipi *</label>
                  <select className="crm-input" disabled={userForm.role === 'admin'} value={userForm.employmentType} onChange={(e) => {
                    const nt = e.target.value as 'company' | 'shared'
                    setUserForm({ ...userForm, employmentType: nt, companyIds: nt === 'company' ? userForm.companyIds.slice(0, 1) : userForm.companyIds })
                  }}>
                    <option value="company">Tek İşletme Çalışanı (İzole)</option>
                    <option value="shared">Ortak Çalışan (Çoklu Şirket)</option>
                  </select>
                </div>
              </div>

              {userForm.role !== 'admin' && companies.length > 0 && (
                <div>
                  <div className="text-[11px] font-medium text-[var(--text-muted)] mb-1.5">
                    3. Hangi Şirkete Bağlanacak? * <span className="font-normal text-[var(--text-subtle)]">({userForm.employmentType === 'company' ? '1 şirket seçin' : 'çoklu seçim'})</span>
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

              {groups.length > 0 && (
                <div>
                  <div className="text-[11px] font-medium text-[var(--text-muted)] mb-1.5">4. Eleman Grubu / Klasman</div>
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

            <PermissionMatrixEditor
              actor={user}
              role={userForm.role}
              employmentType={userForm.employmentType}
              companyIds={userForm.companyIds}
              groupIds={userForm.groupIds}
              permissions={userForm.permissions}
              companies={companies}
              groups={groups}
              onSelectPreset={(r, perms) => setUserForm({ ...userForm, role: r, permissions: perms })}
              onChangePermissions={(permissions) => setUserForm({ ...userForm, permissions })}
            />

            <button type="submit" className="crm-btn crm-btn-primary text-xs w-full !py-2">
              <Plus size={14} /> {editUserId ? 'Değişiklikleri Kaydet' : 'Kullanıcıyı Oluştur'}
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Kullanıcı</th>
                  <th>Rol & Şirket Sınırı</th>
                  <th>Gördüğü / Kapalı Alanlar</th>
                  <th className="text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const sum = summarizeAccess(u.role, u.employmentType, u.companyIds || [], u.groupIds || [], u.permissions, companies, groups)
                  return (
                    <tr key={u.id}>
                      <td className="align-top">
                        <div className="font-medium text-sm flex items-center gap-1.5">
                          <span>{u.displayName}</span>
                          {u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now() && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>Kilitli</span>
                          )}
                        </div>
                        <div className="text-xs font-mono-num text-[var(--text-subtle)]"><strong>{u.username}</strong> {u.title && `· ${u.title}`}</div>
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
                        {u.role !== 'admin' && !u.permissions.canViewFinancials && (
                          <div className="text-[10px] mt-1" style={{ color: 'var(--danger)' }}>₺ Tutar & Gelir Grafiği Gizli · Tablo Açma Kapalı</div>
                        )}
                      </td>
                      <td className="text-right align-top whitespace-nowrap">
                        <div className="flex flex-wrap justify-end gap-1">
                          {isAdmin && u.id !== user?.id && (
                            <button onClick={() => startPreviewAs(u.id)} className="crm-btn !py-1 !px-2 text-[11px]" title="Bu kullanıcının gözüyle canlı ekranı gör">
                              <Eye size={12} /> Gözüyle Gör
                            </button>
                          )}
                          {u.id !== user?.id && (isAdmin || u.role !== 'admin') && (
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

      {subTab === 'audit' && isAdmin && (
        <div className="overflow-x-auto">
          <table className="crm-table">
            <thead><tr><th>Zaman</th><th>Kullanıcı</th><th>İşlem</th><th>Kaynak</th><th>IP</th><th>Detay</th></tr></thead>
            <tbody>
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="font-mono-num text-xs text-[var(--text-muted)] whitespace-nowrap">{new Date(l.createdAt).toLocaleString('tr-TR')}</td>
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