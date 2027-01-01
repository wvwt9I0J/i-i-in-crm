import React, { useState } from 'react'
import { Building2, Link2, Plus, Trash2 } from 'lucide-react'
import { apiFetch } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { DEPARTMENTS, departmentLabel, roleLabel } from '../lib/permissions'
import type { Group, User } from '../types/crm'

interface Props {
  onFlash: (msg: string) => void
  onFail: (err: unknown) => void
}

export function AdminCompaniesTab({ onFlash, onFail }: Props) {
  const { companies, partnerships, users, refreshWorkspace } = useAuth()
  const [compForm, setCompForm] = useState({ name: '', code: '', sector: '', phone: '', address: '' })
  const [partForm, setPartForm] = useState({ name: '', companyIds: [] as string[], notes: '' })
  const compMap = Object.fromEntries(companies.map((c) => [c.id, c.name]))
  const toggleArr = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id])

  const createCompany = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await apiFetch('/api/companies', { method: 'POST', body: JSON.stringify(compForm) })
      setCompForm({ name: '', code: '', sector: '', phone: '', address: '' })
      await refreshWorkspace()
      onFlash('Şirket oluşturuldu.')
    } catch (e) { onFail(e) }
  }

  const createPartnership = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await apiFetch('/api/partnerships', { method: 'POST', body: JSON.stringify(partForm) })
      setPartForm({ name: '', companyIds: [], notes: '' })
      await refreshWorkspace()
      onFlash('Ortaklık bağlantısı kuruldu.')
    } catch (e) { onFail(e) }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
      <div className="space-y-4">
        <h2 className="text-sm font-semibold flex items-center gap-2"><Building2 size={15} /> İşletme / Şirket Oluştur</h2>
        <form onSubmit={createCompany} className="space-y-3 pb-5 border-b border-[var(--line)]">
          <div className="grid grid-cols-2 gap-2.5">
            <input required className="crm-input" placeholder="Şirket / İşletme Adı *" value={compForm.name} onChange={(e) => setCompForm({ ...compForm, name: e.target.value })} />
            <input className="crm-input" placeholder="Kısa Kod (03, BDY)" value={compForm.code} onChange={(e) => setCompForm({ ...compForm, code: e.target.value })} />
            <input className="crm-input" placeholder="Sektör" value={compForm.sector} onChange={(e) => setCompForm({ ...compForm, sector: e.target.value })} />
            <input className="crm-input" placeholder="Telefon" value={compForm.phone} onChange={(e) => setCompForm({ ...compForm, phone: e.target.value })} />
          </div>
          <input className="crm-input" placeholder="Adres" value={compForm.address} onChange={(e) => setCompForm({ ...compForm, address: e.target.value })} />
          <button type="submit" className="crm-btn crm-btn-primary text-xs"><Plus size={14} /> Şirketi Kaydet</button>
        </form>
        <div className="divide-y divide-[var(--line)]">
          {companies.map((c) => {
            const staffCount = users.filter((u) => (u.companyIds || []).includes(c.id)).length
            return (
              <div key={c.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-sm">{c.name} {c.code && <span className="font-mono-num text-xs text-[var(--text-subtle)]">({c.code})</span>}</div>
                  <div className="text-xs text-[var(--text-subtle)]">{staffCount} bağlı personel · {c.sector || 'Sektör belirtilmedi'}</div>
                </div>
                <button onClick={async () => { if (confirm(`${c.name} silinsin mi?`)) { await apiFetch(`/api/companies/${c.id}`, { method: 'DELETE' }); refreshWorkspace() } }} className="crm-btn crm-btn-danger !p-1.5">
                  <Trash2 size={14} />
                </button>
              </div>
            )
          })}
          {companies.length === 0 && <div className="py-6 text-xs text-[var(--text-subtle)]">Henüz işletme eklenmedi.</div>}
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-sm font-semibold flex items-center gap-2"><Link2 size={15} /> Şirket Bağlama (Ortaklık Kur)</h2>
        <form onSubmit={createPartnership} className="space-y-3 pb-5 border-b border-[var(--line)]">
          <input required className="crm-input" placeholder="Ortaklık Adı *" value={partForm.name} onChange={(e) => setPartForm({ ...partForm, name: e.target.value })} />
          <div className="flex flex-wrap gap-2">
            {companies.map((c) => {
              const active = partForm.companyIds.includes(c.id)
              return (
                <button type="button" key={c.id} onClick={() => setPartForm({ ...partForm, companyIds: toggleArr(partForm.companyIds, c.id) })} className="text-xs px-3 py-1.5 rounded border cursor-pointer" style={{ borderColor: active ? 'var(--accent)' : 'var(--line)', background: active ? 'var(--accent-soft)' : 'transparent', color: active ? 'var(--accent)' : 'var(--text-muted)' }}>
                  {c.name}
                </button>
              )
            })}
          </div>
          <input className="crm-input" placeholder="Not" value={partForm.notes} onChange={(e) => setPartForm({ ...partForm, notes: e.target.value })} />
          <button type="submit" disabled={partForm.companyIds.length < 2} className="crm-btn crm-btn-primary text-xs"><Link2 size={14} /> Ortaklığı Bağla</button>
        </form>
        <div className="divide-y divide-[var(--line)]">
          {partnerships.map((p) => (
            <div key={p.id} className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-sm">{p.name}</div>
                <div className="text-xs text-[var(--text-muted)]">Bağlı İşletmeler: {p.companyIds.map((id) => compMap[id]).filter(Boolean).join(' ↔ ')}</div>
              </div>
              <button onClick={async () => { if (confirm('Ortaklık kaldırılsın mı?')) { await apiFetch(`/api/partnerships/${p.id}`, { method: 'DELETE' }); refreshWorkspace() } }} className="crm-btn crm-btn-danger !p-1.5">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function AdminGroupsTab({ onFlash, onFail }: Props) {
  const { companies, groups, users, refreshWorkspace } = useAuth()
  const [grpForm, setGrpForm] = useState({ name: '', department: '', companyId: '', color: '#0f766e', description: '' })
  const compMap = Object.fromEntries(companies.map((c) => [c.id, c.name]))

  const createGroup = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await apiFetch('/api/groups', { method: 'POST', body: JSON.stringify(grpForm) })
      setGrpForm({ name: '', department: '', companyId: '', color: '#0f766e', description: '' })
      await refreshWorkspace()
      onFlash('Eleman grubu (klasman) oluşturuldu.')
    } catch (e) { onFail(e) }
  }

  const quickCreateDeptGroup = async (deptCode: string) => {
    const dep = DEPARTMENTS.find((d) => d.code === deptCode)
    if (!dep) return
    try {
      await apiFetch('/api/groups', {
        method: 'POST',
        body: JSON.stringify({
          name: dep.defaultGroupName,
          department: dep.code,
          companyId: grpForm.companyId,
          color: dep.color,
          description: `${dep.label} birimi standart klasman grubu`,
        }),
      })
      await refreshWorkspace()
      onFlash(`${dep.defaultGroupName} oluşturuldu.`)
    } catch (e) { onFail(e) }
  }

  const toggleUserInGroup = async (target: User, group: Group) => {
    const has = (target.groupIds || []).includes(group.id)
    try {
      await apiFetch(`/api/groups/${group.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ userId: target.id, member: !has }),
      })
      await refreshWorkspace()
      onFlash(has ? `${target.displayName}, "${group.name}" grubundan çıkarıldı.` : `${target.displayName}, "${group.name}" grubuna eklendi.`)
    } catch (e) { onFail(e) }
  }

  const existingKeys = new Set(groups.map((g) => `${g.companyId || ''}:${g.department || g.name.toLowerCase()}`))
  const missingQuickDepts = DEPARTMENTS.filter((d) => d.code !== 'yonetim' && !existingKeys.has(`${grpForm.companyId}:${d.code}`) && !existingKeys.has(`${grpForm.companyId}:${d.defaultGroupName.toLowerCase()}`))

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-8">
      <div className="space-y-4">
        <form onSubmit={createGroup} className="space-y-3">
          <h2 className="text-sm font-semibold">Yeni Eleman Grubu (Klasman)</h2>
          <p className="text-xs text-[var(--text-subtle)]">Standart departman seçerek SQL ve yetki gruplarını temiz tutabilirsiniz. Yeni personel eklerken görevine göre otomatik bu gruplara atanır.</p>
          <div>
            <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Bağlı Şirket</label>
            <select className="crm-input" value={grpForm.companyId} onChange={(e) => setGrpForm({ ...grpForm, companyId: e.target.value })}>
              <option value="">Ortak Grup (Tüm Ortaklık)</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Standart Departman (Önerilen)</label>
            <select
              className="crm-input"
              value={grpForm.department}
              onChange={(e) => {
                const dep = DEPARTMENTS.find((d) => d.code === e.target.value)
                setGrpForm({
                  ...grpForm,
                  department: e.target.value,
                  name: dep ? dep.defaultGroupName : grpForm.name,
                  color: dep ? dep.color : grpForm.color,
                  description: dep ? `${dep.label} birimi standart klasman grubu` : grpForm.description,
                })
              }}
            >
              <option value="">Özel Grup (Departman Bağımsız)</option>
              {DEPARTMENTS.map((d) => (
                <option key={d.code} value={d.code}>{d.label} ({d.defaultGroupName})</option>
              ))}
            </select>
          </div>
          <input required className="crm-input" placeholder="Grup / Klasman Adı *" value={grpForm.name} onChange={(e) => setGrpForm({ ...grpForm, name: e.target.value })} />
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--text-muted)]">Grup Rengi:</span>
            <input type="color" value={grpForm.color} onChange={(e) => setGrpForm({ ...grpForm, color: e.target.value })} className="h-7 w-10 bg-transparent border-0 cursor-pointer" />
          </div>
          <input className="crm-input" placeholder="Kısa görev açıklaması" value={grpForm.description} onChange={(e) => setGrpForm({ ...grpForm, description: e.target.value })} />
          <button type="submit" className="crm-btn crm-btn-primary text-xs"><Plus size={14} /> Grubu Oluştur</button>
        </form>

        {missingQuickDepts.length > 0 && (
          <div className="pt-4 border-t border-[var(--line)] space-y-2">
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Tek Tıkla Standart Birim Grubu Ekle ({compMap[grpForm.companyId] || 'Ortak'}):</div>
            <div className="flex flex-wrap gap-1.5">
              {missingQuickDepts.map((d) => (
                <button
                  key={d.code}
                  type="button"
                  onClick={() => quickCreateDeptGroup(d.code)}
                  className="text-[11px] px-2.5 py-1 rounded border border-[var(--line)] hover:border-[var(--accent)] cursor-pointer flex items-center gap-1.5"
                >
                  <span className="w-2 h-2 rounded-full" style={{ background: d.color }} />+ {d.defaultGroupName}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
        {groups.map((g) => {
          const nonAdmins = users.filter((u) => u.role !== 'admin')
          const members = nonAdmins.filter((u) => (u.groupIds || []).includes(g.id))
          return (
            <div key={g.id} className="py-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ background: g.color }} />
                  <div>
                    <div className="font-medium text-sm flex flex-wrap items-center gap-1.5">
                      <span>{g.name}</span>
                      <span className="text-xs font-mono-num text-[var(--text-subtle)]">({members.length} üye)</span>
                      {g.department && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)] font-mono-num">
                          {departmentLabel(g.department) || g.department}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-subtle)]">{compMap[g.companyId] || 'Ortak Grup'} {g.description && `· ${g.description}`}</div>
                  </div>
                </div>
                <button onClick={async () => { if (confirm(`${g.name} silinsin mi?`)) { await apiFetch(`/api/groups/${g.id}`, { method: 'DELETE' }); refreshWorkspace() } }} className="crm-btn crm-btn-danger !p-1.5">
                  <Trash2 size={14} />
                </button>
              </div>
              {nonAdmins.length > 0 && (
                <div>
                  <div className="text-[11px] text-[var(--text-subtle)] mb-1.5">Gruba Üye Ekle / Çıkar:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {nonAdmins.map((u) => {
                      const inGroup = (u.groupIds || []).includes(g.id)
                      return (
                        <button key={u.id} type="button" onClick={() => toggleUserInGroup(u, g)} className="text-xs px-2.5 py-1 rounded border cursor-pointer" style={{ borderColor: inGroup ? g.color : 'var(--line)', background: inGroup ? 'var(--accent-soft)' : 'transparent', color: inGroup ? 'var(--text)' : 'var(--text-muted)' }}>
                          {inGroup ? '✓ ' : '+ '}{u.displayName} ({u.title || roleLabel(u.role)})
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )
        })}
        {groups.length === 0 && <div className="py-8 text-xs text-[var(--text-subtle)]">Henüz eleman grubu oluşturulmadı. Soldan standart birim gruplarını tek tıkla ekleyebilirsiniz.</div>}
      </div>
    </div>
  )
}