import { formatCurrency } from '../lib/api'

interface MonthlyBarProps {
  data: Record<string, { revenue?: number; cost?: number }>
}

export function RevenueCostChart({ data }: MonthlyBarProps) {
  const entries = Object.entries(data).sort(([a], [b]) => a.localeCompare(b)).slice(-8)
  if (entries.length === 0) {
    return <div className="py-10 text-center text-sm text-[var(--text-subtle)]">Henüz aylık gelir / maliyet verisi yok.</div>
  }
  const maxVal = Math.max(...entries.flatMap(([, v]) => [v.revenue || 0, v.cost || 0]), 1)

  return (
    <div className="w-full overflow-x-auto">
      <div className="flex items-center gap-5 text-xs text-[var(--text-muted)] mb-4">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: 'var(--accent)' }} /> Anlaşma Geliri
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[var(--line-strong)]" /> Maliyet
        </span>
      </div>
      <div className="flex items-end gap-4 h-44 pt-2 border-b border-[var(--line)]">
        {entries.map(([month, vals]) => {
          const revH = Math.max(((vals.revenue || 0) / maxVal) * 100, vals.revenue ? 4 : 0)
          const costH = Math.max(((vals.cost || 0) / maxVal) * 100, vals.cost ? 4 : 0)
          return (
            <div key={month} className="flex-1 min-w-[54px] flex flex-col items-center gap-1.5 h-full justify-end">
              <div className="flex items-end gap-1.5 w-full justify-center h-full">
                <div
                  title={`Gelir: ${formatCurrency(vals.revenue || 0)}`}
                  className="w-4 rounded-t transition-all"
                  style={{ height: `${revH}%`, background: 'var(--accent)' }}
                />
                <div
                  title={`Maliyet: ${formatCurrency(vals.cost || 0)}`}
                  className="w-4 rounded-t transition-all bg-[var(--line-strong)]"
                  style={{ height: `${costH}%` }}
                />
              </div>
              <span className="text-[11px] font-mono-num text-[var(--text-subtle)] pb-1">{month}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function TaskRingChart({ counts }: { counts: Record<string, number> }) {
  const items = [
    { key: 'done', label: 'Tamamlandı', color: 'var(--ok)', val: counts.done || 0 },
    { key: 'in_progress', label: 'Devam Ediyor', color: 'var(--accent)', val: counts.in_progress || 0 },
    { key: 'review', label: 'Kontrolde', color: 'var(--warn)', val: counts.review || 0 },
    { key: 'todo', label: 'Yapılacak', color: 'var(--line-strong)', val: counts.todo || 0 },
  ]
  const total = items.reduce((s, i) => s + i.val, 0)
  const donePct = total > 0 ? Math.round((items[0].val / total) * 100) : 0
  const r = 42
  const circ = 2 * Math.PI * r
  let offset = 0

  return (
    <div className="flex items-center gap-6">
      <svg width="112" height="112" viewBox="0 0 112 112" className="shrink-0">
        <circle cx="56" cy="56" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="11" />
        {total > 0 &&
          items.map((item) => {
            const len = (item.val / total) * circ
            const el = (
              <circle
                key={item.key}
                cx="56"
                cy="56"
                r={r}
                fill="none"
                stroke={item.color}
                strokeWidth="11"
                strokeDasharray={`${len} ${circ - len}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 56 56)"
              />
            )
            offset += len
            return el
          })}
        <text x="56" y="54" textAnchor="middle" fill="var(--text)" fontSize="18" fontWeight="600" className="font-mono-num">
          %{donePct}
        </text>
        <text x="56" y="70" textAnchor="middle" fill="var(--text-subtle)" fontSize="10">
          {total} görev
        </text>
      </svg>
      <div className="flex-1 space-y-2 text-xs">
        {items.map((item) => (
          <div key={item.key} className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[var(--text-muted)]">
              <span className="w-2 h-2 rounded-full" style={{ background: item.color }} />
              {item.label}
            </span>
            <span className="font-mono-num font-medium">{item.val}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function HorizontalBreakdown({
  data,
  format = (v: number) => formatCurrency(v),
}: {
  data: Record<string, number>
  format?: (v: number) => string
}) {
  const entries = Object.entries(data).sort(([, a], [, b]) => b - a).slice(0, 6)
  if (entries.length === 0) {
    return <div className="py-6 text-sm text-[var(--text-subtle)]">Kayıt bulunamadı.</div>
  }
  const maxVal = Math.max(...entries.map(([, v]) => v), 1)
  return (
    <div className="space-y-3">
      {entries.map(([label, val]) => (
        <div key={label}>
          <div className="flex justify-between text-xs mb-1">
            <span className="truncate text-[var(--text-muted)]">{label}</span>
            <span className="font-mono-num font-medium">{format(val)}</span>
          </div>
          <div className="h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${(val / maxVal) * 100}%`, background: 'var(--accent)' }} />
          </div>
        </div>
      ))}
    </div>
  )
}