import React, { useEffect, useMemo, useState } from 'react'
import { Download, Plus, Trash2, X } from 'lucide-react'
import { apiFetch, formatCurrency } from '../lib/api'
import { exportRowsToCSV } from '../lib/export'
import { useAuth } from '../context/AuthContext'
import { canSeeCosts, canSeeTasks } from '../lib/permissions'
import { PermissionPicker } from '../components/PermissionPicker'
import type { AccessRule, CostItem, TaskItem } from '../types/crm'

const EMPTY_ACL: AccessRule = { scope: 'company', companyIds: [], roleAccess: {}, groupAccess: {}, userAccess: {} }

export function CostsTasksPage() {
  const { user, companies, groups, users, activeCompanyId } = useAuth()
  const allowCosts = canSeeCosts(user)
  const allowTasks = canSeeTasks(user)
  const [tab, setTab] = useState<'costs' | 'tasks'>(allowCosts ? 'costs' : 'tasks')
  const [costs, setCosts] = useState<CostItem[]>([])
  const [tasks, setTasks] = useState<TaskItem[]>([])
  const [loading, setLoading] = useState(true)

  const [costModal, setCostModal] = useState(false)
  const [editCostId, setEditCostId] = useState<string | null>(null)
  const [costForm, setCostForm] = useState({
    companyId: '', category: 'Operasyon', title: '', unitCost: 0, quantity: 1,
    currency: 'TRY', costDate: new Date().toISOString().slice(0, 10), status: 'planned', notes: '', acl: EMPTY_ACL,
  })

  const [taskModal, setTaskModal] = useState(false)
  const [editTaskId, setEditTaskId] = useState<string | null>(null)
  const [taskForm, setTaskForm] = useState({
    companyId: '', title: '', description: '', assignedUserId: '', assignedGroupId: '',
    priority: 'medium' as TaskItem['priority'], status: 'todo' as TaskItem['status'], dueAt: '', acl: EMPTY_ACL,
  })

  const load = async () => {
    setLoading(true)
    const [c, t] = await Promise.all([
      allowCosts ? apiFetch<CostItem[]>('/api/costs').catch(() => []) : Promise.resolve([]),
      allowTasks ? apiFetch<TaskItem[]>('/api/tasks').catch(() => []) : Promise.resolve([]),
    ])
    setCosts(c)
    setTasks(t)
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const compMap = Object.fromEntries(companies.map((c) => [c.id, c.name]))
  const userMap = Object.fromEntries(users.map((u) => [u.id, u.displayName]))
  const groupMap = Object.fromEntries(groups.map((g) => [g.id, g.name]))

  const fCosts = useMemo(() => (activeCompanyId ? costs.filter((c) => c.companyId === activeCompanyId) : costs), [costs, activeCompanyId])
  const fTasks = useMemo(() => (activeCompanyId ? tasks.filter((t) => t.companyId === activeCompanyId) : tasks), [tasks, activeCompanyId])

  const totalCosts = fCosts.reduce((s, c) => s + c.total, 0)
  const paidCosts = fCosts.filter((c) => c.status === 'paid').reduce((s, c) => s + c.total, 0)

  const canManageCosts = user?.role === 'admin' || user?.permissions.canManageCosts
  const canManageTasks = user?.role === 'admin' || user?.permissions.canManageTasks

  const saveCost = async (e: React.FormEvent) => {
    e.preventDefault()
    const body = { ...costForm, unitCost: Number(costForm.unitCost) || 0, quantity: Number(costForm.quantity) || 1 }
    if (editCostId) await apiFetch(`/api/costs/${editCostId}`, { method: 'PUT', body: JSON.stringify(body) })
    else await apiFetch('/api/costs', { method: 'POST', body: JSON.stringify(body) })
    setCostModal(false)
    await load()
  }

  const saveTask = async (e: React.FormEvent) => {
    e.preventDefault()
    if (editTaskId) await apiFetch(`/api/tasks/${editTaskId}`, { method: 'PUT', body: JSON.stringify(taskForm) })
    else await apiFetch('/api/tasks', { method: 'POST', body: JSON.stringify(taskForm) })
    setTaskModal(false)
    await load()
  }

  const quickTaskStatus = async (t: TaskItem, status: TaskItem['status']) => {
    await apiFetch(`/api/tasks/${t.id}`, { method: 'PUT', body: JSON.stringify({ ...t, status }) })
    await load()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
        <div className="flex items-center gap-1">
          {allowCosts && (
            <button
              onClick={() => setTab('costs')}
              className="px-3.5 py-1.5 text-sm font-medium rounded-md cursor-pointer"
              style={{ background: tab === 'costs' ? 'var(--accent-soft)' : 'transparent', color: tab === 'costs' ? 'var(--accent)' : 'var(--text-muted)' }}
            >
              Maliyet Tablosu ({fCosts.length})
            </button>
          )}
          {allowTasks && (
            <button
              onClick={() => setTab('tasks')}
              className="px-3.5 py-1.5 text-sm font-medium rounded-md cursor-pointer"
              style={{ background: tab === 'tasks' ? 'var(--accent-soft)' : 'transparent', color: tab === 'tasks' ? 'var(--accent)' : 'var(--text-muted)' }}
            >
              Görev Tablosu ({fTasks.length})
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {tab === 'costs' ? (
            <>
              <button
                onClick={() => exportRowsToCSV(['Tarih', 'Başlık', 'Kategori', 'Şirket', 'Birim', 'Adet', 'Toplam', 'Durum'], fCosts.map((c) => [c.costDate, c.title, c.category, compMap[c.companyId] || 'Genel', c.unitCost, c.quantity, c.total, c.status]), 'maliyet-tablosu')}
                className="crm-btn text-xs"
              >
                <Download size={14} /> CSV
              </button>
              {canManageCosts && (
                <button
                  onClick={() => {
                    setEditCostId(null)
                    setCostForm({ companyId: activeCompanyId || companies[0]?.id || '', category: 'Operasyon', title: '', unitCost: 0, quantity: 1, currency: 'TRY', costDate: new Date().toISOString().slice(0, 10), status: 'planned', notes: '', acl: EMPTY_ACL })
                    setCostModal(true)
                  }}
                  className="crm-btn crm-btn-primary text-xs"
                >
                  <Plus size={14} /> Maliyet Ekle
                </button>
              )}
            </>
          ) : (
            <>
              <button
                onClick={() => exportRowsToCSV(['Görev', 'Şirket', 'Sorumlu', 'Klasman', 'Öncelik', 'Durum', 'Teslim'], fTasks.map((t) => [t.title, compMap[t.companyId] || 'Genel', userMap[t.assignedUserId || ''] || '', groupMap[t.assignedGroupId || ''] || '', t.priority, t.status, t.dueAt || '']), 'gorev-tablosu')}
                className="crm-btn text-xs"
              >
                <Download size={14} /> CSV
              </button>
              {canManageTasks && (
                <button
                  onClick={() => {
                    setEditTaskId(null)
                    setTaskForm({ companyId: activeCompanyId || companies[0]?.id || '', title: '', description: '', assignedUserId: '', assignedGroupId: '', priority: 'medium', status: 'todo', dueAt: '', acl: EMPTY_ACL })
                    setTaskModal(true)
                  }}
                  className="crm-btn crm-btn-primary text-xs"
                >
                  <Plus size={14} /> Görev Ekle
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {loading ? (
        <div className="py-10 text-sm text-[var(--text-subtle)]">Yükleniyor...</div>
      ) : tab === 'costs' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-8 text-sm pb-3 border-b border-[var(--line)]">
            <div><span className="text-xs text-[var(--text-subtle)] block">Toplam Maliyet</span><strong className="font-mono-num text-lg">{formatCurrency(totalCosts)}</strong></div>
            <div><span className="text-xs text-[var(--text-subtle)] block">Ödenen</span><strong className="font-mono-num text-lg" style={{ color: 'var(--ok)' }}>{formatCurrency(paidCosts)}</strong></div>
            <div><span className="text-xs text-[var(--text-subtle)] block">Bekleyen / Planlı</span><strong className="font-mono-num text-lg">{formatCurrency(totalCosts - paidCosts)}</strong></div>
          </div>

          <div className="overflow-x-auto">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Tarih</th>
                  <th>Kalem / Açıklama</th>
                  <th>Kategori</th>
                  <th>Şirket</th>
                  <th className="text-right">Birim × Adet</th>
                  <th className="text-right">Toplam</th>
                  <th>Durum</th>
                  <th className="text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {fCosts.map((c) => (
                  <tr key={c.id}>
                    <td className="font-mono-num text-xs text-[var(--text-muted)]">{c.costDate}</td>
                    <td>
                      <div className="font-medium">{c.title}</div>
                      {c.notes && <div className="text-xs text-[var(--text-subtle)]">{c.notes}</div>}
                    </td>
                    <td className="text-xs text-[var(--text-muted)]">{c.category}</td>
                    <td className="text-xs text-[var(--text-muted)]">{compMap[c.companyId] || 'Genel'}</td>
                    <td className="text-right font-mono-num text-xs text-[var(--text-muted)]">{c.unitCost.toLocaleString('tr-TR')} × {c.quantity}</td>
                    <td className="text-right font-mono-num font-medium">{formatCurrency(c.total, c.currency)}</td>
                    <td>
                      <span className="text-xs px-2 py-0.5 rounded bg-[var(--surface-2)]">
                        {c.status === 'paid' ? 'Ödendi' : c.status === 'pending' ? 'Bekliyor' : c.status === 'cancelled' ? 'İptal' : 'Planlı'}
                      </span>
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {(c.accessLevel === 'edit' || c.accessLevel === 'manage') && (
                        <button
                          onClick={() => {
                            setEditCostId(c.id)
                            setCostForm({ companyId: c.companyId, category: c.category, title: c.title, unitCost: c.unitCost, quantity: c.quantity, currency: c.currency, costDate: c.costDate, status: c.status, notes: c.notes, acl: c.acl || EMPTY_ACL })
                            setCostModal(true)
                          }}
                          className="crm-btn crm-btn-ghost !py-1 !px-2 text-xs"
                        >
                          Düzenle
                        </button>
                      )}
                      {c.accessLevel === 'manage' && (
                        <button onClick={async () => { if (confirm('Silinsin mi?')) { await apiFetch(`/api/costs/${c.id}`, { method: 'DELETE' }); load() } }} className="crm-btn crm-btn-danger !p-1.5">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {fCosts.length === 0 && (
                  <tr><td colSpan={8} className="text-center py-8 text-[var(--text-subtle)]">Henüz maliyet kaydı yok.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="crm-table">
            <thead>
              <tr>
                <th>Görev</th>
                <th>Şirket</th>
                <th>Atanan / Klasman</th>
                <th>Öncelik</th>
                <th>Teslim</th>
                <th>Durum</th>
                <th className="text-right">İşlem</th>
              </tr>
            </thead>
            <tbody>
              {fTasks.map((t) => (
                <tr key={t.id}>
                  <td>
                    <div className={t.status === 'done' ? 'line-through text-[var(--text-subtle)]' : 'font-medium'}>{t.title}</div>
                    {t.description && <div className="text-xs text-[var(--text-subtle)]">{t.description}</div>}
                  </td>
                  <td className="text-xs text-[var(--text-muted)]">{compMap[t.companyId] || 'Genel'}</td>
                  <td className="text-xs">
                    <div>{userMap[t.assignedUserId || ''] || '—'}</div>
                    {t.assignedGroupId && <div className="text-[var(--text-subtle)]">{groupMap[t.assignedGroupId]}</div>}
                  </td>
                  <td>
                    <span
                      className="text-xs px-2 py-0.5 rounded"
                      style={{
                        background: t.priority === 'urgent' ? 'var(--danger-bg)' : t.priority === 'high' ? 'var(--warn-bg)' : 'var(--surface-2)',
                        color: t.priority === 'urgent' ? 'var(--danger)' : t.priority === 'high' ? 'var(--warn)' : 'var(--text-muted)',
                      }}
                    >
                      {t.priority === 'urgent' ? 'Acil' : t.priority === 'high' ? 'Yüksek' : t.priority === 'low' ? 'Düşük' : 'Orta'}
                    </span>
                  </td>
                  <td className="font-mono-num text-xs text-[var(--text-muted)]">{t.dueAt || '—'}</td>
                  <td>
                    <select
                      className="crm-input !w-32 !py-1 !text-xs"
                      value={t.status}
                      disabled={t.accessLevel === 'view'}
                      onChange={(e) => quickTaskStatus(t, e.target.value as TaskItem['status'])}
                    >
                      <option value="todo">Yapılacak</option>
                      <option value="in_progress">Devam Ediyor</option>
                      <option value="review">Kontrolde</option>
                      <option value="done">Tamamlandı</option>
                    </select>
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {(t.accessLevel === 'edit' || t.accessLevel === 'manage') && (
                      <button
                        onClick={() => {
                          setEditTaskId(t.id)
                          setTaskForm({ companyId: t.companyId, title: t.title, description: t.description, assignedUserId: t.assignedUserId || '', assignedGroupId: t.assignedGroupId || '', priority: t.priority, status: t.status, dueAt: t.dueAt || '', acl: t.acl || EMPTY_ACL })
                          setTaskModal(true)
                        }}
                        className="crm-btn crm-btn-ghost !py-1 !px-2 text-xs"
                      >
                        Düzenle
                      </button>
                    )}
                    {t.accessLevel === 'manage' && (
                      <button onClick={async () => { if (confirm('Silinsin mi?')) { await apiFetch(`/api/tasks/${t.id}`, { method: 'DELETE' }); load() } }} className="crm-btn crm-btn-danger !p-1.5">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {fTasks.length === 0 && (
                <tr><td colSpan={7} className="text-center py-8 text-[var(--text-subtle)]">Henüz görev yok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Cost Modal */}
      {costModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={() => setCostModal(false)}>
          <form onSubmit={saveCost} onClick={(e) => e.stopPropagation()} className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-[var(--surface)] border border-[var(--line)] rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
              <h3 className="font-semibold">{editCostId ? 'Maliyet Düzenle' : 'Yeni Maliyet Kalemi'}</h3>
              <button type="button" onClick={() => setCostModal(false)} className="crm-btn crm-btn-ghost !p-1"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--text-muted)] mb-1">Kalem Adı *</label>
                <input required className="crm-input" value={costForm.title} onChange={(e) => setCostForm({ ...costForm, title: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Kategori</label>
                <input className="crm-input" value={costForm.category} onChange={(e) => setCostForm({ ...costForm, category: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Şirket</label>
                <select className="crm-input" value={costForm.companyId} onChange={(e) => setCostForm({ ...costForm, companyId: e.target.value })}>
                  <option value="">Genel</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Birim Maliyet</label>
                <input type="number" step="0.01" className="crm-input font-mono-num" value={costForm.unitCost} onChange={(e) => setCostForm({ ...costForm, unitCost: Number(e.target.value) })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Adet / Miktar</label>
                <input type="number" step="0.01" className="crm-input font-mono-num" value={costForm.quantity} onChange={(e) => setCostForm({ ...costForm, quantity: Number(e.target.value) })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Tarih</label>
                <input type="date" className="crm-input font-mono-num" value={costForm.costDate} onChange={(e) => setCostForm({ ...costForm, costDate: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Durum</label>
                <select className="crm-input" value={costForm.status} onChange={(e) => setCostForm({ ...costForm, status: e.target.value })}>
                  <option value="planned">Planlı</option>
                  <option value="pending">Bekliyor</option>
                  <option value="paid">Ödendi</option>
                  <option value="cancelled">İptal</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Not</label>
              <input className="crm-input" value={costForm.notes} onChange={(e) => setCostForm({ ...costForm, notes: e.target.value })} />
            </div>
            <PermissionPicker value={costForm.acl} onChange={(acl) => setCostForm({ ...costForm, acl })} />
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--line)]">
              <button type="button" onClick={() => setCostModal(false)} className="crm-btn">İptal</button>
              <button type="submit" className="crm-btn crm-btn-primary">Kaydet</button>
            </div>
          </form>
        </div>
      )}

      {/* Task Modal */}
      {taskModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={() => setTaskModal(false)}>
          <form onSubmit={saveTask} onClick={(e) => e.stopPropagation()} className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-[var(--surface)] border border-[var(--line)] rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
              <h3 className="font-semibold">{editTaskId ? 'Görevi Düzenle' : 'Yeni Görev'}</h3>
              <button type="button" onClick={() => setTaskModal(false)} className="crm-btn crm-btn-ghost !p-1"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--text-muted)] mb-1">Görev Başlığı *</label>
                <input required className="crm-input" value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--text-muted)] mb-1">Açıklama</label>
                <textarea rows={2} className="crm-input" value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Şirket</label>
                <select className="crm-input" value={taskForm.companyId} onChange={(e) => setTaskForm({ ...taskForm, companyId: e.target.value })}>
                  <option value="">Genel</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Atanan Kişi</label>
                <select className="crm-input" value={taskForm.assignedUserId} onChange={(e) => setTaskForm({ ...taskForm, assignedUserId: e.target.value })}>
                  <option value="">Seçilmedi</option>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Atanan Klasman</label>
                <select className="crm-input" value={taskForm.assignedGroupId} onChange={(e) => setTaskForm({ ...taskForm, assignedGroupId: e.target.value })}>
                  <option value="">Seçilmedi</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Öncelik</label>
                <select className="crm-input" value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value as TaskItem['priority'] })}>
                  <option value="low">Düşük</option>
                  <option value="medium">Orta</option>
                  <option value="high">Yüksek</option>
                  <option value="urgent">Acil</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Teslim Tarihi</label>
                <input type="date" className="crm-input font-mono-num" value={taskForm.dueAt} onChange={(e) => setTaskForm({ ...taskForm, dueAt: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Durum</label>
                <select className="crm-input" value={taskForm.status} onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value as TaskItem['status'] })}>
                  <option value="todo">Yapılacak</option>
                  <option value="in_progress">Devam Ediyor</option>
                  <option value="review">Kontrolde</option>
                  <option value="done">Tamamlandı</option>
                </select>
              </div>
            </div>
            <PermissionPicker value={taskForm.acl} onChange={(acl) => setTaskForm({ ...taskForm, acl })} />
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--line)]">
              <button type="button" onClick={() => setTaskModal(false)} className="crm-btn">İptal</button>
              <button type="submit" className="crm-btn crm-btn-primary">Kaydet</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}