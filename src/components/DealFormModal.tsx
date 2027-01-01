import React, { useState } from 'react'
import { ExternalLink, FileText, Upload, X } from 'lucide-react'
import { apiFetch } from '../lib/api'
import { portalStreamUrl, uploadThroughPortal, type PortalUploadProgress } from '../lib/portal'
import { useAuth } from '../context/AuthContext'
import { canManageCommissions } from '../lib/permissions'
import { PermissionPicker } from './PermissionPicker'
import type { AccessRule, Deal } from '../types/crm'

function toLocalInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const EMPTY_ACL: AccessRule = { scope: 'company', companyIds: [], roleAccess: {}, groupAccess: {}, userAccess: {} }

interface Props {
  editingDeal?: Deal | null
  defaultFolder?: string
  onClose: () => void
  onSaved: () => Promise<void> | void
}

export function DealFormModal({ editingDeal, defaultFolder, onClose, onSaved }: Props) {
  const { user, companies, partnerships, users, activeCompanyId } = useAuth()
  const isEmp = user?.role === 'employee'
  const canManage = user?.role === 'admin' || Boolean(user?.permissions.canManageDeals)
  const canEditComm = canManageCommissions(user)

  const now = new Date()
  const endDef = new Date(now.getTime() + 180 * 86400_000)

  const [form, setForm] = useState({
    folder: editingDeal?.folder || defaultFolder || (isEmp ? 'Satış Portföyü' : 'Genel'),
    companyId: editingDeal?.companyId || activeCompanyId || companies[0]?.id || '',
    partnershipId: editingDeal?.partnershipId || '',
    businessName: editingDeal?.businessName || '',
    website: editingDeal?.website || '',
    instagram: editingDeal?.instagram || '',
    contactName: editingDeal?.contactName || '',
    contactPhone: editingDeal?.contactPhone || '',
    contactEmail: editingDeal?.contactEmail || '',
    address: editingDeal?.address || '',
    durationMonths: editingDeal?.durationMonths || 6,
    durationDays: editingDeal?.durationDays || 180,
    startAt: toLocalInput(editingDeal?.startAt || now.toISOString()),
    endAt: toLocalInput(editingDeal?.endAt || endDef.toISOString()),
    contractValue: editingDeal?.contractValue || 0,
    estimatedCost: editingDeal?.estimatedCost || 0,
    currency: editingDeal?.currency || 'TRY',
    status: editingDeal?.status || 'active',
    assignedUserId: editingDeal?.assignedUserId || user?.id || '',
    salespersonId: editingDeal?.salespersonId || (isEmp ? user?.id || '' : ''),
    commissionRate: editingDeal?.commissionRate || 0,
    commissionMonths: editingDeal?.commissionMonths || editingDeal?.durationMonths || 6,
    paymentDay: editingDeal?.paymentDay || now.getDate(),
    commissionBase: (editingDeal?.commissionBase || 'revenue') as 'revenue' | 'profit',
    billingCycle: (editingDeal?.billingCycle || 'total') as 'total' | 'monthly',
    contractFileId: editingDeal?.contractFileId || '',
    contractFileName: editingDeal?.contractFileName || '',
    notes: editingDeal?.notes || '',
    acl: editingDeal?.acl || EMPTY_ACL,
  })
  const [uploadProg, setUploadProg] = useState<PortalUploadProgress | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const applyMonths = (months: number) => {
    const start = new Date(form.startAt)
    const end = new Date(start)
    end.setMonth(end.getMonth() + months)
    const days = Math.max(Math.ceil((end.getTime() - start.getTime()) / 86400_000), 1)
    setForm({ ...form, durationMonths: months, commissionMonths: months, durationDays: days, endAt: toLocalInput(end.toISOString()) })
  }

  const handleContractUpload = async (file: File | undefined) => {
    if (!file) return
    setError('')
    try {
      const targetComp = form.companyId || activeCompanyId || companies[0]?.id || ''
      const saved = await uploadThroughPortal(file, {
        companyId: targetComp,
        folder: 'Sözleşmeler',
        purpose: 'contract',
        salespersonId: isEmp ? user?.id || '' : form.salespersonId || user?.id || '',
        acl: { scope: 'restricted', companyIds: targetComp ? [targetComp] : [], roleAccess: {}, groupAccess: {}, userAccess: {} },
        onProgress: setUploadProg,
      })
      setForm((f) => ({ ...f, contractFileId: saved.id, contractFileName: saved.originalName }))
      setTimeout(() => setUploadProg(null), 1500)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sözleşme portal yüklemesi başarısız')
      setUploadProg(null)
    }
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const payload = {
        ...form,
        startAt: new Date(form.startAt).toISOString(),
        endAt: new Date(form.endAt).toISOString(),
        contractValue: Number(form.contractValue) || 0,
        estimatedCost: Number(form.estimatedCost) || 0,
        durationMonths: Number(form.durationMonths) || 1,
        durationDays: Number(form.durationDays) || 30,
        commissionRate: canEditComm ? Number(form.commissionRate) || 0 : 0,
        commissionMonths: Number(form.commissionMonths) || Number(form.durationMonths) || 1,
        paymentDay: Math.min(Math.max(Number(form.paymentDay) || 1, 1), 31),
      }
      if (editingDeal) {
        await apiFetch(`/api/deals/${editingDeal.id}`, { method: 'PUT', body: JSON.stringify(payload) })
      } else {
        await apiFetch('/api/deals', { method: 'POST', body: JSON.stringify(payload) })
      }
      await onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kaydedilemedi')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={onClose}>
      <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-[var(--surface)] border border-[var(--line)] rounded-lg p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
          <div>
            <h3 className="font-semibold text-sm">
              {editingDeal ? 'Anlaşmayı Düzenle' : isEmp ? 'Müşteri Portföyü & Sözleşme Gönder (Müdür Onayına)' : 'Yeni İş Bağla / Anlaşma'}
            </h3>
            {isEmp && (
              <p className="text-[11px] text-[var(--text-subtle)] mt-0.5">
                Bu kayıt yalnızca size, müdürlere, müdür yardımcısına ve muhasebeye görünür. Diğer çalışanlar göremez.
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} className="crm-btn crm-btn-ghost !p-1"><X size={16} /></button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Bağlanan Firma / İş Yeri Adı *</label>
            <input required className="crm-input" placeholder="Örn: Güneş Estetik Merkezi" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Web Sitesi</label>
            <input className="crm-input" placeholder="https://firma.com" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Instagram</label>
            <input className="crm-input" placeholder="@firma_hesabi" value={form.instagram} onChange={(e) => setForm({ ...form, instagram: e.target.value })} />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Şirket *</label>
            <select required className="crm-input" value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })}>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Klasör</label>
            <input className="crm-input" value={form.folder} onChange={(e) => setForm({ ...form, folder: e.target.value })} />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Yetkili Kişi</label>
            <input className="crm-input" value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Telefon</label>
            <input className="crm-input" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Anlaşma Fiyatı (₺) *</label>
            <input type="number" step="0.01" min={0} className="crm-input font-mono-num" value={form.contractValue} onChange={(e) => setForm({ ...form, contractValue: Number(e.target.value) })} />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Sözleşme Süresi (Kaç Ay?)</label>
            <div className="flex items-center gap-1.5">
              <input type="number" min={1} max={120} className="crm-input font-mono-num" value={form.durationMonths} onChange={(e) => applyMonths(Number(e.target.value) || 1)} />
              {[3, 6, 12].map((m) => (
                <button key={m} type="button" onClick={() => applyMonths(m)} className="crm-btn !py-1 !px-2 text-[11px] font-mono-num">{m}a</button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Başlangıç Tarihi</label>
            <input type="datetime-local" className="crm-input font-mono-num text-xs" value={form.startAt} onChange={(e) => setForm({ ...form, startAt: e.target.value })} />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Bitiş Tarihi</label>
            <input type="datetime-local" className="crm-input font-mono-num text-xs" value={form.endAt} onChange={(e) => setForm({ ...form, endAt: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Aylık Ödeme / Komisyon Günü (Her Ayın Kaçı? · Muhasebe Bildirimi)</label>
            <select className="crm-input font-mono-num" value={form.paymentDay} onChange={(e) => setForm({ ...form, paymentDay: Number(e.target.value) })}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                <option key={day} value={day}>Her ayın {day}. günü</option>
              ))}
            </select>
          </div>
        </div>

        {/* Ultra-Fast Go ZIP Portal Contract Upload */}
        <div className="p-3 rounded-md bg-[var(--surface-2)] border border-[var(--line)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium">Sözleşme Dosyası (PDF veya Fotoğraf — Go Hızlı ZIP Portalı)</div>
            <label className="crm-btn !py-1 text-xs cursor-pointer">
              <Upload size={13} /> Dosya Seç & Portaldan Gönder
              <input type="file" accept=".pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handleContractUpload(e.target.files?.[0])} />
            </label>
          </div>
          {uploadProg && (
            <div className="text-[11px] font-mono-num text-[var(--text-muted)]">
              Portal: {uploadProg.phase === 'compressing' ? 'ZIP paketleniyor...' : `${uploadProg.compressMs}ms ZIP tamamlandı, aktarılıyor...`}
            </div>
          )}
          {form.contractFileId && (
            <div className="flex items-center justify-between text-xs">
              <a href={portalStreamUrl(form.contractFileId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline" style={{ color: 'var(--ok)' }}>
                <FileText size={13} /> ✓ {form.contractFileName || 'Sözleşme Yüklendi'} <ExternalLink size={11} />
              </a>
              <button type="button" onClick={() => setForm({ ...form, contractFileId: '', contractFileName: '' })} className="text-[11px] text-[var(--text-subtle)] underline cursor-pointer">Kaldır</button>
            </div>
          )}
        </div>

        {canManage && !isEmp && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--line)]">
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Bağlayan Personel (Komisyon)</label>
              <select className="crm-input" value={form.salespersonId} onChange={(e) => setForm({ ...form, salespersonId: e.target.value })}>
                <option value="">Yok (Tamamı Müdür Havuzu)</option>
                {users.filter((u) => u.role !== 'admin').map((u) => (
                  <option key={u.id} value={u.id}>{u.displayName} ({u.username})</option>
                ))}
              </select>
            </div>
            {canEditComm && (
              <>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Komisyon Oranı (%)</label>
                  <input type="number" step="0.1" min={0} max={100} className="crm-input font-mono-num" value={form.commissionRate} onChange={(e) => setForm({ ...form, commissionRate: Number(e.target.value) })} />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Tahmini Maliyet (₺)</label>
                  <input type="number" step="0.01" min={0} className="crm-input font-mono-num" value={form.estimatedCost} onChange={(e) => setForm({ ...form, estimatedCost: Number(e.target.value) })} />
                </div>
              </>
            )}
          </div>
        )}

        {partnerships.length > 0 && canManage && (
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Ortaklık (Opsiyonel)</label>
            <select className="crm-input" value={form.partnershipId} onChange={(e) => setForm({ ...form, partnershipId: e.target.value })}>
              <option value="">Tek Şirket</option>
              {partnerships.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        )}

        <div>
          <label className="block text-[11px] text-[var(--text-muted)] mb-1">Notlar / Portföy Detayı</label>
          <textarea rows={2} className="crm-input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>

        {canManage && !isEmp && <PermissionPicker value={form.acl} onChange={(acl) => setForm({ ...form, acl })} />}

        {error && <div className="text-xs px-3 py-2 rounded" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>{error}</div>}

        <div className="flex justify-end gap-2 pt-3 border-t border-[var(--line)]">
          <button type="button" onClick={onClose} className="crm-btn text-xs">İptal</button>
          <button type="submit" disabled={saving} className="crm-btn crm-btn-primary text-xs">
            {saving ? 'Kaydediliyor...' : editingDeal ? 'Değişiklikleri Kaydet' : isEmp ? 'Müdüre Gönder (Onay Bekler)' : 'Anlaşmayı Kaydet'}
          </button>
        </div>
      </form>
    </div>
  )
}