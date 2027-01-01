import React, { useEffect, useMemo, useState } from 'react'
import { Download, Folder, Plus, Search, Trash2, X } from 'lucide-react'
import { apiFetch, formatCurrency } from '../lib/api'
import { exportRowsToCSV } from '../lib/export'
import { useAuth } from '../context/AuthContext'
import { canSeeFinancials } from '../lib/permissions'
import { PermissionPicker } from '../components/PermissionPicker'
import type { AccessRule, Deal } from '../types/crm'

function toLocalInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const EMPTY_ACL: AccessRule = { scope: 'company', companyIds: [], roleAccess: {}, groupAccess: {}, userAccess: {} }

export function DealsPage() {
  const { user, companies, partnerships, users, activeCompanyId } = useAuth()
  const [deals, setDeals] = useState<Deal[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [activeFolder, setActiveFolder] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  const [form, setForm] = useState({
    folder: 'Genel',
    companyId: '',
    partnershipId: '',
    businessName: '',
    contactName: '',
    contactPhone: '',
    contactEmail: '',
    address: '',
    durationMonths: 6,
    durationDays: 180,
    startAt: toLocalInput(),
    endAt: toLocalInput(new Date(Date.now() + 180 * 86400_000).toISOString()),
    contractValue: 0,
    estimatedCost: 0,
    currency: 'TRY',
    status: 'active',
    assignedUserId: '',
    notes: '',
    acl: EMPTY_ACL,
  })

  const load = async () => {
    setLoading(true)
    try {
      setDeals(await apiFetch<Deal[]>('/api/deals'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const canCreate = user?.role === 'admin' || user?.permissions.canManageDeals
  const showMoney = canSeeFinancials(user)
  const compMap = Object.fromEntries(companies.map((c) => [c.id, c.name]))
  const userMap = Object.fromEntries(users.map((u) => [u.id, u.displayName]))

  const folders = useMemo(() => {
    const s = new Set<string>()
    deals.forEach((d) => s.add(d.folder || 'Genel'))
    return Array.from(s).sort()
  }, [deals])

  const filtered = useMemo(() => {
    return deals.filter((d) => {
      if (activeCompanyId && d.companyId !== activeCompanyId) return false
      if (activeFolder && d.folder !== activeFolder) return false
      if (statusFilter && d.computedStatus !== statusFilter) return false
      if (search) {
        const q = search.toLowerCase()
        const hay = `${d.businessName} ${d.contactName} ${d.contactPhone} ${d.folder} ${d.address} ${d.notes}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [deals, activeCompanyId, activeFolder, statusFilter, search])

  const openNew = () => {
    const now = new Date()
    const end = new Date(now.getTime() + 180 * 86400_000)
    setEditingId(null)
    setError('')
    setForm({
      folder: activeFolder || 'Genel',
      companyId: activeCompanyId || companies[0]?.id || '',
      partnershipId: '',
      businessName: '',
      contactName: '',
      contactPhone: '',
      contactEmail: '',
      address: '',
      durationMonths: 6,
      durationDays: 180,
      startAt: toLocalInput(now.toISOString()),
      endAt: toLocalInput(end.toISOString()),
      contractValue: 0,
      estimatedCost: 0,
      currency: 'TRY',
      status: 'active',
      assignedUserId: user?.id || '',
      notes: '',
      acl: EMPTY_ACL,
    })
    setModalOpen(true)
  }

  const openEdit = (d: Deal) => {
    setEditingId(d.id)
    setError('')
    setForm({
      folder: d.folder || 'Genel',
      companyId: d.companyId || '',
      partnershipId: d.partnershipId || '',
      businessName: d.businessName,
      contactName: d.contactName,
      contactPhone: d.contactPhone,
      contactEmail: d.contactEmail,
      address: d.address,
      durationMonths: d.durationMonths,
      durationDays: d.durationDays,
      startAt: toLocalInput(d.startAt),
      endAt: toLocalInput(d.endAt),
      contractValue: d.contractValue,
      estimatedCost: d.estimatedCost,
      currency: d.currency || 'TRY',
      status: d.status || 'active',
      assignedUserId: d.assignedUserId || '',
      notes: d.notes,
      acl: d.acl || EMPTY_ACL,
    })
    setModalOpen(true)
  }

  const applyMonths = (months: number) => {
    const start = new Date(form.startAt)
    const end = new Date(start)
    end.setMonth(end.getMonth() + months)
    const days = Math.max(Math.ceil((end.getTime() - start.getTime()) / 86400_000), 1)
    setForm({ ...form, durationMonths: months, durationDays: days, endAt: toLocalInput(end.toISOString()) })
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    try {
      const payload = {
        ...form,
        startAt: new Date(form.startAt).toISOString(),
        endAt: new Date(form.endAt).toISOString(),
        contractValue: Number(form.contractValue) || 0,
        estimatedCost: Number(form.estimatedCost) || 0,
        durationMonths: Number(form.durationMonths) || 1,
        durationDays: Number(form.durationDays) || 30,
      }
      if (editingId) {
        await apiFetch(`/api/deals/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) })
      } else {
        await apiFetch('/api/deals', { method: 'POST', body: JSON.stringify(payload) })
      }
      setModalOpen(false)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kaydedilemedi')
    }
  }

  const remove = async (id: string) => {
    if (!confirm('Bu anlaşma silinsin mi?')) return
    await apiFetch(`/api/deals/${id}`, { method: 'DELETE' })
    await load()
  }

  const handleExport = () => {
    exportRowsToCSV(
      ['Klasör', 'İş Yeri', 'Şirket', 'Yetkili', 'Telefon', 'Süre (Ay)', 'Süre (Gün)', 'Başlangıç', 'Bitiş', 'Kalan Gün', 'Tutar', 'Maliyet', 'Durum'],
      filtered.map((d) => [
        d.folder, d.businessName, compMap[d.companyId] || 'Genel', d.contactName, d.contactPhone,
        d.durationMonths, d.durationDays, new Date(d.startAt).toLocaleString('tr-TR'), new Date(d.endAt).toLocaleString('tr-TR'),
        d.remainingDays, d.contractValue, d.estimatedCost, d.computedStatus,
      ]),
      'anlasmalar'
    )
  }

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-subtle)]" />
            <input
              className="crm-input !pl-8 !w-64"
              placeholder="İş yeri, yetkili, telefon ara..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="crm-input !w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Tüm Durumlar</option>
            <option value="active">Aktif</option>
            <option value="expiring">Yakında Bitiyor (≤14 gün)</option>
            <option value="expired">Süresi Doldu</option>
            <option value="completed">Tamamlandı</option>
            <option value="draft">Taslak</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={handleExport} className="crm-btn text-xs">
            <Download size={14} /> CSV İndir
          </button>
          {canCreate && (
            <button onClick={openNew} className="crm-btn crm-btn-primary text-xs">
              <Plus size={14} /> Yeni İş Bağla / Anlaşma
            </button>
          )}
        </div>
      </div>

      {/* Folder Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-[var(--line)]">
        <button
          onClick={() => setActiveFolder('')}
          className="text-xs px-3 py-1.5 rounded-md cursor-pointer flex items-center gap-1.5 shrink-0"
          style={{
            background: activeFolder === '' ? 'var(--accent-soft)' : 'transparent',
            color: activeFolder === '' ? 'var(--accent)' : 'var(--text-muted)',
          }}
        >
          <Folder size={13} /> Tüm Klasörler ({deals.length})
        </button>
        {folders.map((f) => (
          <button
            key={f}
            onClick={() => setActiveFolder(f)}
            className="text-xs px-3 py-1.5 rounded-md cursor-pointer flex items-center gap-1.5 shrink-0"
            style={{
              background: activeFolder === f ? 'var(--accent-soft)' : 'transparent',
              color: activeFolder === f ? 'var(--accent)' : 'var(--text-muted)',
            }}
          >
            <Folder size={13} /> {f} ({deals.filter((d) => d.folder === f).length})
          </button>
        ))}
      </div>

      {/* SQL-style Deals Table */}
      {loading ? (
        <div className="py-10 text-sm text-[var(--text-subtle)]">Yükleniyor...</div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center text-sm text-[var(--text-subtle)]">
          Bu filtrede anlaşma kaydı bulunamadı.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="crm-table">
            <thead>
              <tr>
                <th>Klasör / İş Yeri</th>
                <th>İletişim</th>
                <th>Bağlı Şirket</th>
                <th>Süre</th>
                <th>Başlangıç — Bitiş</th>
                <th>Kalan Süre & İlerleme</th>
                {showMoney && <th className="text-right">Anlaşma / Maliyet</th>}
                <th className="text-right">İşlem</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((d) => {
                const badgeColor =
                  d.computedStatus === 'expired' ? 'var(--danger)' :
                  d.computedStatus === 'expiring' ? 'var(--warn)' :
                  d.computedStatus === 'completed' ? 'var(--text-subtle)' : 'var(--ok)'
                const badgeBg =
                  d.computedStatus === 'expired' ? 'var(--danger-bg)' :
                  d.computedStatus === 'expiring' ? 'var(--warn-bg)' :
                  d.computedStatus === 'completed' ? 'var(--surface-2)' : 'var(--ok-bg)'
                return (
                  <tr key={d.id}>
                    <td>
                      <div className="font-medium">{d.businessName}</div>
                      <div className="text-xs text-[var(--text-subtle)]">{d.folder} · {d.address || 'Adres girilmedi'}</div>
                    </td>
                    <td>
                      <div className="text-xs font-medium">{d.contactName || '—'}</div>
                      <div className="text-xs text-[var(--text-subtle)] font-mono-num">{d.contactPhone}</div>
                    </td>
                    <td>
                      <div className="text-xs">{compMap[d.companyId] || 'Genel'}</div>
                      {d.assignedUserId && <div className="text-[11px] text-[var(--text-subtle)]">{userMap[d.assignedUserId]}</div>}
                    </td>
                    <td className="font-mono-num text-xs whitespace-nowrap">
                      <div>{d.durationMonths} ay</div>
                      <div className="text-[var(--text-subtle)]">{d.durationDays} gün</div>
                    </td>
                    <td className="font-mono-num text-xs whitespace-nowrap">
                      <div>{new Date(d.startAt).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</div>
                      <div className="text-[var(--text-subtle)]">{new Date(d.endAt).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</div>
                    </td>
                    <td className="min-w-[155px]">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="px-1.5 py-0.5 rounded font-mono-num" style={{ background: badgeBg, color: badgeColor }}>
                          {d.computedStatus === 'expired' ? 'Bitti' : `${d.remainingDays}g ${d.remainingHours}s`}
                        </span>
                        <span className="font-mono-num text-[11px] text-[var(--text-subtle)]">%{d.progressPercent}</span>
                      </div>
                      <div className="h-1 rounded-full bg-[var(--surface-2)] overflow-hidden">
                        <div className="h-full" style={{ width: `${d.progressPercent}%`, background: badgeColor }} />
                      </div>
                    </td>
                    {showMoney && (
                      <td className="text-right font-mono-num whitespace-nowrap">
                        <div className="font-medium">{formatCurrency(d.contractValue, d.currency)}</div>
                        {d.estimatedCost > 0 && (
                          <div className="text-[11px] text-[var(--text-subtle)]">Maliyet: {formatCurrency(d.estimatedCost, d.currency)}</div>
                        )}
                      </td>
                    )}
                    <td className="text-right whitespace-nowrap">
                      {(d.accessLevel === 'edit' || d.accessLevel === 'manage') && (
                        <button onClick={() => openEdit(d)} className="crm-btn crm-btn-ghost !py-1 !px-2 text-xs">
                          Düzenle
                        </button>
                      )}
                      {d.accessLevel === 'manage' && (
                        <button onClick={() => remove(d.id)} className="crm-btn crm-btn-danger !p-1.5" title="Sil">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={() => setModalOpen(false)}>
          <form
            onSubmit={save}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[var(--surface)] border border-[var(--line)] rounded-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
              <h3 className="font-semibold">{editingId ? 'Anlaşmayı Düzenle' : 'Yeni İş Bağlama / Anlaşma'}</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="crm-btn crm-btn-ghost !p-1">
                <X size={16} />
              </button>
            </div>

            {error && <div className="text-xs px-3 py-2 rounded" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>{error}</div>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">İş Yeri Adı *</label>
                <input required className="crm-input" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Klasör Adı</label>
                <input className="crm-input" placeholder="Örn: 2027 Bayilik" value={form.folder} onChange={(e) => setForm({ ...form, folder: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Bağlı Şirket</label>
                <select className="crm-input" value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })}>
                  <option value="">Genel</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Ortaklık (Opsiyonel)</label>
                <select className="crm-input" value={form.partnershipId} onChange={(e) => setForm({ ...form, partnershipId: e.target.value })}>
                  <option value="">Yok</option>
                  {partnerships.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Yetkili Kişi</label>
                <input className="crm-input" value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Telefon</label>
                <input className="crm-input" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">E-Posta</label>
                <input type="email" className="crm-input" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Sorumlu Personel</label>
                <select className="crm-input" value={form.assignedUserId} onChange={(e) => setForm({ ...form, assignedUserId: e.target.value })}>
                  <option value="">Seçilmedi</option>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Adres / İş Yeri Bilgisi</label>
              <input className="crm-input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--line)]">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Hızlı Süre (Ay)</label>
                <input
                  type="number"
                  min={1}
                  className="crm-input font-mono-num"
                  value={form.durationMonths}
                  onChange={(e) => applyMonths(Math.max(1, Number(e.target.value)))}
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Başlangıç Tarih & Saat</label>
                <input type="datetime-local" required className="crm-input font-mono-num" value={form.startAt} onChange={(e) => setForm({ ...form, startAt: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Bitiş Tarih & Saat</label>
                <input type="datetime-local" required className="crm-input font-mono-num" value={form.endAt} onChange={(e) => setForm({ ...form, endAt: e.target.value })} />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Anlaşma Tutarı</label>
                <input type="number" step="0.01" className="crm-input font-mono-num" value={form.contractValue} onChange={(e) => setForm({ ...form, contractValue: Number(e.target.value) })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Tahmini Maliyet</label>
                <input type="number" step="0.01" className="crm-input font-mono-num" value={form.estimatedCost} onChange={(e) => setForm({ ...form, estimatedCost: Number(e.target.value) })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Para Birimi</label>
                <select className="crm-input" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                  <option value="TRY">TRY (₺)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Durum</label>
                <select className="crm-input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="active">Aktif</option>
                  <option value="draft">Taslak</option>
                  <option value="completed">Tamamlandı</option>
                  <option value="cancelled">İptal</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Anlaşma Notları</label>
              <textarea rows={2} className="crm-input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>

            <PermissionPicker value={form.acl} onChange={(acl) => setForm({ ...form, acl })} />

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--line)]">
              <button type="button" onClick={() => setModalOpen(false)} className="crm-btn">İptal</button>
              <button type="submit" className="crm-btn crm-btn-primary">Kaydet</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}