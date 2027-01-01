import React, { useEffect, useMemo, useState } from 'react'
import { Database, Download, Plus, Search, Settings2, Trash2, X } from 'lucide-react'
import { apiFetch } from '../lib/api'
import { exportRowsToCSV } from '../lib/export'
import { useAuth } from '../context/AuthContext'
import { PermissionPicker } from '../components/PermissionPicker'
import type { AccessLevel, AccessRule, CustomRow, CustomTable, TableColumn } from '../types/crm'

const EMPTY_ACL: AccessRule = { scope: 'company', companyIds: [], roleAccess: {}, groupAccess: {}, userAccess: {} }

function slugKey(label: string): string {
  const tr: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', İ: 'i', Ö: 'o', Ş: 's', Ü: 'u' }
  const cleaned = label
    .split('')
    .map((ch) => tr[ch] || ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return cleaned && /^[a-z_]/.test(cleaned) ? cleaned.slice(0, 40) : `col_${Math.random().toString(36).slice(2, 6)}`
}

export function TablesPage() {
  const { user, companies, activeCompanyId } = useAuth()
  const [tables, setTables] = useState<CustomTable[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
  const [activeTable, setActiveTable] = useState<CustomTable | null>(null)
  const [accessLevel, setAccessLevel] = useState<AccessLevel>('view')
  const [rows, setRows] = useState<CustomRow[]>([])
  const [search, setSearch] = useState('')
  const [sortKey, setSortKey] = useState('')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [newRowData, setNewRowData] = useState<Record<string, unknown>>({})
  const [showSchemaModal, setShowSchemaModal] = useState(false)
  const [editingTableId, setEditingTableId] = useState<string | null>(null)

  const [schemaForm, setSchemaForm] = useState<{
    name: string
    description: string
    folder: string
    companyId: string
    columns: TableColumn[]
    acl: AccessRule
  }>({
    name: '',
    description: '',
    folder: 'Genel',
    companyId: '',
    columns: [
      { key: 'baslik', label: 'Başlık', type: 'text', required: true },
      { key: 'durum', label: 'Durum', type: 'select', options: ['Yeni', 'İşlemde', 'Tamamlandı'] },
      { key: 'tutar', label: 'Tutar', type: 'currency' },
      { key: 'tarih', label: 'Tarih', type: 'date' },
    ],
    acl: EMPTY_ACL,
  })

  const canCreateTable = user?.role === 'admin' || user?.permissions.canCreateTables

  const loadTables = async (pickId?: string) => {
    const list = await apiFetch<CustomTable[]>('/api/tables').catch(() => [])
    setTables(list)
    const nextId = pickId || selectedId || list[0]?.id || ''
    if (nextId && list.some((t) => t.id === nextId)) {
      setSelectedId(nextId)
    } else if (list[0]) {
      setSelectedId(list[0].id)
    } else {
      setSelectedId('')
      setActiveTable(null)
      setRows([])
    }
  }

  const loadRows = async (id: string) => {
    if (!id) return
    const res = await apiFetch<{ table: CustomTable; accessLevel: AccessLevel; rows: CustomRow[] }>(`/api/tables/${id}/rows`)
    setActiveTable(res.table)
    setAccessLevel(res.accessLevel)
    setRows(res.rows)
    setNewRowData({})
  }

  useEffect(() => { loadTables() }, [])
  useEffect(() => { if (selectedId) loadRows(selectedId) }, [selectedId])

  const visibleTables = useMemo(
    () => (activeCompanyId ? tables.filter((t) => t.companyId === activeCompanyId || (t.acl?.companyIds || []).includes(activeCompanyId)) : tables),
    [tables, activeCompanyId]
  )

  const filteredRows = useMemo(() => {
    let list = rows
    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter((r) => Object.values(r.data).some((v) => String(v ?? '').toLowerCase().includes(q)))
    }
    if (sortKey) {
      list = [...list].sort((a, b) => {
        const av = String(a.data[sortKey] ?? '')
        const bv = String(b.data[sortKey] ?? '')
        return sortDir === 'asc' ? av.localeCompare(bv, 'tr', { numeric: true }) : bv.localeCompare(av, 'tr', { numeric: true })
      })
    }
    return list
  }, [rows, search, sortKey, sortDir])

  const canEditRows = accessLevel === 'edit' || accessLevel === 'manage'
  const canManageTable = accessLevel === 'manage'

  const openNewSchema = () => {
    setEditingTableId(null)
    setSchemaForm({
      name: '',
      description: '',
      folder: 'Genel',
      companyId: activeCompanyId || companies[0]?.id || '',
      columns: [
        { key: 'kayit_adi', label: 'Kayıt Adı', type: 'text', required: true },
        { key: 'sorumlu', label: 'Sorumlu', type: 'text' },
        { key: 'durum', label: 'Durum', type: 'select', options: ['Bekliyor', 'Aktif', 'Tamamlandı'] },
        { key: 'tutar', label: 'Tutar', type: 'currency' },
      ],
      acl: EMPTY_ACL,
    })
    setShowSchemaModal(true)
  }

  const openEditSchema = (t: CustomTable) => {
    setEditingTableId(t.id)
    setSchemaForm({
      name: t.name,
      description: t.description,
      folder: t.folder || 'Genel',
      companyId: t.companyId || '',
      columns: t.columns.length ? t.columns : [{ key: 'ad', label: 'Ad', type: 'text' }],
      acl: t.acl || EMPTY_ACL,
    })
    setShowSchemaModal(true)
  }

  const saveSchema = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanCols = schemaForm.columns
      .filter((c) => c.label.trim())
      .map((c) => ({ ...c, key: c.key?.trim() || slugKey(c.label) }))
    const payload = { ...schemaForm, columns: cleanCols }
    if (editingTableId) {
      await apiFetch(`/api/tables/${editingTableId}`, { method: 'PUT', body: JSON.stringify(payload) })
      setShowSchemaModal(false)
      await loadTables(editingTableId)
      await loadRows(editingTableId)
    } else {
      const created = await apiFetch<CustomTable>('/api/tables', { method: 'POST', body: JSON.stringify(payload) })
      setShowSchemaModal(false)
      await loadTables(created.id)
    }
  }

  const addRow = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeTable) return
    await apiFetch(`/api/tables/${activeTable.id}/rows`, {
      method: 'POST',
      body: JSON.stringify({ data: newRowData }),
    })
    await loadRows(activeTable.id)
    await loadTables(activeTable.id)
  }

  const updateCell = async (row: CustomRow, colKey: string, val: unknown) => {
    if (!activeTable || !canEditRows) return
    const nextData = { ...row.data, [colKey]: val }
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, data: nextData } : r)))
    await apiFetch(`/api/tables/${activeTable.id}/rows/${row.id}`, {
      method: 'PUT',
      body: JSON.stringify({ data: nextData }),
    })
  }

  const deleteRow = async (rowId: string) => {
    if (!activeTable) return
    await apiFetch(`/api/tables/${activeTable.id}/rows/${rowId}`, { method: 'DELETE' })
    setRows((prev) => prev.filter((r) => r.id !== rowId))
  }

  const deleteTable = async () => {
    if (!activeTable || !confirm(`"${activeTable.name}" tablosu ve tüm kayıtları silinsin mi?`)) return
    await apiFetch(`/api/tables/${activeTable.id}`, { method: 'DELETE' })
    await loadTables()
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6">
      {/* Table List Rail */}
      <aside className="space-y-3 lg:border-r lg:border-[var(--line)] lg:pr-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--text-subtle)]">
            Access / SQL Tabloları
          </span>
          {canCreateTable && (
            <button onClick={openNewSchema} className="crm-btn crm-btn-primary !py-1 !px-2 text-xs">
              <Plus size={13} /> Yeni
            </button>
          )}
        </div>

        <div className="space-y-1">
          {visibleTables.map((t) => {
            const active = t.id === selectedId
            return (
              <button
                key={t.id}
                onClick={() => setSelectedId(t.id)}
                className="w-full text-left px-2.5 py-2 rounded-md transition-colors cursor-pointer"
                style={{
                  background: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text)',
                }}
              >
                <div className="flex items-center justify-between gap-2 text-sm font-medium">
                  <span className="flex items-center gap-2 truncate">
                    <Database size={14} className="shrink-0" />
                    <span className="truncate">{t.name}</span>
                  </span>
                  <span className="font-mono-num text-[11px] text-[var(--text-subtle)]">{t.rowCount ?? 0}</span>
                </div>
                <div className="text-[11px] text-[var(--text-subtle)] pl-5 truncate">{t.folder}</div>
              </button>
            )
          })}
          {visibleTables.length === 0 && (
            <div className="text-xs text-[var(--text-subtle)] py-6">
              Henüz özel tablo oluşturulmadı. Access tarzı sütunlu tablolar oluşturup klasmanlara yetki verebilirsiniz.
            </div>
          )}
        </div>
      </aside>

      {/* Active Table Workspace */}
      <section className="min-w-0 space-y-4">
        {!activeTable ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-sm text-[var(--text-muted)]">Bir tablo seçin veya yeni dinamik veritabanı tablosu oluşturun.</p>
            {canCreateTable && (
              <button onClick={openNewSchema} className="crm-btn crm-btn-primary text-xs">
                <Plus size={14} /> İlk Tabloyu Oluştur
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--line)]">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold">{activeTable.name}</h2>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-[var(--surface-2)] text-[var(--text-muted)]">
                    {accessLevel === 'manage' ? 'Tam Yetki' : accessLevel === 'edit' ? 'Düzenleyebilir' : 'Sadece Görüntüleme'}
                  </span>
                </div>
                {activeTable.description && <p className="text-xs text-[var(--text-subtle)] mt-0.5">{activeTable.description}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-subtle)]" />
                  <input
                    className="crm-input !pl-8 !py-1.5 !text-xs !w-48"
                    placeholder="Tabloda ara..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <button
                  onClick={() =>
                    exportRowsToCSV(
                      activeTable.columns.map((c) => c.label),
                      filteredRows.map((r) => activeTable.columns.map((c) => String(r.data[c.key] ?? ''))),
                      activeTable.name
                    )
                  }
                  className="crm-btn text-xs !py-1.5"
                >
                  <Download size={13} /> CSV
                </button>
                {canManageTable && (
                  <>
                    <button onClick={() => openEditSchema(activeTable)} className="crm-btn text-xs !py-1.5">
                      <Settings2 size={13} /> Sütunlar & Yetki
                    </button>
                    <button onClick={deleteTable} className="crm-btn crm-btn-danger !p-1.5" title="Tabloyu Sil">
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Quick Record Entry Bar */}
            {canEditRows && (
              <form onSubmit={addRow} className="flex flex-wrap items-end gap-2 pb-4 border-b border-[var(--line)]">
                {activeTable.columns.map((col) => (
                  <div key={col.key} className="min-w-[130px] flex-1">
                    <label className="block text-[11px] text-[var(--text-subtle)] mb-1">{col.label}</label>
                    {col.type === 'select' ? (
                      <select
                        className="crm-input !py-1.5 !text-xs"
                        value={String(newRowData[col.key] ?? '')}
                        onChange={(e) => setNewRowData({ ...newRowData, [col.key]: e.target.value })}
                      >
                        <option value="">Seç...</option>
                        {(col.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                      </select>
                    ) : col.type === 'checkbox' ? (
                      <label className="flex items-center gap-2 py-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={Boolean(newRowData[col.key])}
                          onChange={(e) => setNewRowData({ ...newRowData, [col.key]: e.target.checked })}
                        />
                        Evet
                      </label>
                    ) : (
                      <input
                        type={col.type === 'number' || col.type === 'currency' ? 'number' : col.type === 'date' ? 'date' : col.type === 'datetime' ? 'datetime-local' : 'text'}
                        step={col.type === 'currency' ? '0.01' : undefined}
                        required={col.required}
                        className="crm-input !py-1.5 !text-xs"
                        value={String(newRowData[col.key] ?? '')}
                        onChange={(e) => setNewRowData({ ...newRowData, [col.key]: e.target.value })}
                      />
                    )}
                  </div>
                ))}
                <button type="submit" className="crm-btn crm-btn-primary !py-1.5 text-xs shrink-0">
                  <Plus size={14} /> Kayıt Ekle
                </button>
              </form>
            )}

            {/* Live Editable Grid */}
            <div className="overflow-x-auto">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th className="w-10">#</th>
                    {activeTable.columns.map((col) => (
                      <th
                        key={col.key}
                        onClick={() => {
                          if (sortKey === col.key) setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
                          else { setSortKey(col.key); setSortDir('asc') }
                        }}
                        className="cursor-pointer select-none"
                      >
                        {col.label} {sortKey === col.key ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                      </th>
                    ))}
                    {canEditRows && <th className="w-10"></th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row, idx) => (
                    <tr key={row.id}>
                      <td className="font-mono-num text-xs text-[var(--text-subtle)]">{idx + 1}</td>
                      {activeTable.columns.map((col) => {
                        const val = row.data[col.key]
                        if (!canEditRows) {
                          return (
                            <td key={col.key} className="text-xs">
                              {col.type === 'checkbox' ? (val ? 'Evet' : 'Hayır') : String(val ?? '—')}
                            </td>
                          )
                        }
                        return (
                          <td key={col.key} className="!py-1">
                            {col.type === 'select' ? (
                              <select
                                className="bg-transparent border border-transparent hover:border-[var(--line)] focus:border-[var(--accent)] rounded px-1.5 py-1 text-xs outline-none w-full"
                                value={String(val ?? '')}
                                onChange={(e) => updateCell(row, col.key, e.target.value)}
                              >
                                <option value="">—</option>
                                {(col.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                              </select>
                            ) : col.type === 'checkbox' ? (
                              <input
                                type="checkbox"
                                checked={Boolean(val)}
                                onChange={(e) => updateCell(row, col.key, e.target.checked)}
                              />
                            ) : (
                              <input
                                type={col.type === 'number' || col.type === 'currency' ? 'number' : col.type === 'date' ? 'date' : 'text'}
                                className="bg-transparent border border-transparent hover:border-[var(--line)] focus:border-[var(--accent)] rounded px-1.5 py-1 text-xs outline-none w-full font-mono-num"
                                defaultValue={String(val ?? '')}
                                onBlur={(e) => {
                                  if (e.target.value !== String(val ?? '')) updateCell(row, col.key, e.target.value)
                                }}
                              />
                            )}
                          </td>
                        )
                      })}
                      {canEditRows && (
                        <td>
                          <button onClick={() => deleteRow(row.id)} className="crm-btn crm-btn-danger !p-1">
                            <Trash2 size={13} />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {filteredRows.length === 0 && (
                    <tr>
                      <td colSpan={activeTable.columns.length + 2} className="text-center py-8 text-xs text-[var(--text-subtle)]">
                        Kayıt yok. Yukarıdaki formdan anında satır ekleyebilirsiniz.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Schema & ACL Modal */}
      {showSchemaModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={() => setShowSchemaModal(false)}>
          <form onSubmit={saveSchema} onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[var(--surface)] border border-[var(--line)] rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
              <h3 className="font-semibold">{editingTableId ? 'Tablo Şeması ve Yetkiler' : 'Yeni Dinamik Tablo (Access Tarzı)'}</h3>
              <button type="button" onClick={() => setShowSchemaModal(false)} className="crm-btn crm-btn-ghost !p-1"><X size={16} /></button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--text-muted)] mb-1">Tablo Adı *</label>
                <input required className="crm-input" placeholder="Örn: Satış Takip Listesi" value={schemaForm.name} onChange={(e) => setSchemaForm({ ...schemaForm, name: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Klasör</label>
                <input className="crm-input" value={schemaForm.folder} onChange={(e) => setSchemaForm({ ...schemaForm, folder: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[var(--text-muted)] mb-1">Açıklama</label>
                <input className="crm-input" value={schemaForm.description} onChange={(e) => setSchemaForm({ ...schemaForm, description: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Şirket *</label>
                <select required={user?.role !== 'admin'} className="crm-input" value={schemaForm.companyId} onChange={(e) => setSchemaForm({ ...schemaForm, companyId: e.target.value })}>
                  {user?.role === 'admin' && <option value="">Sadece Yönetici (Şirketsiz)</option>}
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[var(--line)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-muted)]">Sütun Tanımları</span>
                <button
                  type="button"
                  onClick={() => setSchemaForm({ ...schemaForm, columns: [...schemaForm.columns, { key: '', label: '', type: 'text' }] })}
                  className="crm-btn !py-1 !px-2 text-xs"
                >
                  <Plus size={12} /> Sütun Ekle
                </button>
              </div>
              {schemaForm.columns.map((col, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_130px_1fr_32px] gap-2 items-center">
                  <input
                    className="crm-input !py-1.5 !text-xs"
                    placeholder="Sütun başlığı"
                    value={col.label}
                    onChange={(e) => {
                      const next = [...schemaForm.columns]
                      next[idx] = { ...col, label: e.target.value, key: col.key || slugKey(e.target.value) }
                      setSchemaForm({ ...schemaForm, columns: next })
                    }}
                  />
                  <select
                    className="crm-input !py-1.5 !text-xs"
                    value={col.type}
                    onChange={(e) => {
                      const next = [...schemaForm.columns]
                      next[idx] = { ...col, type: e.target.value as TableColumn['type'] }
                      setSchemaForm({ ...schemaForm, columns: next })
                    }}
                  >
                    <option value="text">Metin</option>
                    <option value="number">Sayı</option>
                    <option value="currency">Para</option>
                    <option value="date">Tarih</option>
                    <option value="datetime">Tarih & Saat</option>
                    <option value="select">Seçim Listesi</option>
                    <option value="checkbox">Onay Kutusu</option>
                    <option value="phone">Telefon</option>
                    <option value="email">E-Posta</option>
                  </select>
                  <input
                    className="crm-input !py-1.5 !text-xs"
                    placeholder={col.type === 'select' ? 'Seçenekler (virgülle)' : 'Sütun anahtarı'}
                    value={col.type === 'select' ? (col.options || []).join(', ') : col.key}
                    onChange={(e) => {
                      const next = [...schemaForm.columns]
                      if (col.type === 'select') {
                        next[idx] = { ...col, options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) }
                      } else {
                        next[idx] = { ...col, key: slugKey(e.target.value) }
                      }
                      setSchemaForm({ ...schemaForm, columns: next })
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setSchemaForm({ ...schemaForm, columns: schemaForm.columns.filter((_, i) => i !== idx) })}
                    className="crm-btn crm-btn-danger !p-1"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <PermissionPicker value={schemaForm.acl} onChange={(acl) => setSchemaForm({ ...schemaForm, acl })} />

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--line)]">
              <button type="button" onClick={() => setShowSchemaModal(false)} className="crm-btn">İptal</button>
              <button type="submit" className="crm-btn crm-btn-primary">Tabloyu Kaydet</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}