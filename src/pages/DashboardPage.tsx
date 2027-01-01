import { useEffect, useState } from 'react'
import { BarChart2, Briefcase, CheckSquare, Coins, Database, FileSpreadsheet, HardDrive, Plus } from 'lucide-react'
import { apiFetch, formatBytes, formatCurrency } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import {
  canSeeCosts,
  canSeeDeals,
  canSeeDocs,
  canSeeFiles,
  canSeeFinancials,
  canSeeReports,
  canSeeTables,
  canSeeTasks,
  roleLabel,
} from '../lib/permissions'
import { HorizontalBreakdown, RevenueCostChart, TaskRingChart } from '../components/Charts'
import { CommissionStatsPanel } from '../components/CommissionStatsPanel'
import type { AnalyticsData, CommissionSummary, CostItem, CustomTable, Deal, OfficeDoc, TaskItem } from '../types/crm'
import type { NavTab } from '../components/Layout'

export function DashboardPage({ onNavigate }: { onNavigate: (tab: NavTab) => void }) {
  const { user, companies, groups, activeCompanyId, updatePreferences } = useAuth()
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [deals, setDeals] = useState<Deal[]>([])
  const [costs, setCosts] = useState<CostItem[]>([])
  const [tasks, setTasks] = useState<TaskItem[]>([])
  const [tables, setTables] = useState<CustomTable[]>([])
  const [docs, setDocs] = useState<OfficeDoc[]>([])
  const [commSummary, setCommSummary] = useState<CommissionSummary | null>(null)
  const [loading, setLoading] = useState(true)

  const allowReports = canSeeReports(user)
  const allowFinancials = canSeeFinancials(user)
  const allowDeals = canSeeDeals(user)
  const allowCosts = canSeeCosts(user)
  const allowTasks = canSeeTasks(user)
  const allowTables = canSeeTables(user)
  const allowDocs = canSeeDocs(user)
  const allowFiles = canSeeFiles(user)

  const load = async () => {
    setLoading(true)
    const [an, dl, cs, ts, tb, dc, cm] = await Promise.all([
      allowReports ? apiFetch<AnalyticsData>('/api/analytics').catch(() => null) : Promise.resolve(null),
      allowDeals ? apiFetch<Deal[]>('/api/deals').catch(() => []) : Promise.resolve([]),
      allowCosts ? apiFetch<CostItem[]>('/api/costs').catch(() => []) : Promise.resolve([]),
      allowTasks ? apiFetch<TaskItem[]>('/api/tasks').catch(() => []) : Promise.resolve([]),
      allowTables ? apiFetch<CustomTable[]>('/api/tables').catch(() => []) : Promise.resolve([]),
      allowDocs ? apiFetch<OfficeDoc[]>('/api/docs').catch(() => []) : Promise.resolve([]),
      apiFetch<CommissionSummary>('/api/commissions/summary').catch(() => null),
    ])
    setAnalytics(an)
    setDeals(dl)
    setCosts(cs)
    setTasks(ts)
    setTables(tb)
    setDocs(dc)
    setCommSummary(cm)
    setLoading(false)
  }

  useEffect(() => {
    if (user) load()
  }, [user?.id])

  if (!user) return null
  const prefs = user.preferences
  const showCharts = prefs.showCharts

  const fDeals = activeCompanyId ? deals.filter((d) => d.companyId === activeCompanyId) : deals
  const fCosts = activeCompanyId ? costs.filter((c) => c.companyId === activeCompanyId) : costs
  const fTasks = activeCompanyId ? tasks.filter((t) => t.companyId === activeCompanyId) : tasks
  const fTables = activeCompanyId ? tables.filter((t) => t.companyId === activeCompanyId || (t.acl?.companyIds || []).includes(activeCompanyId)) : tables
  const fDocs = activeCompanyId ? docs.filter((d) => d.companyId === activeCompanyId || (d.acl?.companyIds || []).includes(activeCompanyId)) : docs

  const compMap = Object.fromEntries(companies.map((c) => [c.id, c.name]))
  const userGroups = groups.filter((g) => (user.groupIds || []).includes(g.id))

  const totalDealRev = fDeals.reduce((s, d) => s + d.contractValue, 0)
  const totalCostSum = fCosts.reduce((s, c) => s + c.total, 0)
  const openTasks = fTasks.filter((t) => t.status !== 'done').length

  const quickTaskStatus = async (t: TaskItem, status: TaskItem['status']) => {
    setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, status } : x)))
    await apiFetch(`/api/tasks/${t.id}`, { method: 'PUT', body: JSON.stringify({ ...t, status }) }).catch(() => load())
  }

  const kpiCards: { key: string; icon: React.ReactNode; label: string; value: string; sub: string; subColor?: string }[] = []
  if (allowDeals) {
    const activeCount = fDeals.filter((d) => d.computedStatus === 'active' || d.computedStatus === 'expiring').length
    kpiCards.push({
      key: 'deals',
      icon: <Briefcase size={13} />,
      label: allowFinancials ? 'Anlaşma Hacmi' : 'Aktif Anlaşmalar',
      value: allowFinancials ? formatCurrency(totalDealRev) : String(activeCount),
      sub: allowFinancials ? `${activeCount} aktif iş bağlandı` : `Toplam ${fDeals.length} anlaşma kaydı (₺ gizli)`,
    })
  }
  if (allowCosts) {
    kpiCards.push({
      key: 'costs',
      icon: <Coins size={13} />,
      label: 'Toplam Maliyet',
      value: formatCurrency(totalCostSum),
      sub: allowDeals ? `Net Fark: ${formatCurrency(totalDealRev - totalCostSum)}` : `${fCosts.length} maliyet kaydı`,
      subColor: allowDeals ? (totalDealRev - totalCostSum >= 0 ? 'var(--ok)' : 'var(--danger)') : undefined,
    })
  }
  if (allowTasks) {
    kpiCards.push({
      key: 'tasks',
      icon: <CheckSquare size={13} />,
      label: user.permissions.canManageTasks || user.role === 'admin' ? 'Açık Görevler' : 'Görevlerim',
      value: String(openTasks),
      sub: `${fTasks.filter((t) => t.status === 'done').length} / ${fTasks.length} tamamlandı`,
    })
  }
  if (allowTables) {
    kpiCards.push({
      key: 'tables',
      icon: <Database size={13} />,
      label: 'Yetkili Tablolar',
      value: String(fTables.length),
      sub: user.permissions.canCreateTables || user.role === 'admin'
        ? 'Oluşturma & düzenleme açık'
        : user.permissions.canEditTables
        ? 'Satır düzenleme yetkili'
        : 'Salt okunur erişim',
    })
  }
  if (allowFiles && analytics) {
    kpiCards.push({
      key: 'portal',
      icon: <HardDrive size={13} />,
      label: 'Portal Alan Tasarrufu',
      value: `%${analytics.summary.portalSavedPercent ?? 0}`,
      sub: `${formatBytes(analytics.summary.portalOriginalBytes)} → ${formatBytes(analytics.summary.portalCompressedBytes)}`,
    })
  }

  const renderWidget = (id: string) => {
    if (id === 'kpis' && kpiCards.length > 0) {
      return (
        <section
          key="kpis"
          className="grid border-y border-[var(--line)] divide-y md:divide-y-0 md:divide-x divide-[var(--line)]"
          style={{ gridTemplateColumns: `repeat(${Math.min(kpiCards.length, 4)}, minmax(0, 1fr))` }}
        >
          {kpiCards.slice(0, 4).map((k, idx) => (
            <div key={k.key} className={`py-5 ${idx === 0 ? 'md:pr-5' : idx === Math.min(kpiCards.length, 4) - 1 ? 'md:pl-5' : 'md:px-5'}`}>
              <div className="text-xs text-[var(--text-subtle)] flex items-center gap-1.5">
                {k.icon} {k.label}
              </div>
              <div className="text-2xl font-semibold font-mono-num mt-1.5">{k.value}</div>
              <div className="text-xs mt-1 text-[var(--text-muted)]" style={{ color: k.subColor }}>{k.sub}</div>
            </div>
          ))}
        </section>
      )
    }

    if (id === 'charts' && allowReports && showCharts && analytics) {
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

    if (id === 'deals' && allowDeals) {
      return (
        <section key="deals" className="pt-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Aktif ve Yaklaşan Anlaşmalar</h2>
            <button onClick={() => onNavigate('deals')} className="crm-btn crm-btn-ghost text-xs">
              Tüm Anlaşmalar →
            </button>
          </div>
          {fDeals.length === 0 ? (
            <div className="py-6 text-sm text-[var(--text-subtle)] border-t border-[var(--line)]">
              Henüz yetkili olduğunuz anlaşma kaydı yok.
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
                    {allowFinancials && <th className="text-right">Tutar</th>}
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
                      {allowFinancials && <td className="text-right font-mono-num font-medium">{formatCurrency(d.contractValue, d.currency)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )
    }

    if (id === 'tasks' && allowTasks) {
      return (
        <section key="tasks" className="pt-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">
              {user.role === 'employee' && !user.permissions.canManageTasks ? 'Bana & Klasmanıma Atanan Görevler' : 'Öncelikli Görevler'}
            </h2>
            <button onClick={() => onNavigate('costs_tasks')} className="crm-btn crm-btn-ghost text-xs">
              Görev Tablosu →
            </button>
          </div>
          {fTasks.length === 0 ? (
            <div className="py-6 text-sm text-[var(--text-subtle)] border-t border-[var(--line)]">Size atanmış açık görev bulunmuyor.</div>
          ) : (
            <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
              {fTasks.slice(0, 6).map((t) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <div className={t.status === 'done' ? 'line-through text-[var(--text-subtle)]' : 'font-medium'}>{t.title}</div>
                    {t.dueAt && <div className="text-xs text-[var(--text-subtle)] font-mono-num">Teslim: {t.dueAt}</div>}
                  </div>
                  <select
                    className="crm-input !w-36 !py-1 !text-xs shrink-0"
                    value={t.status}
                    disabled={t.accessLevel === 'view'}
                    onChange={(e) => quickTaskStatus(t, e.target.value as TaskItem['status'])}
                  >
                    <option value="todo">Yapılacak</option>
                    <option value="in_progress">Devam Ediyor</option>
                    <option value="review">Kontrolde</option>
                    <option value="done">Tamamlandı</option>
                  </select>
                </div>
              ))}
            </div>
          )}
        </section>
      )
    }

    if (id === 'costs' && allowCosts) {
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
      {/* Header with Role & Klasman Context */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Hoş geldiniz, {user.displayName}</h2>
          <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-[var(--text-muted)]">
            <span className="px-2 py-0.5 rounded bg-[var(--surface-2)] font-medium">{roleLabel(user.role)}</span>
            {userGroups.map((g) => (
              <span key={g.id} className="px-2 py-0.5 rounded border border-[var(--line)] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ background: g.color }} />
                {g.name}
              </span>
            ))}
            {companies.length > 0 && (
              <span className="text-[var(--text-subtle)]">
                · {companies.map((c) => c.name).join(', ')}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allowReports && (
            <button onClick={() => updatePreferences({ showCharts: !showCharts })} className="crm-btn text-xs">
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
        <div className="py-12 text-sm text-[var(--text-subtle)]">Yetkili çalışma alanınız yükleniyor...</div>
      ) : (
        <div className="space-y-8">
          {prefs.dashboardWidgets.filter((w) => w.visible).map((w) => renderWidget(w.id))}

          {/* Authorized Tables & Shared Office Docs Summary right on Genel Bakış */}
          {(allowTables || allowDocs) && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-2">
              {allowTables && (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-semibold flex items-center gap-1.5">
                      <Database size={14} /> Erişebildiğim Tablolar
                    </h2>
                    <button onClick={() => onNavigate('tables')} className="crm-btn crm-btn-ghost text-xs">
                      Tabloları Aç →
                    </button>
                  </div>
                  {fTables.length === 0 ? (
                    <div className="py-6 text-xs text-[var(--text-subtle)] border-t border-[var(--line)]">
                      Size veya klasmanınıza açılmış dinamik tablo yok.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                      {fTables.slice(0, 6).map((t) => (
                        <button
                          key={t.id}
                          onClick={() => onNavigate('tables')}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-2)] px-1 rounded cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{t.name}</div>
                            <div className="text-[11px] text-[var(--text-subtle)]">{t.folder} · {t.rowCount ?? 0} kayıt</div>
                          </div>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)] shrink-0">
                            {t.accessLevel === 'manage' ? 'Tam Yetki' : t.accessLevel === 'edit' ? 'Değişiklik Yapabilir' : 'Sadece Gör'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {allowDocs && (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-semibold flex items-center gap-1.5">
                      <FileSpreadsheet size={14} /> Paylaşılan Ofis Belgeleri
                    </h2>
                    <button onClick={() => onNavigate('office')} className="crm-btn crm-btn-ghost text-xs">
                      Ofis Stüdyosu →
                    </button>
                  </div>
                  {fDocs.length === 0 ? (
                    <div className="py-6 text-xs text-[var(--text-subtle)] border-t border-[var(--line)]">
                      Paylaşılan Excel, Word veya Sunum belgesi yok.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                      {fDocs.slice(0, 6).map((d) => (
                        <button
                          key={d.id}
                          onClick={() => onNavigate('office')}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-2)] px-1 rounded cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{d.title}</div>
                            <div className="text-[11px] text-[var(--text-subtle)] uppercase">{d.kind} · {d.folder}</div>
                          </div>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)] shrink-0">
                            {d.accessLevel === 'manage' ? 'Tam Yetki' : d.accessLevel === 'edit' ? 'Düzenleyebilir' : 'Sadece Gör'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          <CommissionStatsPanel user={user} summary={commSummary} onNavigate={onNavigate} />
        </div>
      )}
    </div>
  )
}