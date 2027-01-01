import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Clock, Download, ExternalLink, FileText, Folder, Globe, Instagram, Percent, Plus, Search, Trash2 } from 'lucide-react'
import { apiFetch, formatCurrency } from '../lib/api'
import { exportRowsToCSV } from '../lib/export'
import { portalStreamUrl } from '../lib/portal'
import { useAuth } from '../context/AuthContext'
import { canManageCommissions, canSeeCommissions, canSeeFinancials, canSubmitDeals } from '../lib/permissions'
import { CommissionModal } from '../components/CommissionModal'
import { DealFormModal } from '../components/DealFormModal'
import type { CommissionSummary, Deal } from '../types/crm'

export function DealsPage() {
  const { user, companies, users, activeCompanyId } = useAuth()
  const [deals, setDeals] = useState<Deal[]>([])
  const [summary, setSummary] = useState<CommissionSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [activeFolder, setActiveFolder] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [approvalFilter, setApprovalFilter] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null)
  const [commDeal, setCommDeal] = useState<Deal | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const [dl, sm] = await Promise.all([
        apiFetch<Deal[]>('/api/deals').catch(() => []),
        apiFetch<CommissionSummary>('/api/commissions/summary').catch(() => null),
      ])
      setDeals(dl)
      setSummary(sm)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [user?.id])

  const isEmp = user?.role === 'employee'
  const canManage = user?.role === 'admin' || Boolean(user?.permissions.canManageDeals)
  const canSubmit = canSubmitDeals(user)
  const canEditComm = canManageCommissions(user)
  const showCompanyComm = canSeeCommissions(user)
  const showMoney = canSeeFinancials(user) || isEmp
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
      if (approvalFilter && (d.approvalStatus || 'approved') !== approvalFilter) return false
      if (search) {
        const q = search.toLowerCase()
        const hay = `${d.businessName} ${d.website || ''} ${d.instagram || ''} ${d.contactName} ${d.contactPhone} ${d.folder} ${d.salespersonName || ''} ${d.notes}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [deals, activeCompanyId, activeFolder, statusFilter, approvalFilter, search])

  const remove = async (id: string) => {
    if (!confirm('Bu anlaşma silinsin mi?')) return
    await apiFetch(`/api/deals/${id}`, { method: 'DELETE' })
    await load()
  }

  const handleExport = () => {
    exportRowsToCSV(
      ['Klasör', 'İş Yeri', 'Web', 'Instagram', 'Şirket', 'Satış Personeli', 'Onay', 'Süre (Ay)', 'Kalan Ay', 'Tutar', 'Komisyon %', 'Komisyon Toplam', 'Komisyon Aylık'],
      filtered.map((d) => [
        d.folder, d.businessName, d.website || '', d.instagram || '', compMap[d.companyId] || '',
        d.salespersonName || userMap[d.salespersonId || ''] || '', d.approvalStatus || 'approved',
        d.commissionMonths || d.durationMonths, d.remainingMonths ?? 0,
        d.contractValue, d.commissionRate || 0, d.employeeCommissionTotal || 0, d.employeeCommissionMonthly || 0,
      ]),
      'anlasmalar_komisyon'
    )
  }

  const pendingCount = deals.filter((d) => d.approvalStatus === 'pending').length

  return (
    <div className="space-y-6">
      {/* Role-Aware Commission & Portfolio Summary Strip */}
      {summary && (
        <section className="grid grid-cols-2 lg:grid-cols-4 border-y border-[var(--line)] divide-y lg:divide-y-0 lg:divide-x divide-[var(--line)]">
          {summary.scope === 'self' ? (
            <>
              <div className="py-4 pr-4">
                <div className="text-[11px] text-[var(--text-subtle)]">Toplam Komisyonum</div>
                <div className="text-xl font-semibold font-mono-num mt-1" style={{ color: 'var(--ok)' }}>
                  {formatCurrency(summary.myTotalCommission || 0)}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">{summary.myApprovedCount || 0} onaylı anlaşma</div>
              </div>
              <div className="py-4 lg:px-4">
                <div className="text-[11px] text-[var(--text-subtle)]">Aylık Komisyonum</div>
                <div className="text-xl font-semibold font-mono-num mt-1">{formatCurrency(summary.myMonthlyCommission || 0)}</div>
                <div className="text-[11px] text-[var(--text-muted)]">Devam eden sözleşmeler</div>
              </div>
              <div className="py-4 lg:px-4">
                <div className="text-[11px] text-[var(--text-subtle)]">Müdür Onayı Bekleyen</div>
                <div className="text-xl font-semibold font-mono-num mt-1" style={{ color: (summary.myPendingCount || 0) > 0 ? 'var(--warn)' : undefined }}>
                  {summary.myPendingCount || 0}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">Gönderdiğim portföyler</div>
              </div>
              <div className="py-4 lg:pl-4">
                <div className="text-[11px] text-[var(--text-subtle)]">Bağladığım Toplam Hacim</div>
                <div className="text-xl font-semibold font-mono-num mt-1">{formatCurrency(summary.myApprovedVolume || 0)}</div>
                <div className="text-[11px] text-[var(--text-muted)]">Yalnızca bana ait (gizli)</div>
              </div>
            </>
          ) : summary.scope === 'company' || summary.scope === 'all' ? (
            <>
              <div className="py-4 pr-4">
                <div className="text-[11px] text-[var(--text-subtle)]">Onay Bekleyen Portföy</div>
                <div className="text-xl font-semibold font-mono-num mt-1" style={{ color: pendingCount > 0 ? 'var(--warn)' : undefined }}>
                  {pendingCount}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">{summary.approvedDealsCount || 0} onaylı anlaşma</div>
              </div>
              <div className="py-4 lg:px-4">
                <div className="text-[11px] text-[var(--text-subtle)]">Çalışan Komisyonları</div>
                <div className="text-xl font-semibold font-mono-num mt-1">{formatCurrency(summary.totalEmployeeCommissions || 0)}</div>
                <div className="text-[11px] text-[var(--text-muted)]">Aylık: {formatCurrency(summary.monthlyEmployeeCommissions || 0)}</div>
              </div>
              <div className="py-4 lg:px-4">
                <div className="text-[11px] text-[var(--text-subtle)]">Müdür Net Havuzu</div>
                <div className="text-xl font-semibold font-mono-num mt-1">{formatCurrency(summary.totalManagerPool || 0)}</div>
                <div className="text-[11px] text-[var(--text-muted)]">Aylık: {formatCurrency(summary.monthlyManagerPool || 0)}</div>
              </div>
              <div className="py-4 lg:pl-4">
                <div className="text-[11px] text-[var(--text-subtle)]">{user?.role === 'manager' ? 'Benim Müdür Payım' : 'Müdür Dağıtımı'}</div>
                <div className="text-xl font-semibold font-mono-num mt-1" style={{ color: 'var(--accent)' }}>
                  {user?.role === 'manager'
                    ? formatCurrency(summary.myManagerShareTotal || 0)
                    : `${summary.byManager?.length || 0} müdür`}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {user?.role === 'manager'
                    ? `Aylık payım: ${formatCurrency(summary.myManagerShareMonthly || 0)}`
                    : 'Eşit veya özel % dağıtım'}
                </div>
              </div>
            </>
          ) : (
            <div className="py-4 col-span-4 text-xs text-[var(--text-muted)]">
              Onay bekleyen müşteri portföyü: <strong>{pendingCount}</strong> · Toplam görünür anlaşma: <strong>{deals.length}</strong>
            </div>
          )}
        </section>
      )}

      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-subtle)]" />
            <input
              className="crm-input !pl-8 !w-64"
              placeholder="Firma, web, Instagram, personel ara..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="crm-input !w-auto" value={approvalFilter} onChange={(e) => setApprovalFilter(e.target.value)}>
            <option value="">Tüm Onaylar</option>
            <option value="pending">Onay Bekleyen ({pendingCount})</option>
            <option value="approved">Onaylı</option>
            <option value="rejected">Reddedilen</option>
          </select>
          <select className="crm-input !w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Tüm Süre Durumları</option>
            <option value="active">Aktif</option>
            <option value="expiring">Yakında Bitiyor (≤14 gün)</option>
            <option value="expired">Süresi Doldu</option>
            <option value="completed">Tamamlandı</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={handleExport} className="crm-btn text-xs">
            <Download size={14} /> CSV İndir
          </button>
          {(canManage || canSubmit) && (
            <button onClick={() => { setEditingDeal(null); setFormOpen(true) }} className="crm-btn crm-btn-primary text-xs">
              <Plus size={14} /> {isEmp ? 'Müşteri / Portföy Gönder' : 'Yeni İş Bağla / Anlaşma'}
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

      {/* Deals & Commission Table */}
      {loading ? (
        <div className="py-10 text-sm text-[var(--text-subtle)]">Yükleniyor...</div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center text-sm text-[var(--text-subtle)]">
          {isEmp
            ? 'Henüz gönderdiğiniz veya size atanmış bir anlaşma yok. Sağ üstten müşteri portföyünüzü ve sözleşmesini gönderebilirsiniz.'
            : 'Kayıtlı anlaşma bulunamadı.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="crm-table">
            <thead>
              <tr>
                <th>Firma & Portföy</th>
                <th>Şirket & Personel</th>
                <th>Onay & Süre</th>
                {showMoney && <th>Tutar & Komisyon</th>}
                {showCompanyComm && <th>Müdür Payı Dağıtımı</th>}
                <th className="text-right">İşlem</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((d) => {
                const approval = d.approvalStatus || 'approved'
                const spName = d.salespersonName || userMap[d.salespersonId || ''] || ''
                const cMonths = d.commissionMonths || d.durationMonths
                const remMonths = d.remainingMonths ?? 0
                return (
                  <tr key={d.id}>
                    <td className="align-top">
                      <div className="font-medium text-sm">{d.businessName}</div>
                      <div className="text-[11px] text-[var(--text-subtle)] flex flex-wrap items-center gap-2 mt-0.5">
                        <span>{d.folder}</span>
                        {d.contactName && <span>· {d.contactName}</span>}
                        {d.contactPhone && <span className="font-mono-num">· {d.contactPhone}</span>}
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 mt-1 text-[11px]">
                        {d.website && (
                          <a
                            href={d.website.startsWith('http') ? d.website : `https://${d.website}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:underline"
                          >
                            <Globe size={11} /> Web
                          </a>
                        )}
                        {d.instagram && (
                          <a
                            href={d.instagram.startsWith('http') ? d.instagram : `https://instagram.com/${d.instagram.replace(/^@/, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:underline"
                          >
                            <Instagram size={11} /> {d.instagram}
                          </a>
                        )}
                        {d.contractFileId && (
                          <a
                            href={portalStreamUrl(d.contractFileId)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium hover:underline"
                            style={{ color: 'var(--accent)' }}
                            title="Go Hızlı ZIP Portalından anlık aç"
                          >
                            <FileText size={11} /> {d.contractFileName || 'Sözleşme'} <ExternalLink size={10} />
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="text-xs align-top">
                      <div className="font-medium">{compMap[d.companyId] || '—'}</div>
                      {spName && (
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          Satış: <strong>{spName}</strong>
                        </div>
                      )}
                    </td>
                    <td className="text-xs align-top">
                      <div className="flex items-center gap-1.5">
                        {approval === 'pending' && (
                          <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded font-medium" style={{ background: 'var(--warn-bg)', color: 'var(--warn)' }}>
                            <Clock size={10} /> Onay Bekliyor
                          </span>
                        )}
                        {approval === 'approved' && (
                          <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded font-medium" style={{ background: 'var(--ok-bg)', color: 'var(--ok)' }}>
                            <CheckCircle2 size={10} /> Onaylı
                          </span>
                        )}
                        {approval === 'rejected' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded font-medium" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                            Reddedildi
                          </span>
                        )}
                      </div>
                      <div className="font-mono-num text-[11px] mt-1">
                        <strong>{cMonths} ay</strong> · Kalan: <strong>{remMonths} ay</strong> ({d.remainingDays} gün)
                      </div>
                      <div className="font-mono-num text-[11px] mt-0.5 text-[var(--text-muted)]">
                        Ödeme: <strong>Her ayın {d.paymentDay || 1}. günü</strong>
                        {d.nextPaymentAt && (
                          <span style={{ color: (d.daysUntilPayment ?? 99) <= 3 ? 'var(--warn)' : undefined }}>
                            {' '}· {d.daysUntilPayment === 0 ? 'Bugün!' : new Date(d.nextPaymentAt).toLocaleDateString('tr-TR')}
                          </span>
                        )}
                      </div>
                      <div className="w-28 h-1 bg-[var(--surface-2)] rounded-full mt-1 overflow-hidden">
                        <div className="h-full" style={{ width: `${Math.min(d.progressPercent, 100)}%`, background: 'var(--accent)' }} />
                      </div>
                    </td>
                    {showMoney && (
                      <td className="text-xs align-top font-mono-num">
                        {d.contractValue > 0 ? (
                          <div>
                            <div className="font-semibold">
                              {formatCurrency(d.contractValue)}
                              {d.billingCycle === 'monthly' && <span className="text-[10px] font-normal text-[var(--text-subtle)]"> / ay</span>}
                            </div>
                            {(d.commissionRate || 0) > 0 ? (
                              <div className="mt-1 space-y-0.5">
                                <div style={{ color: 'var(--ok)' }}>
                                  Komisyon (%{d.commissionRate}): <strong>{formatCurrency(d.employeeCommissionTotal || 0)}</strong>
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)]">
                                  Aylık: {formatCurrency(d.employeeCommissionMonthly || 0)} / ay · {cMonths} ay
                                </div>
                              </div>
                            ) : (
                              <div className="text-[11px] text-[var(--text-subtle)] mt-0.5">
                                {approval === 'pending' ? 'Müdür komisyon belirleyecek' : 'Komisyon %0'}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[var(--text-subtle)]">—</span>
                        )}
                      </td>
                    )}
                    {showCompanyComm && (
                      <td className="text-xs align-top font-mono-num">
                        {(d.managerPoolTotal || 0) > 0 ? (
                          <div className="space-y-0.5">
                            <div className="text-[11px] text-[var(--text-subtle)]">
                              Havuz: <strong className="text-[var(--text)]">{formatCurrency(d.managerPoolTotal || 0)}</strong> ({formatCurrency(d.managerPoolMonthly || 0)}/ay)
                            </div>
                            {(d.managerSplits || []).map((ms) => (
                              <div key={ms.userId} className="text-[11px]">
                                <span className={ms.userId === user?.id ? 'font-semibold' : 'text-[var(--text-muted)]'} style={ms.userId === user?.id ? { color: 'var(--accent)' } : undefined}>
                                  {ms.displayName} (%{ms.sharePercent}):
                                </span>{' '}
                                <strong>{formatCurrency(ms.totalAmount || 0)}</strong>{' '}
                                <span className="text-[var(--text-subtle)]">({formatCurrency(ms.monthlyAmount || 0)}/ay)</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[var(--text-subtle)]">—</span>
                        )}
                      </td>
                    )}
                    <td className="text-right align-top whitespace-nowrap">
                      <div className="flex flex-wrap justify-end gap-1">
                        {canEditComm && (
                          <button
                            onClick={() => setCommDeal(d)}
                            className="crm-btn !py-1 !px-2 text-[11px]"
                            style={approval === 'pending' ? { borderColor: 'var(--warn)', color: 'var(--warn)' } : undefined}
                          >
                            <Percent size={11} /> {approval === 'pending' ? 'Onayla & Komisyon' : 'Komisyon / Pay'}
                          </button>
                        )}
                        {canManage && d.accessLevel !== 'view' && (
                          <button onClick={() => { setEditingDeal(d); setFormOpen(true) }} className="crm-btn crm-btn-ghost !py-1 !px-2 text-[11px]">Düzenle</button>
                        )}
                        {d.accessLevel === 'manage' && (
                          <button onClick={() => remove(d.id)} className="crm-btn crm-btn-danger !p-1"><Trash2 size={13} /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {commDeal && <CommissionModal deal={commDeal} onClose={() => setCommDeal(null)} onSaved={load} />}
      {formOpen && <DealFormModal editingDeal={editingDeal} defaultFolder={activeFolder} onClose={() => setFormOpen(false)} onSaved={load} />}
    </div>
  )
}