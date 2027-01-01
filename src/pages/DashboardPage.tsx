import { useEffect, useState } from 'react'
import { BarChart2, Briefcase, CheckSquare, Coins, HardDrive, Plus } from 'lucide-react'
import { apiFetch, formatBytes, formatCurrency } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { HorizontalBreakdown, RevenueCostChart, TaskRingChart } from '../components/Charts'
import type { AnalyticsData, CostItem, Deal, TaskItem } from '../types/crm'
import type { NavTab } from '../components/Layout'

export function DashboardPage({ onNavigate }: { onNavigate: (tab: NavTab) => void }) {
  const { user, companies, activeCompanyId, updatePreferences } = useAuth()
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [deals, setDeals] = useState<Deal[]>([])
  const [costs, setCosts] = useState<CostItem[]>([])
  const [tasks, setTasks] = useState<TaskItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    const load = async () => {
      setLoading(true)
      const canReports = user?.role === 'admin' || user?.permissions.canViewReports
      const canDeals = user?.role === 'admin' || user?.permissions.canViewDeals || user?.permissions.canManageDeals
      const [an, dl, cs, ts] = await Promise.all([
        canReports ? apiFetch<AnalyticsData>('/api/analytics').catch(() => null) : Promise.resolve(null),
        canDeals ? apiFetch<Deal[]>('/api/deals').catch(() => []) : Promise.resolve([]),
        apiFetch<CostItem[]>('/api/costs').catch(() => []),
        apiFetch<TaskItem[]>('/api/tasks').catch(() => []),
      ])
      if (!alive) return
      setAnalytics(an)
      setDeals(dl)
      setCosts(cs)
      setTasks(ts)
      setLoading(false)
    }
    load()
    return () => { alive = false }
  }, [user])

  if (!user) return null
  const prefs = user.preferences
  const showCharts = prefs.showCharts

  const fDeals = activeCompanyId ? deals.filter((d) => d.companyId === activeCompanyId) : deals
  const fCosts = activeCompanyId ? costs.filter((c) => c.companyId === activeCompanyId) : costs
  const fTasks = activeCompanyId ? tasks.filter((t) => t.companyId === activeCompanyId) : tasks

  const compMap = Object.fromEntries(companies.map((c) => [c.id, c.name]))
  const totalDealRev = fDeals.reduce((s, d) => s + d.contractValue, 0)
  const totalCostSum = fCosts.reduce((s, c) => s + c.total, 0)
  const openTasks = fTasks.filter((t) => t.status !== 'done').length

  const renderWidget = (id: string) => {
    if (id === 'kpis') {
      return (
        <section key="kpis" className="grid grid-cols-2 lg:grid-cols-4 border-y border-[var(--line)] divide-y lg:divide-y-0 lg:divide-x divide-[var(--line)]">
          <div className="py-5 pr-5">
            <div className="text-xs text-[var(--text-subtle)] flex items-center gap-1.5">
              <Briefcase size={13} /> Anlaşma Hacmi
            </div>
            <div className="text-2xl font-semibold font-mono-num mt-1.5">{formatCurrency(totalDealRev)}</div>
            <div className="text-xs text-[var(--text-muted)] mt-1">
              {fDeals.filter((d) => d.computedStatus === 'active' || d.computedStatus === 'expiring').length} aktif iş bağlandı
            </div>
          </div>

          <div className="py-5 lg:px-5">
            <div className="text-xs text-[var(--text-subtle)] flex items-center gap-1.5">
              <Coins size={13} /> Toplam Maliyet
            </div>
            <div className="text-2xl font-semibold font-mono-num mt-1.5">{formatCurrency(totalCostSum)}</div>
            <div className="text-xs mt-1" style={{ color: totalDealRev - totalCostSum >= 0 ? 'var(--ok)' : 'var(--danger)' }}>
              Net Fark: {formatCurrency(totalDealRev - totalCostSum)}
            </div>
          </div>

          <div className="py-5 lg:px-5">
            <div className="text-xs text-[var(--text-subtle)] flex items-center gap-1.5">
              <CheckSquare size={13} /> Açık Görevler
            </div>
            <div className="text-2xl font-semibold font-mono-num mt-1.5">{openTasks}</div>
            <div className="text-xs text-[var(--text-muted)] mt-1">
              {fTasks.filter((t) => t.status === 'done').length} / {fTasks.length} tamamlandı
            </div>
          </div>

          <div className="py-5 lg:pl-5">
            <div className="text-xs text-[var(--text-subtle)] flex items-center gap-1.5">
              <HardDrive size={13} /> Portal Alan Tasarrufu
            </div>
            <div className="text-2xl font-semibold font-mono-num mt-1.5">
              %{analytics?.summary.portalSavedPercent ?? 0}
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-1 font-mono-num">
              {formatBytes(analytics?.summary.portalOriginalBytes ?? 0)} → {formatBytes(analytics?.summary.portalCompressedBytes ?? 0)}
            </div>
          </div>
        </section>
      )
    }

    if (id === 'charts' && showCharts && analytics) {
      return (
        <section key="charts" className="grid grid-cols-1 lg:grid-cols-3 gap-8 pt-2">
          <div className="lg:col-span-2">
            <h2 className="text-sm font-semibold mb-4">Aylık Gelir ve Maliyet Akışı</h2>
            <RevenueCostChart data={analytics.byMonth} />
          </div>
          <div className="space-y-6">
            <div>
              <h2 className="text-sm font-semibold mb-4">Görev Tamamlanma Durumu</h2>
              <TaskRingChart counts={analytics.taskCounts} />
            </div>
            <div className="pt-4 border-t border-[var(--line)]">
              <h2 className="text-sm font-semibold mb-3">Maliyet Dağılımı</h2>
              <HorizontalBreakdown data={analytics.costByCategory} />
            </div>
          </div>
        </section>
      )
    }

    if (id === 'deals') {
      return (
        <section key="deals" className="pt-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Aktif ve Yaklaşan Anlaşmalar</h2>
            <button onClick={() => onNavigate('deals')} className="crm-btn crm-btn-ghost text-xs">
              Tüm Anlaşmalar →
            </button>
          </div>
          {fDeals.length === 0 ? (
            <div className="py-8 text-sm text-[var(--text-subtle)] border-t border-[var(--line)]">
              Henüz anlaşma kaydı yok. Yeni bir iş bağlama anlaşması ekleyebilirsiniz.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>İş Yeri</th>
                    <th>Şirket</th>
                    <th>Süre</th>
                    <th>Kalan Süre</th>
                    <th>Bitiş</th>
                    <th className="text-right">Tutar</th>
                  </tr>
                </thead>
                <tbody>
                  {fDeals.slice(0, 6).map((d) => (
                    <tr key={d.id}>
                      <td className="font-medium">{d.businessName}</td>
                      <td className="text-[var(--text-muted)]">{compMap[d.companyId] || 'Genel'}</td>
                      <td className="font-mono-num text-xs">{d.durationMonths} ay ({d.durationDays} gün)</td>
                      <td>
                        <span
                          className="text-xs font-mono-num px-2 py-0.5 rounded"
                          style={{
                            background: d.computedStatus === 'expired' ? 'var(--danger-bg)' : d.computedStatus === 'expiring' ? 'var(--warn-bg)' : 'var(--ok-bg)',
                            color: d.computedStatus === 'expired' ? 'var(--danger)' : d.computedStatus === 'expiring' ? 'var(--warn)' : 'var(--ok)',
                          }}
                        >
                          {d.computedStatus === 'expired' ? 'Süresi Doldu' : `${d.remainingDays}g ${d.remainingHours}s`}
                        </span>
                      </td>
                      <td className="text-xs font-mono-num text-[var(--text-muted)]">
                        {new Date(d.endAt).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}
                      </td>
                      <td className="text-right font-mono-num font-medium">{formatCurrency(d.contractValue, d.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )
    }

    if (id === 'tasks') {
      return (
        <section key="tasks" className="pt-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Öncelikli Görevler</h2>
            <button onClick={() => onNavigate('costs_tasks')} className="crm-btn crm-btn-ghost text-xs">
              Görev Tablosu →
            </button>
          </div>
          {fTasks.length === 0 ? (
            <div className="py-6 text-sm text-[var(--text-subtle)] border-t border-[var(--line)]">Görev bulunmuyor.</div>
          ) : (
            <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
              {fTasks.slice(0, 5).map((t) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <div className={t.status === 'done' ? 'line-through text-[var(--text-subtle)]' : 'font-medium'}>{t.title}</div>
                    {t.dueAt && <div className="text-xs text-[var(--text-subtle)] font-mono-num">Teslim: {t.dueAt}</div>}
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)] shrink-0">
                    {t.status === 'done' ? 'Tamamlandı' : t.status === 'in_progress' ? 'Devam' : t.status === 'review' ? 'Kontrol' : 'Yapılacak'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )
    }

    if (id === 'costs') {
      return (
        <section key="costs" className="pt-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Son Maliyet Kalemleri</h2>
            <button onClick={() => onNavigate('costs_tasks')} className="crm-btn crm-btn-ghost text-xs">
              Maliyet Tablosu →
            </button>
          </div>
          {fCosts.length === 0 ? (
            <div className="py-6 text-sm text-[var(--text-subtle)] border-t border-[var(--line)]">Maliyet kaydı yok.</div>
          ) : (
            <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
              {fCosts.slice(0, 5).map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <span className="font-medium">{c.title}</span>
                    <span className="text-xs text-[var(--text-subtle)] ml-2">{c.category} · {c.costDate}</span>
                  </div>
                  <span className="font-mono-num font-medium">{formatCurrency(c.total, c.currency)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )
    }
    return null
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Hoş geldiniz, {user.displayName}</h2>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            {companies.length === 0 && user.role === 'admin'
              ? 'Başlamak için Yönetim sekmesinden işletmelerinizi, ortaklıklarınızı ve ekibinizi oluşturun.'
              : `${companies.length} şirket kapsamında güncel özet.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(user.role === 'admin' || user.permissions.canViewReports) && (
            <button
              onClick={() => updatePreferences({ showCharts: !showCharts })}
              className="crm-btn text-xs"
            >
              <BarChart2 size={14} />
              {showCharts ? 'Grafikleri Gizle' : 'İstatistikleri Görselleştir'}
            </button>
          )}
          {user.role === 'admin' && companies.length === 0 && (
            <button onClick={() => onNavigate('admin')} className="crm-btn crm-btn-primary text-xs">
              <Plus size={14} /> İşletme & Ekip Kurulumu
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-sm text-[var(--text-subtle)]">Veriler yükleniyor...</div>
      ) : (
        <div className="space-y-8">
          {prefs.dashboardWidgets.filter((w) => w.visible).map((w) => renderWidget(w.id))}
        </div>
      )}
    </div>
  )
}