import React, { Suspense, useEffect, useState } from 'react'
import { FileSpreadsheet, FileText, Plus, Presentation, Save, Shield, Trash2, X } from 'lucide-react'
import { apiFetch } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { PermissionPicker } from '../components/PermissionPicker'
import { defaultExcelContent, defaultWordContent, defaultSlidesContent } from './office/defaults'
import type { AccessRule, OfficeDoc } from '../types/crm'

const ExcelEditor = React.lazy(() => import('./office/ExcelEditor'))
const WordEditor = React.lazy(() => import('./office/WordEditor'))
const SlidesEditor = React.lazy(() => import('./office/SlidesEditor'))

const EMPTY_ACL: AccessRule = { scope: 'company', companyIds: [], roleAccess: {}, groupAccess: {}, userAccess: {} }

export function OfficePage() {
  const { user, companies, activeCompanyId } = useAuth()
  const [kind, setKind] = useState<'excel' | 'word' | 'slides'>('excel')
  const [docs, setDocs] = useState<OfficeDoc[]>([])
  const [activeDoc, setActiveDoc] = useState<OfficeDoc | null>(null)
  const [createCompanyId, setCreateCompanyId] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showAclModal, setShowAclModal] = useState(false)

  useEffect(() => {
    setCreateCompanyId(activeCompanyId || companies[0]?.id || '')
  }, [activeCompanyId, companies])

  const load = async (k: 'excel' | 'word' | 'slides', pickId?: string) => {
    const list = await apiFetch<OfficeDoc[]>(`/api/docs?kind=${k}`).catch(() => [])
    setDocs(list)
    const target = pickId ? list.find((d) => d.id === pickId) : list[0]
    setActiveDoc(target || null)
    setDirty(false)
  }

  useEffect(() => { load(kind) }, [kind])

  const createDoc = async () => {
    const defaultContent =
      kind === 'excel' ? defaultExcelContent() :
      kind === 'word' ? defaultWordContent() :
      defaultSlidesContent()
    const defaultTitle =
      kind === 'excel' ? 'Yeni Hesap Tablosu' :
      kind === 'word' ? 'Yeni Belge' :
      'Yeni Sunum'

    const created = await apiFetch<OfficeDoc>('/api/docs', {
      method: 'POST',
      body: JSON.stringify({
        kind,
        title: defaultTitle,
        folder: 'Genel',
        companyId: createCompanyId || activeCompanyId || companies[0]?.id || '',
        content: defaultContent,
        acl: EMPTY_ACL,
      }),
    })
    await load(kind, created.id)
  }

  const saveDoc = async (docToSave = activeDoc) => {
    if (!docToSave) return
    setSaving(true)
    try {
      const updated = await apiFetch<OfficeDoc>(`/api/docs/${docToSave.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: docToSave.title,
          folder: docToSave.folder,
          companyId: docToSave.companyId,
          content: docToSave.content,
          acl: docToSave.acl,
        }),
      })
      setActiveDoc(updated)
      setDocs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
      setDirty(false)
    } finally {
      setSaving(false)
    }
  }

  const deleteDoc = async () => {
    if (!activeDoc || !confirm(`"${activeDoc.title}" silinsin mi?`)) return
    await apiFetch(`/api/docs/${activeDoc.id}`, { method: 'DELETE' })
    await load(kind)
  }

  const compMap = Object.fromEntries(companies.map((c) => [c.id, c.name]))
  const visibleDocs = activeCompanyId
    ? docs.filter((d) => d.companyId === activeCompanyId || (d.acl?.companyIds || []).includes(activeCompanyId))
    : docs
  const canCreateDocs = user?.role === 'admin' || Boolean(user?.permissions.canCreateDocs)
  const readOnly = activeDoc?.accessLevel === 'view'

  return (
    <div className="space-y-5">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'excel', label: 'Hesap Tablosu (Excel)', icon: <FileSpreadsheet size={15} /> },
              { id: 'word', label: 'Belge (Word)', icon: <FileText size={15} /> },
              { id: 'slides', label: 'Sunum (PowerPoint)', icon: <Presentation size={15} /> },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setKind(t.id)}
              className="px-3.5 py-1.5 rounded-md text-sm font-medium flex items-center gap-1.5 cursor-pointer"
              style={{
                background: kind === t.id ? 'var(--accent-soft)' : 'transparent',
                color: kind === t.id ? 'var(--accent)' : 'var(--text-muted)',
              }}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {canCreateDocs && (
          <div className="flex items-center gap-2">
            {companies.length > 0 && (
              <select
                className="crm-input !w-auto !py-1.5 !text-xs"
                value={createCompanyId}
                onChange={(e) => setCreateCompanyId(e.target.value)}
                title="Yeni belgenin ait olacağı şirket"
              >
                {user?.role === 'admin' && <option value="">Sadece Yönetici</option>}
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
            <button onClick={createDoc} className="crm-btn crm-btn-primary text-xs">
              <Plus size={14} /> Yeni {kind === 'excel' ? 'Tablo' : kind === 'word' ? 'Belge' : 'Sunum'}
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-6">
        {/* Document List */}
        <aside className="no-print space-y-1 lg:border-r lg:border-[var(--line)] lg:pr-4">
          {visibleDocs.map((d) => {
            const active = activeDoc?.id === d.id
            return (
              <button
                key={d.id}
                onClick={() => { setActiveDoc(d); setDirty(false) }}
                className="w-full text-left px-2.5 py-2 rounded-md cursor-pointer transition-colors"
                style={{
                  background: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text)',
                }}
              >
                <div className="text-sm font-medium truncate">{d.title}</div>
                <div className="text-[11px] text-[var(--text-subtle)] truncate">
                  {compMap[d.companyId] || 'Yönetici'} · {d.folder} · {new Date(d.updatedAt).toLocaleDateString('tr-TR')}
                </div>
              </button>
            )
          })}
          {visibleDocs.length === 0 && (
            <div className="text-xs text-[var(--text-subtle)] py-6">
              Henüz kayıtlı dosya yok.{canCreateDocs ? ' Sağ üstten yeni oluşturabilirsiniz.' : ''}
            </div>
          )}
        </aside>

        {/* Active Editor */}
        <section className="min-w-0 space-y-4">
          {!activeDoc ? (
            <div className="py-16 text-center space-y-3">
              <p className="text-sm text-[var(--text-muted)]">Bir belge seçin{canCreateDocs ? ' veya yeni oluşturun' : ''}.</p>
              {canCreateDocs && (
                <button onClick={createDoc} className="crm-btn crm-btn-primary text-xs">
                  <Plus size={14} /> Yeni Oluştur
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="no-print flex flex-wrap items-center justify-between gap-3">
                <input
                  disabled={readOnly}
                  className="text-lg font-semibold bg-transparent border-b border-transparent hover:border-[var(--line)] focus:border-[var(--accent)] outline-none py-0.5 min-w-[220px] flex-1"
                  value={activeDoc.title}
                  onChange={(e) => { setActiveDoc({ ...activeDoc, title: e.target.value }); setDirty(true) }}
                />
                <div className="flex items-center gap-1.5">
                  {activeDoc.accessLevel === 'manage' && (
                    <button onClick={() => setShowAclModal(true)} className="crm-btn !py-1.5 text-xs">
                      <Shield size={13} /> Yetkiler
                    </button>
                  )}
                  {!readOnly && (
                    <button onClick={() => saveDoc()} disabled={saving} className="crm-btn crm-btn-primary !py-1.5 text-xs">
                      <Save size={13} /> {saving ? 'Kaydediliyor...' : dirty ? 'Kaydet *' : 'Kaydedildi'}
                    </button>
                  )}
                  {activeDoc.accessLevel === 'manage' && (
                    <button onClick={deleteDoc} className="crm-btn crm-btn-danger !p-1.5">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              <Suspense fallback={<div className="py-10 text-xs text-[var(--text-subtle)]">Editör yükleniyor...</div>}>
                {activeDoc.kind === 'excel' && (
                  <ExcelEditor
                    title={activeDoc.title}
                    value={activeDoc.content as { sheets?: never[] }}
                    readOnly={Boolean(readOnly)}
                    onChange={(content) => { setActiveDoc({ ...activeDoc, content }); setDirty(true) }}
                  />
                )}
                {activeDoc.kind === 'word' && (
                  <WordEditor
                    title={activeDoc.title}
                    value={activeDoc.content as { html?: string }}
                    readOnly={Boolean(readOnly)}
                    onChange={(content) => { setActiveDoc({ ...activeDoc, content }); setDirty(true) }}
                  />
                )}
                {activeDoc.kind === 'slides' && (
                  <SlidesEditor
                    title={activeDoc.title}
                    value={activeDoc.content as { slides?: never[] }}
                    readOnly={Boolean(readOnly)}
                    onChange={(content) => { setActiveDoc({ ...activeDoc, content }); setDirty(true) }}
                  />
                )}
              </Suspense>
            </>
          )}
        </section>
      </div>

      {/* Document ACL Modal */}
      {showAclModal && activeDoc && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={() => setShowAclModal(false)}>
          <div className="w-full max-w-xl bg-[var(--surface)] border border-[var(--line)] rounded-lg p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
              <h3 className="font-semibold text-sm">Belge Erişim Yetkileri: {activeDoc.title}</h3>
              <button onClick={() => setShowAclModal(false)} className="crm-btn crm-btn-ghost !p-1"><X size={16} /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Klasör</label>
                <input className="crm-input" value={activeDoc.folder} onChange={(e) => setActiveDoc({ ...activeDoc, folder: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Şirket *</label>
                <select className="crm-input" value={activeDoc.companyId} onChange={(e) => setActiveDoc({ ...activeDoc, companyId: e.target.value })}>
                  {user?.role === 'admin' && <option value="">Sadece Yönetici (Şirketsiz)</option>}
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <PermissionPicker value={activeDoc.acl} onChange={(acl) => setActiveDoc({ ...activeDoc, acl })} />
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--line)]">
              <button onClick={() => setShowAclModal(false)} className="crm-btn text-xs">İptal</button>
              <button
                onClick={async () => { await saveDoc(activeDoc); setShowAclModal(false) }}
                className="crm-btn crm-btn-primary text-xs"
              >
                Yetkileri Kaydet
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}