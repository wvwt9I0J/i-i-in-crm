import { ExternalLink, FileText, Percent } from 'lucide-react'
import { formatCurrency } from '../lib/api'
import { portalStreamUrl } from '../lib/portal'
import type { CommissionSummary, User } from '../types/crm'
import type { NavTab } from './Layout'

interface Props {
  user: User
  summary: CommissionSummary | null
  onNavigate: (tab: NavTab) => void
}

export function CommissionStatsPanel({ user, summary, onNavigate }: Props) {
  if (!summary) return null

  if (summary.scope === 'self') {
    const myDeals = summary.deals || []
    const series = summary.monthlySeries || []
    const maxVal = Math.max(...series.map((s) => s.amount), 1)
    if (myDeals.length === 0 && !user.permissions.canSubmitDeals) return null

    return (
      <section className="space-y-4 pt-5 border-t border-[var(--line)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Percent size={14} style={{ color: 'var(--accent)' }} />
              Kişisel Komisyon & Anlaşma İstatistiklerim
            </h2>
            <p className="text-[11px] text-[var(--text-subtle)]">
              Yalnızca size ait anlaşmalar ve hak edişleriniz gösterilir; diğer çalışanlar bu verileri göremez.
            </p>
          </div>
          <button onClick={() => onNavigate('deals')} className="crm-btn crm-btn-ghost text-xs">
            Anlaşmalarım / Portföy Gönder →
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-[var(--line)] divide-y lg:divide-y-0 lg:divide-x divide-[var(--line)]">
          <div className="py-3.5 pr-4">
            <div className="text-[11px] text-[var(--text-subtle)]">Toplam Komisyonum</div>
            <div className="text-xl font-semibold font-mono-num mt-0.5" style={{ color: 'var(--ok)' }}>
              {formatCurrency(summary.myTotalCommission || 0)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">{summary.myApprovedCount || 0} onaylı anlaşma</div>
          </div>
          <div className="py-3.5 lg:px-4">
            <div className="text-[11px] text-[var(--text-subtle)]">Aylık Komisyonum</div>
            <div className="text-xl font-semibold font-mono-num mt-0.5">{formatCurrency(summary.myMonthlyCommission || 0)}</div>
            <div className="text-[11px] text-[var(--text-muted)]">Devam eden hak ediş</div>
          </div>
          <div className="py-3.5 lg:px-4">
            <div className="text-[11px] text-[var(--text-subtle)]">Onay Bekleyen</div>
            <div className="text-xl font-semibold font-mono-num mt-0.5" style={{ color: (summary.myPendingCount || 0) > 0 ? 'var(--warn)' : undefined }}>
              {summary.myPendingCount || 0}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">Müdüre gönderilen</div>
          </div>
          <div className="py-3.5 lg:pl-4">
            <div className="text-[11px] text-[var(--text-subtle)]">Bağladığım Hacim</div>
            <div className="text-xl font-semibold font-mono-num mt-0.5">{formatCurrency(summary.myApprovedVolume || 0)}</div>
            <div className="text-[11px] text-[var(--text-muted)]">Onaylı portföyüm</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* 6-month personal commission projection chart */}
          <div>
            <div className="text-xs font-medium text-[var(--text-muted)] mb-2">Önümüzdeki 6 Ay Tahmini Komisyon Ödemem</div>
            <div className="space-y-2">
              {series.map((s) => (
                <div key={s.month} className="flex items-center gap-3 text-xs font-mono-num">
                  <span className="w-16 text-[var(--text-subtle)]">{s.month}</span>
                  <div className="flex-1 h-2 bg-[var(--surface-2)] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${s.amount > 0 ? Math.max((s.amount / maxVal) * 100, 4) : 0}%`, background: 'var(--ok)' }}
                    />
                  </div>
                  <span className="w-24 text-right font-medium">{formatCurrency(s.amount)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Own deals list */}
          <div>
            <div className="text-xs font-medium text-[var(--text-muted)] mb-2">Komisyonlu Anlaşmalarım</div>
            {myDeals.length === 0 ? (
              <div className="text-xs text-[var(--text-subtle)] py-4 border-t border-[var(--line)]">
                Henüz anlaşma kaydınız yok.
              </div>
            ) : (
              <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                {myDeals.slice(0, 6).map((d) => (
                  <div key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{d.businessName}</div>
                      <div className="text-[11px] text-[var(--text-subtle)] font-mono-num flex flex-wrap items-center gap-2">
                        <span>{formatCurrency(d.contractValue)}</span>
                        <span>· %{d.commissionRate || 0}</span>
                        <span>· {d.commissionMonths || d.durationMonths} ay (kalan {d.remainingMonths ?? 0} ay)</span>
                        <span>· Her ayın {d.paymentDay || 1}. günü</span>
                        {d.contractFileId && (
                          <a href={portalStreamUrl(d.contractFileId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline" style={{ color: 'var(--accent)' }}>
                            <FileText size={10} /> Sözleşme <ExternalLink size={9} />
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="text-right font-mono-num shrink-0">
                      {d.approvalStatus === 'pending' ? (
                        <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--warn-bg)', color: 'var(--warn)' }}>Onay Bekliyor</span>
                      ) : (
                        <>
                          <div className="font-semibold" style={{ color: 'var(--ok)' }}>{formatCurrency(d.employeeCommissionTotal || 0)}</div>
                          <div className="text-[10px] text-[var(--text-subtle)]">{formatCurrency(d.employeeCommissionMonthly || 0)}/ay</div>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    )
  }

  if (summary.scope === 'company' || summary.scope === 'all') {
    const byEmp = summary.byEmployee || []
    const byMgr = summary.byManager || []
    if ((summary.approvedDealsCount || 0) === 0 && (summary.pendingApprovalsCount || 0) === 0) return null

    return (
      <section className="space-y-4 pt-5 border-t border-[var(--line)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Percent size={14} style={{ color: 'var(--accent)' }} />
              Komisyon & Müdür Payı Dağıtım İstatistikleri
            </h2>
            <p className="text-[11px] text-[var(--text-subtle)]">
              Onay bekleyen portföy: <strong>{summary.pendingApprovalsCount || 0}</strong> · Çalışan komisyonu: <strong>{formatCurrency(summary.totalEmployeeCommissions || 0)}</strong> · Müdür havuzu: <strong>{formatCurrency(summary.totalManagerPool || 0)}</strong>
              {user.role === 'manager' && (
                <> · Benim payım: <strong style={{ color: 'var(--accent)' }}>{formatCurrency(summary.myManagerShareTotal || 0)} ({formatCurrency(summary.myManagerShareMonthly || 0)}/ay)</strong></>
              )}
            </p>
          </div>
          <button onClick={() => onNavigate('deals')} className="crm-btn crm-btn-ghost text-xs">
            Anlaşmalar & Onaylar →
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div>
            <div className="text-xs font-medium text-[var(--text-muted)] mb-2">Personel Komisyonları</div>
            {byEmp.length === 0 ? (
              <div className="text-xs text-[var(--text-subtle)] py-3 border-t border-[var(--line)]">Henüz komisyon atanmış personel yok.</div>
            ) : (
              <div className="divide-y divide-[var(--line)] border-t border-[var(--line)] text-xs">
                {byEmp.map((e) => (
                  <div key={e.userId} className="py-2 flex items-center justify-between gap-3">
                    <div>
                      <span className="font-medium">{e.displayName}</span>
                      <span className="text-[11px] text-[var(--text-subtle)] ml-2">{e.dealCount} anlaşma · maks {e.activeMonthsMax} ay kaldı</span>
                    </div>
                    <div className="font-mono-num text-right">
                      <strong style={{ color: 'var(--ok)' }}>{formatCurrency(e.totalAmount)}</strong>
                      <span className="text-[11px] text-[var(--text-subtle)] ml-1.5">({formatCurrency(e.monthlyAmount)}/ay)</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="text-xs font-medium text-[var(--text-muted)] mb-2">Müdür Payı Dağıtımı (Net Havuz)</div>
            {byMgr.length === 0 ? (
              <div className="text-xs text-[var(--text-subtle)] py-3 border-t border-[var(--line)]">Müdür payı kaydı yok.</div>
            ) : (
              <div className="divide-y divide-[var(--line)] border-t border-[var(--line)] text-xs">
                {byMgr.map((m) => (
                  <div key={m.userId} className="py-2 flex items-center justify-between gap-3">
                    <div>
                      <span className="font-medium" style={m.userId === user.id ? { color: 'var(--accent)' } : undefined}>{m.displayName}</span>
                      <span className="text-[11px] text-[var(--text-subtle)] ml-2">{m.dealCount} anlaşma</span>
                    </div>
                    <div className="font-mono-num text-right">
                      <strong>{formatCurrency(m.totalAmount)}</strong>
                      <span className="text-[11px] text-[var(--text-subtle)] ml-1.5">({formatCurrency(m.monthlyAmount)}/ay)</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    )
  }

  return null
}