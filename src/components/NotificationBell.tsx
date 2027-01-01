import { useEffect, useState } from 'react'
import { Bell, CalendarClock, Check, CheckCircle2, X } from 'lucide-react'
import { apiFetch, formatCurrency } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import type { NotificationsResponse, PaymentNotification } from '../types/crm'

export function NotificationBell() {
  const { user, companies, activeCompanyId } = useAuth()
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<NotificationsResponse | null>(null)
  const [busyId, setBusyId] = useState('')

  const load = async () => {
    if (!user) return
    try {
      const res = await apiFetch<NotificationsResponse>('/api/notifications')
      setData(res)
    } catch {
      // ignore silent refresh error
    }
  }

  useEffect(() => {
    load()
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [user?.id])

  if (!user) return null

  const compMap = Object.fromEntries(companies.map((c) => [c.id, c.name]))
  const isEmp = user.role === 'employee'
  const canMarkPaid = user.role === 'admin' || user.role === 'manager' || user.role === 'accountant' || Boolean(user.permissions.canManageCosts || user.permissions.canManageCommissions)

  const list = (data?.notifications || []).filter((n) => !activeCompanyId || n.companyId === activeCompanyId)
  const unread = list.filter((n) => !n.isRead && n.status !== 'paid').length
  const dueCount = list.filter((n) => n.status === 'due').length

  const markRead = async (n: PaymentNotification) => {
    setBusyId(n.id)
    try {
      await apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' })
      await load()
    } finally {
      setBusyId('')
    }
  }

  const markPaid = async (n: PaymentNotification) => {
    setBusyId(n.id)
    try {
      await apiFetch(`/api/notifications/${n.id}/paid`, { method: 'POST' })
      await load()
    } finally {
      setBusyId('')
    }
  }

  const badgeCount = dueCount > 0 ? dueCount : unread

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => { setOpen(!open); if (!open) load() }}
        className="crm-btn !py-1 !px-2.5 text-xs relative"
        title="Aylık Ödeme & Komisyon Bildirimleri"
      >
        <Bell size={13} />
        <span className="hidden md:inline">Bildirimler</span>
        {badgeCount > 0 && (
          <span
            className="text-[10px] font-mono-num font-semibold px-1.5 py-0.2 rounded-full"
            style={{
              background: dueCount > 0 ? 'var(--danger)' : 'var(--accent)',
              color: '#fff',
            }}
          >
            {badgeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/35 flex justify-end"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md h-full bg-[var(--surface)] border-l border-[var(--line)] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[var(--line)] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold flex items-center gap-1.5">
                  <CalendarClock size={15} style={{ color: 'var(--accent)' }} />
                  {isEmp ? 'Komisyon Ödeme Takvimim' : 'Aylık Tahsilat & Komisyon Bildirimleri'}
                </h3>
                <p className="text-[11px] text-[var(--text-subtle)]">
                  {isEmp
                    ? 'Yalnızca size ait anlaşmaların aylık ödeme günleri gösterilir.'
                    : 'Her ayın anlaşma ödeme gününde otomatik oluşur (gelecek tahsilat, gidecek komisyon & net).'}
                </p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="crm-btn crm-btn-ghost !p-1"><X size={16} /></button>
            </div>

            {!isEmp && data && (
              <div className="grid grid-cols-2 gap-px bg-[var(--line)] border-b border-[var(--line)] text-xs font-mono-num">
                <div className="bg-[var(--surface-2)] p-3">
                  <div className="text-[10px] text-[var(--text-subtle)]">Beklenen Aylık Tahsilat</div>
                  <div className="font-semibold mt-0.5" style={{ color: 'var(--ok)' }}>+{formatCurrency(data.summary.totalIncoming)}</div>
                </div>
                <div className="bg-[var(--surface-2)] p-3">
                  <div className="text-[10px] text-[var(--text-subtle)]">Ödenecek Komisyon</div>
                  <div className="font-semibold mt-0.5" style={{ color: 'var(--warn)' }}>-{formatCurrency(data.summary.totalCommission)}</div>
                </div>
                <div className="bg-[var(--surface-2)] p-3">
                  <div className="text-[10px] text-[var(--text-subtle)]">Tahmini Aylık Maliyet</div>
                  <div className="font-semibold mt-0.5" style={{ color: 'var(--danger)' }}>-{formatCurrency(data.summary.totalExpense)}</div>
                </div>
                <div className="bg-[var(--surface-2)] p-3">
                  <div className="text-[10px] text-[var(--text-subtle)]">Müdür Havuzu (Net)</div>
                  <div className="font-semibold mt-0.5" style={{ color: 'var(--accent)' }}>{formatCurrency(data.summary.totalNetManager)}</div>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--line)]">
              {list.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--text-subtle)]">
                  Henüz bekleyen aylık ödeme veya komisyon bildirimi yok.
                </div>
              ) : (
                list.map((n) => (
                  <div key={n.id} className="p-4 space-y-2" style={{ background: !n.isRead && n.status !== 'paid' ? 'var(--surface-2)' : 'transparent' }}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold">{n.businessName}</div>
                        <div className="text-[11px] text-[var(--text-subtle)] font-mono-num">
                          Her ayın <strong>{n.paymentDay}. günü</strong> · Tarih: <strong>{n.dueDate}</strong>
                          {compMap[n.companyId] && ` · ${compMap[n.companyId]}`}
                        </div>
                      </div>
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0"
                        style={
                          n.status === 'paid'
                            ? { background: 'var(--ok-bg)', color: 'var(--ok)' }
                            : n.status === 'due'
                            ? { background: 'var(--danger-bg)', color: 'var(--danger)' }
                            : { background: 'var(--warn-bg)', color: 'var(--warn)' }
                        }
                      >
                        {n.status === 'paid' ? 'Ödendi' : n.status === 'due' ? 'Ödeme Günü' : 'Yaklaşıyor'}
                      </span>
                    </div>

                    {isEmp ? (
                      <div className="text-xs font-mono-num flex items-center justify-between pt-1">
                        <span className="text-[var(--text-muted)]">Alacağın Aylık Komisyon:</span>
                        <strong style={{ color: 'var(--ok)' }}>{formatCurrency(n.commissionAmount)}</strong>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] font-mono-num pt-1">
                        <div>Gelecek: <strong style={{ color: 'var(--ok)' }}>+{formatCurrency(n.incomingAmount)}</strong></div>
                        <div>Komisyon{n.salespersonName ? ` (${n.salespersonName})` : ''}: <strong style={{ color: 'var(--warn)' }}>-{formatCurrency(n.commissionAmount)}</strong></div>
                        <div>Gider/Maliyet: <strong style={{ color: 'var(--danger)' }}>-{formatCurrency(n.expenseAmount)}</strong></div>
                        <div>Müdür Net: <strong style={{ color: 'var(--accent)' }}>{formatCurrency(n.netManagerAmount)}</strong></div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                      {!n.isRead && n.status !== 'paid' && (
                        <button
                          type="button"
                          disabled={busyId === n.id}
                          onClick={() => markRead(n)}
                          className="crm-btn crm-btn-ghost !py-1 !px-2 text-[11px]"
                        >
                          <Check size={11} /> Okundu
                        </button>
                      )}
                      {canMarkPaid && n.status !== 'paid' && (
                        <button
                          type="button"
                          disabled={busyId === n.id}
                          onClick={() => markPaid(n)}
                          className="crm-btn crm-btn-primary !py-1 !px-2 text-[11px]"
                        >
                          <CheckCircle2 size={11} /> Tahsil Edildi / Ödendi
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}