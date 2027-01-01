import { ArrowDown, ArrowUp, Eye, EyeOff, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import type { UserPreferences } from '../types/crm'

const WIDGET_LABELS: Record<string, string> = {
  kpis: 'Temel Göstergeler (KPI)',
  charts: 'Görsel İstatistik & Grafikler',
  deals: 'Yaklaşan İş Bağlama & Anlaşmalar',
  tasks: 'Aktif Görevler',
  costs: 'Son Maliyet Hareketleri',
}

export function AppearanceDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, updatePreferences } = useAuth()
  if (!open || !user) return null
  const prefs = user.preferences

  const moveWidget = (idx: number, dir: -1 | 1) => {
    const arr = [...prefs.dashboardWidgets]
    const target = idx + dir
    if (target < 0 || target >= arr.length) return
    ;[arr[idx], arr[target]] = [arr[target], arr[idx]]
    updatePreferences({ dashboardWidgets: arr })
  }

  const toggleWidget = (id: string) => {
    const arr = prefs.dashboardWidgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w))
    updatePreferences({ dashboardWidgets: arr })
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/35" onClick={onClose}>
      <div
        className="w-full max-w-sm h-full bg-[var(--surface)] border-l border-[var(--line)] p-6 overflow-y-auto flex flex-col gap-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-4 border-b border-[var(--line)]">
          <div>
            <h2 className="text-base font-semibold">Görünüm ve Panel Düzeni</h2>
            <p className="text-xs text-[var(--text-subtle)] mt-0.5">Kendi çalışma alanınızı dilediğiniz gibi uyarlayın.</p>
          </div>
          <button onClick={onClose} className="crm-btn crm-btn-ghost !p-1.5" aria-label="Kapat">
            <X size={16} />
          </button>
        </div>

        <section>
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-subtle)] mb-2.5">Tema Yüzeyi</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'paper', label: 'Kağıt', swatch: '#faf9f6' },
                { id: 'graphite', label: 'Grafit', swatch: '#191d24' },
                { id: 'obsidian', label: 'Obsidyen', swatch: '#090a0c' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => updatePreferences({ theme: t.id })}
                className="flex items-center gap-2 px-3 py-2 rounded-md border text-xs font-medium cursor-pointer"
                style={{
                  borderColor: prefs.theme === t.id ? 'var(--accent)' : 'var(--line)',
                  background: prefs.theme === t.id ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                <span className="w-3.5 h-3.5 rounded-full border border-[var(--line-strong)]" style={{ background: t.swatch }} />
                {t.label}
              </button>
            ))}
          </div>
        </section>

        <section>
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-subtle)] mb-2.5">Vurgu Rengi</div>
          <div className="grid grid-cols-5 gap-2">
            {(
              [
                { id: 'ink', label: 'Mürekkep', color: '#18181b' },
                { id: 'emerald', label: 'Zümrüt', color: '#0f766e' },
                { id: 'cobalt', label: 'Kobalt', color: '#1d4ed8' },
                { id: 'terracotta', label: 'Bakır', color: '#c2410c' },
                { id: 'amber', label: 'Kehribar', color: '#b45309' },
              ] as { id: UserPreferences['accent']; label: string; color: string }[]
            ).map((a) => (
              <button
                key={a.id}
                title={a.label}
                onClick={() => updatePreferences({ accent: a.id })}
                className="flex flex-col items-center gap-1 py-2 rounded-md border cursor-pointer"
                style={{
                  borderColor: prefs.accent === a.id ? 'var(--accent)' : 'var(--line)',
                }}
              >
                <span className="w-5 h-5 rounded-full" style={{ background: a.color }} />
                <span className="text-[10px] text-[var(--text-muted)]">{a.label}</span>
              </button>
            ))}
          </div>
        </section>

        <section>
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-subtle)] mb-2.5">Tablo Yoğunluğu</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'comfortable', label: 'Rahat' },
                { id: 'compact', label: 'Kompakt' },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                onClick={() => updatePreferences({ density: d.id })}
                className="px-3 py-2 rounded-md border text-xs font-medium cursor-pointer"
                style={{
                  borderColor: prefs.density === d.id ? 'var(--accent)' : 'var(--line)',
                  background: prefs.density === d.id ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                {d.label}
              </button>
            ))}
          </div>
        </section>

        <section>
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-subtle)] mb-2.5">
            Ana Sayfa Modül Sıralaması
          </div>
          <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {prefs.dashboardWidgets.map((w, idx) => (
              <div key={w.id} className="flex items-center justify-between py-2.5 text-xs">
                <span className={w.visible ? 'text-[var(--text)]' : 'text-[var(--text-subtle)] line-through'}>
                  {WIDGET_LABELS[w.id] || w.id}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => moveWidget(idx, -1)}
                    disabled={idx === 0}
                    className="crm-btn crm-btn-ghost !p-1"
                    title="Yukarı Taşı"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    onClick={() => moveWidget(idx, 1)}
                    disabled={idx === prefs.dashboardWidgets.length - 1}
                    className="crm-btn crm-btn-ghost !p-1"
                    title="Aşağı Taşı"
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    onClick={() => toggleWidget(w.id)}
                    className="crm-btn crm-btn-ghost !p-1"
                    title={w.visible ? 'Gizle' : 'Göster'}
                  >
                    {w.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}