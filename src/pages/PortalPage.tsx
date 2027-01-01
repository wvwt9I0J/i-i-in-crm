import React, { useEffect, useState } from 'react'
import { Download, Eye, FileArchive, Trash2, Upload, X, Zap } from 'lucide-react'
import { apiFetch, formatBytes } from '../lib/api'
import { portalStreamUrl, uploadThroughPortal, type PortalUploadProgress } from '../lib/portal'
import { useAuth } from '../context/AuthContext'
import { PermissionPicker } from '../components/PermissionPicker'
import type { AccessRule, PortalFile } from '../types/crm'

const EMPTY_ACL: AccessRule = { scope: 'company', companyIds: [], roleAccess: {}, groupAccess: {}, userAccess: {} }

export function PortalPage() {
  const { user, companies, activeCompanyId } = useAuth()
  const [files, setFiles] = useState<PortalFile[]>([])
  const [loading, setLoading] = useState(true)
  const [folder, setFolder] = useState('Genel')
  const [companyId, setCompanyId] = useState('')
  const [acl, setAcl] = useState<AccessRule>(EMPTY_ACL)
  const [showAcl, setShowAcl] = useState(false)
  const [progress, setProgress] = useState<PortalUploadProgress | null>(null)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<PortalFile | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      setFiles(await apiFetch<PortalFile[]>('/api/portal/files'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setCompanyId(activeCompanyId || companies[0]?.id || '')
  }, [activeCompanyId, companies])

  useEffect(() => { load() }, [])

  const canUpload = user?.role === 'admin' || user?.permissions.canManageFiles
  const compMap = Object.fromEntries(companies.map((c) => [c.id, c.name]))
  const visible = activeCompanyId
    ? files.filter((f) => f.companyId === activeCompanyId || (f.acl?.companyIds || []).includes(activeCompanyId))
    : files

  const totalOrig = visible.reduce((s, f) => s + f.originalSize, 0)
  const totalComp = visible.reduce((s, f) => s + f.compressedSize, 0)
  const totalSavedPct = totalOrig > 0 ? Math.round((1 - totalComp / totalOrig) * 1000) / 10 : 0

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    setError('')
    for (const file of Array.from(fileList)) {
      try {
        await uploadThroughPortal(file, {
          companyId: companyId || companies[0]?.id || '',
          folder,
          acl,
          onProgress: setProgress,
        })
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Portal yükleme hatası')
      }
    }
    setTimeout(() => setProgress(null), 2000)
    await load()
  }

  const remove = async (id: string) => {
    if (!confirm('Bu dosya portaldan kalıcı olarak silinsin mi?')) return
    await apiFetch(`/api/portal/files/${id}`, { method: 'DELETE' })
    if (preview?.id === id) setPreview(null)
    await load()
  }

  return (
    <div className="space-y-6">
      {/* Portal Architecture Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--line)]">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Zap size={15} style={{ color: 'var(--accent)' }} />
            <span>Sıkıştırma & Akış Portalı (Go Streaming Inflate)</span>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Dosyalar tarayıcıdan çıkmadan ZIP ile sıkıştırılır, depoda minimum yer kaplar ve portaldan geçerken gerçek boyutunda anlık açılır.
          </p>
        </div>

        <div className="flex items-center gap-6 text-xs font-mono-num">
          <div>
            <span className="text-[var(--text-subtle)] block">Gerçek Boyut</span>
            <strong className="text-sm">{formatBytes(totalOrig)}</strong>
          </div>
          <div>
            <span className="text-[var(--text-subtle)] block">ZIP Depo</span>
            <strong className="text-sm">{formatBytes(totalComp)}</strong>
          </div>
          <div>
            <span className="text-[var(--text-subtle)] block">Tasarruf</span>
            <strong className="text-sm" style={{ color: 'var(--ok)' }}>%{totalSavedPct}</strong>
          </div>
        </div>
      </div>

      {/* Upload Dropzone */}
      {canUpload && (
        <div className="space-y-3 pb-5 border-b border-[var(--line)]">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Klasör</label>
              <input className="crm-input !py-1.5 !text-xs !w-44" value={folder} onChange={(e) => setFolder(e.target.value)} />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-subtle)] mb-1">Şirket (Zorunlu İzolasyon)</label>
              <select className="crm-input !py-1.5 !text-xs !w-48" value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                {user?.role === 'admin' && <option value="">Sadece Yönetici (Şirketsiz)</option>}
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <button type="button" onClick={() => setShowAcl(!showAcl)} className="crm-btn !py-1.5 text-xs">
              {showAcl ? 'Yetki Ayarını Gizle' : 'Erişim Yetkisi Ayarla'}
            </button>
            <label className="crm-btn crm-btn-primary !py-1.5 text-xs cursor-pointer">
              <Upload size={14} /> Dosya Seç & Portaldan Gönder
              <input type="file" multiple className="hidden" onChange={(e) => handleFiles(e.target.files)} />
            </label>
          </div>

          {showAcl && <PermissionPicker value={acl} onChange={setAcl} />}

          {progress && (
            <div className="flex items-center gap-3 text-xs py-2 px-3 rounded bg-[var(--surface-2)] font-mono-num">
              <FileArchive size={14} />
              {progress.phase === 'compressing' && <span>ZIP sıkıştırılıyor ({formatBytes(progress.originalBytes)})...</span>}
              {progress.phase === 'uploading' && (
                <span>
                  Portaldan gönderiliyor: {formatBytes(progress.originalBytes)} → {formatBytes(progress.compressedBytes)} ({progress.compressMs}ms)
                </span>
              )}
              {progress.phase === 'done' && (
                <span style={{ color: 'var(--ok)' }}>
                  Tamamlandı: {formatBytes(progress.originalBytes)} → {formatBytes(progress.compressedBytes)} ZIP ({progress.compressMs}ms)
                </span>
              )}
            </div>
          )}

          {error && (
            <div className="text-xs px-3 py-2 rounded" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
              {error}
            </div>
          )}
        </div>
      )}

      {/* File Table */}
      {loading ? (
        <div className="py-10 text-sm text-[var(--text-subtle)]">Yükleniyor...</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="crm-table">
            <thead>
              <tr>
                <th>Dosya</th>
                <th>Klasör / Şirket</th>
                <th className="text-right">Gerçek → ZIP</th>
                <th className="text-right">Tasarruf</th>
                <th>Depo</th>
                <th className="text-right">Portal Çıkışı</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((f) => (
                <tr key={f.id}>
                  <td>
                    <div className="font-medium text-sm">{f.originalName}</div>
                    <div className="text-[11px] font-mono-num text-[var(--text-subtle)]">{f.mimeType || 'binary'}</div>
                  </td>
                  <td className="text-xs text-[var(--text-muted)]">
                    {f.folder} · {compMap[f.companyId] || 'Genel'}
                  </td>
                  <td className="text-right font-mono-num text-xs">
                    {formatBytes(f.originalSize)} → <strong>{formatBytes(f.compressedSize)}</strong>
                  </td>
                  <td className="text-right font-mono-num text-xs" style={{ color: f.compressionRatio > 0 ? 'var(--ok)' : 'var(--text-subtle)' }}>
                    %{f.compressionRatio}
                  </td>
                  <td className="text-xs font-mono-num uppercase text-[var(--text-subtle)]">{f.storageBackend}</td>
                  <td className="text-right whitespace-nowrap">
                    <button onClick={() => setPreview(f)} className="crm-btn crm-btn-ghost !py-1 !px-2 text-xs">
                      <Eye size={13} /> Portal Önizle
                    </button>
                    <a href={portalStreamUrl(f.id, true)} className="crm-btn crm-btn-ghost !py-1 !px-2 text-xs">
                      <Download size={13} /> İndir
                    </a>
                    {f.accessLevel === 'manage' && (
                      <button onClick={() => remove(f.id)} className="crm-btn crm-btn-danger !p-1.5">
                        <Trash2 size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-10 text-sm text-[var(--text-subtle)]">
                    Henüz portal üzerinden yüklenmiş dosya yok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Live Streaming Portal Preview Modal */}
      {preview && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setPreview(null)}>
          <div className="w-full max-w-4xl max-h-[90vh] bg-[var(--surface)] border border-[var(--line)] rounded-lg overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3 border-b border-[var(--line)] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate">{preview.originalName}</div>
                <div className="text-xs font-mono-num text-[var(--text-subtle)]">
                  ZIP ({formatBytes(preview.compressedSize)}) → Portal anlık açılımı ({formatBytes(preview.originalSize)})
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a href={portalStreamUrl(preview.id, true)} className="crm-btn !py-1 text-xs">
                  <Download size={13} /> Orijinal Boyutta İndir
                </a>
                <button onClick={() => setPreview(null)} className="crm-btn crm-btn-ghost !p-1">
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-6 flex items-center justify-center bg-[var(--bg)] min-h-[360px]">
              {preview.mimeType.startsWith('image/') ? (
                <img
                  src={portalStreamUrl(preview.id)}
                  alt={preview.originalName}
                  className="max-w-full max-h-[70vh] object-contain"
                />
              ) : preview.mimeType.startsWith('video/') ? (
                <video src={portalStreamUrl(preview.id)} controls className="max-w-full max-h-[70vh]" />
              ) : preview.mimeType === 'application/pdf' ? (
                <iframe src={portalStreamUrl(preview.id)} title={preview.originalName} className="w-full h-[70vh] border-0" />
              ) : (
                <div className="text-center space-y-3">
                  <p className="text-sm text-[var(--text-muted)]">Bu dosya türü tarayıcıda doğrudan indirilebilir.</p>
                  <a href={portalStreamUrl(preview.id, true)} className="crm-btn crm-btn-primary text-xs">
                    <Download size={14} /> Portaldan Çıkart ve İndir
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}