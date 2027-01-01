import React, { useMemo, useState } from 'react'
import { Check, ExternalLink, FileText, Percent, Upload, X } from 'lucide-react'
import { apiFetch, formatCurrency } from '../lib/api'
import { portalStreamUrl, uploadThroughPortal, type PortalUploadProgress } from '../lib/portal'
import { useAuth } from '../context/AuthContext'
import type { Deal, ManagerSplit, User } from '../types/crm'

interface Props {
  deal?: Deal | null
  preselectedUser?: User | null
  onClose: () => void
  onSaved: () => Promise<void> | void
}

function round2(v: number) {
  return Math.round(v * 100) / 100
}

export function CommissionModal({ deal, preselectedUser, onClose, onSaved }: Props) {
  const { user, companies, users, activeCompanyId } = useAuth()
  const isNewForUser = !deal && Boolean(preselectedUser)

  const initialCompanyId =
    deal?.companyId ||
    preselectedUser?.companyIds?.[0] ||
    activeCompanyId ||
    companies[0]?.id ||
    ''

  const [companyId, setCompanyId] = useState(initialCompanyId)
  const [businessName, setBusinessName] = useState(deal?.businessName || '')
  const [website, setWebsite] = useState(deal?.website || '')
  const [instagram, setInstagram] = useState(deal?.instagram || '')
  const [folder, setFolder] = useState(deal?.folder || 'Satışlar')
  const [approvalStatus, setApprovalStatus] = useState<'approved' | 'pending' | 'rejected'>(
    deal?.approvalStatus === 'pending' ? 'approved' : deal?.approvalStatus || 'approved'
  )
  const [salespersonId, setSalespersonId] = useState(deal?.salespersonId || preselectedUser?.id || '')
  const [contractValue, setContractValue] = useState(deal?.contractValue || 0)
  const [estimatedCost, setEstimatedCost] = useState(deal?.estimatedCost || 0)
  const [commissionBase, setCommissionBase] = useState<'revenue' | 'profit'>(deal?.commissionBase || 'revenue')
  const [billingCycle, setBillingCycle] = useState<'total' | 'monthly'>(deal?.billingCycle || 'total')
  const [commissionRate, setCommissionRate] = useState(deal?.commissionRate ?? 7)
  const [commissionMonths, setCommissionMonths] = useState(deal?.commissionMonths || deal?.durationMonths || 6)
  const [paymentDay, setPaymentDay] = useState(deal?.paymentDay || new Date().getDate())
  const [notes, setNotes] = useState(deal?.notes || '')
  const [contractFileId, setContractFileId] = useState(deal?.contractFileId || '')
  const [contractFileName, setContractFileName] = useState(deal?.contractFileName || '')
  const [uploadProg, setUploadProg] = useState<PortalUploadProgress | null>(null)

  const companyManagers = useMemo(() => {
    return users.filter(
      (u) =>
        u.isActive &&
        u.role === 'manager' &&
        (!companyId || (u.companyIds || []).includes(companyId) || u.employmentType === 'shared')
    )
  }, [users, companyId])

  const eligibleSales = useMemo(() => {
    return users.filter(
      (u) =>
        u.isActive &&
        u.role !== 'admin' &&
        (!companyId || (u.companyIds || []).includes(companyId) || u.employmentType === 'shared')
    )
  }, [users, companyId])

  const [autoEqualSplit, setAutoEqualSplit] = useState<boolean>(
    !deal?.managerSplits || deal.managerSplits.length === 0
  )
  const [customSplits, setCustomSplits] = useState<Record<string, number>>(() => {
    const m: Record<string, number> = {}
    if (deal?.managerSplits && deal.managerSplits.length > 0) {
      for (const s of deal.managerSplits) m[s.userId] = s.sharePercent
    } else if (companyManagers.length > 0) {
      const base = Math.floor(10000 / companyManagers.length) / 100
      let used = 0
      companyManagers.forEach((mgr, i) => {
        const pct = i === companyManagers.length - 1 ? round2(100 - used) : base
        used = round2(used + pct)
        m[mgr.id] = pct
      })
    }
    return m
  })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  // Live transparent commission & manager-split math preview
  const calc = useMemo(() => {
    const months = Math.max(Number(commissionMonths) || 1, 1)
    const val = Math.max(Number(contractValue) || 0, 0)
    const cost = Math.max(Number(estimatedCost) || 0, 0)
    const rate = Math.min(Math.max(Number(commissionRate) || 0, 0), 100)

    const totalRev = billingCycle === 'monthly' ? round2(val * months) : val
    const totalCost = billingCycle === 'monthly' ? round2(cost * months) : cost
    const base = commissionBase === 'profit' ? Math.max(totalRev - totalCost, 0) : totalRev

    const empTotal = salespersonId && rate > 0 ? round2((base * rate) / 100) : 0
    const empMonthly = round2(empTotal / months)
    const mgrPoolTotal = round2(Math.max(totalRev - totalCost - empTotal, 0))
    const mgrPoolMonthly = round2(mgrPoolTotal / months)

    const splits: ManagerSplit[] = []
    if (autoEqualSplit) {
      const n = companyManagers.length
      if (n > 0) {
        const basePct = Math.floor(10000 / n) / 100
        let used = 0
        companyManagers.forEach((m, i) => {
          const pct = i === n - 1 ? round2(100 - used) : basePct
          used = round2(used + pct)
          splits.push({
            userId: m.id,
            displayName: m.displayName,
            sharePercent: pct,
            totalAmount: round2((mgrPoolTotal * pct) / 100),
            monthlyAmount: round2((mgrPoolMonthly * pct) / 100),
          })
        })
      }
    } else {
      companyManagers.forEach((m) => {
        const pct = Math.min(Math.max(Number(customSplits[m.id]) || 0, 0), 100)
        splits.push({
          userId: m.id,
          displayName: m.displayName,
          sharePercent: pct,
          totalAmount: round2((mgrPoolTotal * pct) / 100),
          monthlyAmount: round2((mgrPoolMonthly * pct) / 100),
        })
      })
    }
    const splitSum = round2(splits.reduce((s, x) => s + x.sharePercent, 0))
    return { months, totalRev, totalCost, base, empTotal, empMonthly, mgrPoolTotal, mgrPoolMonthly, splits, splitSum }
  }, [contractValue, estimatedCost, commissionRate, commissionMonths, commissionBase, billingCycle, salespersonId, autoEqualSplit, companyManagers, customSplits])

  const handleContractUpload = async (file: File | undefined) => {
    if (!file) return
    setErr('')
    try {
      const saved = await uploadThroughPortal(file, {
        companyId,
        folder: 'Sözleşmeler',
        purpose: 'contract',
        salespersonId: salespersonId || user?.id || '',
        acl: { scope: 'restricted', companyIds: companyId ? [companyId] : [], roleAccess: {}, groupAccess: {}, userAccess: {} },
        onProgress: setUploadProg,
      })
      setContractFileId(saved.id)
      setContractFileName(saved.originalName)
      setTimeout(() => setUploadProg(null), 1500)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Sözleşme yüklenemedi')
      setUploadProg(null)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    if (!autoEqualSplit && calc.splitSum > 100.01) {
      setErr('Müdür pay yüzdeleri toplamı %100 değerini aşamaz.')
      return
    }
    setSaving(true)
    try {
      const managerSplitsPayload = autoEqualSplit
        ? []
        : calc.splits.filter((s) => s.sharePercent > 0).map((s) => ({ userId: s.userId, sharePercent: s.sharePercent }))

      if (deal) {
        await apiFetch(`/api/deals/${deal.id}/commission`, {
          method: 'PUT',
          body: JSON.stringify({
            approvalStatus,
            salespersonId,
            contractValue: Number(contractValue) || 0,
            estimatedCost: Number(estimatedCost) || 0,
            commissionBase,
            billingCycle,
            commissionRate: Number(commissionRate) || 0,
            commissionMonths: Math.max(Number(commissionMonths) || 1, 1),
            paymentDay: Math.min(Math.max(Number(paymentDay) || 1, 1), 31),
            autoEqualSplit,
            managerSplits: managerSplitsPayload,
            notes,
          }),
        })
      } else {
        if (!businessName.trim()) {
          setErr('İş yeri / müşteri adı zorunludur.')
          setSaving(false)
          return
        }
        const now = new Date()
        const end = new Date(now)
        end.setMonth(end.getMonth() + Math.max(Number(commissionMonths) || 1, 1))
        await apiFetch('/api/deals', {
          method: 'POST',
          body: JSON.stringify({
            companyId,
            folder,
            businessName: businessName.trim(),
            website: website.trim(),
            instagram: instagram.trim(),
            durationMonths: Math.max(Number(commissionMonths) || 1, 1),
            startAt: now.toISOString(),
            endAt: end.toISOString(),
            contractValue: Number(contractValue) || 0,
            estimatedCost: Number(estimatedCost) || 0,
            currency: 'TRY',
            status: 'active',
            salespersonId,
            commissionBase,
            billingCycle,
            commissionRate: Number(commissionRate) || 0,
            commissionMonths: Math.max(Number(commissionMonths) || 1, 1),
            paymentDay: Math.min(Math.max(Number(paymentDay) || 1, 1), 31),
            managerSplits: managerSplitsPayload,
            contractFileId,
            contractFileName,
            notes,
            acl: {
              scope: 'restricted',
              companyIds: companyId ? [companyId] : [],
              userAccess: salespersonId ? { [salespersonId]: 'view' } : {},
              roleAccess: { manager: 'manage', assistant_manager: 'view', accountant: 'view' },
            },
          }),
        })
      }
      await onSaved()
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Kaydedilemedi')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-[var(--surface)] border border-[var(--line)] rounded-lg p-6 space-y-4"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
          <div>
            <h3 className="font-semibold text-sm flex items-center gap-1.5">
              <Percent size={15} style={{ color: 'var(--accent)' }} />
              {deal
                ? `Komisyon & Onay Ayarla: ${deal.businessName}`
                : `Personele Anlaşma & Komisyon Ata: ${preselectedUser?.displayName}`}
            </h3>
            {deal && (
              <div className="text-[11px] text-[var(--text-subtle)] mt-0.5 flex flex-wrap items-center gap-2">
                {deal.website && <span>Web: {deal.website}</span>}
                {deal.instagram && <span>IG: {deal.instagram}</span>}
                {deal.contractFileId && (
                  <a
                    href={portalStreamUrl(deal.contractFileId)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    <FileText size={11} /> {deal.contractFileName || 'Sözleşmeyi Aç'} <ExternalLink size={10} />
                  </a>
                )}
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} className="crm-btn crm-btn-ghost !p-1"><X size={16} /></button>
        </div>

        {isNewForUser && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-[var(--line)]">
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Bağlanan Müşteri / İş Yeri Adı *</label>
              <input required className="crm-input" placeholder="Örn: Moda Diş Kliniği" value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Şirket</label>
              <select className="crm-input" value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Klasör</label>
              <input className="crm-input" value={folder} onChange={(e) => setFolder(e.target.value)} />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Web Sitesi</label>
              <input className="crm-input" placeholder="https://..." value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Instagram</label>
              <input className="crm-input" placeholder="@firma" value={instagram} onChange={(e) => setInstagram(e.target.value)} />
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
              <label className="crm-btn !py-1.5 text-xs cursor-pointer">
                <Upload size={13} /> Sözleşme Yükle (PDF / Fotoğraf — Hızlı Portal)
                <input type="file" accept=".pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handleContractUpload(e.target.files?.[0])} />
              </label>
              {contractFileName && <span className="text-xs font-mono-num" style={{ color: 'var(--ok)' }}>✓ {contractFileName}</span>}
              {uploadProg && <span className="text-[11px] text-[var(--text-subtle)] font-mono-num">ZIP ({uploadProg.compressMs}ms)...</span>}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {deal && (
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Onay Durumu</label>
              <select className="crm-input" value={approvalStatus} onChange={(e) => setApprovalStatus(e.target.value as 'approved' | 'pending' | 'rejected')}>
                <option value="approved">Onaylandı (Aktif)</option>
                <option value="pending">Onay Bekliyor</option>
                <option value="rejected">Reddedildi</option>
              </select>
            </div>
          )}
          <div className={deal ? 'sm:col-span-2' : 'sm:col-span-3'}>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Komisyon Alacak Personel (Yalnız Kendisi + Müdürler + Muhasebe Görür)</label>
            <select className="crm-input" value={salespersonId} onChange={(e) => setSalespersonId(e.target.value)}>
              <option value="">Personel Yok (Tamamı Müdür Havuzuna)</option>
              {eligibleSales.map((u) => (
                <option key={u.id} value={u.id}>{u.displayName} ({u.username}{u.title ? ` · ${u.title}` : ''})</option>
              ))}
            </select>
          </div>
        </div>

        {/* Commission Mathematics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[var(--line)]">
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Anlaşma Fiyatı (₺) *</label>
            <input type="number" step="0.01" min={0} className="crm-input font-mono-num" value={contractValue} onChange={(e) => setContractValue(Number(e.target.value))} />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Maliyet (₺)</label>
            <input type="number" step="0.01" min={0} className="crm-input font-mono-num" value={estimatedCost} onChange={(e) => setEstimatedCost(Number(e.target.value))} />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Eleman Komisyon (%)</label>
            <input type="number" step="0.1" min={0} max={100} className="crm-input font-mono-num" value={commissionRate} onChange={(e) => setCommissionRate(Number(e.target.value))} />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Süre (Kaç Ay?)</label>
            <input type="number" min={1} max={120} className="crm-input font-mono-num" value={commissionMonths} onChange={(e) => setCommissionMonths(Number(e.target.value))} />
          </div>
          <div className="col-span-2">
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Komisyon Hesap Tabanı</label>
            <select className="crm-input" value={commissionBase} onChange={(e) => setCommissionBase(e.target.value as 'revenue' | 'profit')}>
              <option value="revenue">Anlaşma Tutarı Üzerinden (Brüt: Örn. 75.000 ₺ × %7)</option>
              <option value="profit">Net Kâr Üzerinden (Anlaşma − Maliyet)</option>
            </select>
          </div>
          <div className="col-span-2">
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Fiyatlandırma Tipi</label>
            <select className="crm-input" value={billingCycle} onChange={(e) => setBillingCycle(e.target.value as 'total' | 'monthly')}>
              <option value="total">Toplam Sözleşme Tutarı (Ay sayısına bölünür)</option>
              <option value="monthly">Aylık Tutar (Her ay × süre kadar çarpılır)</option>
            </select>
          </div>
          <div className="col-span-2 sm:col-span-4">
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Aylık Ödeme / Komisyon Günü (Her ayın bu gününde muhasebeye & ilgili elemana bildirim gider)</label>
            <select className="crm-input font-mono-num" value={paymentDay} onChange={(e) => setPaymentDay(Number(e.target.value))}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                <option key={day} value={day}>Her ayın {day}. günü</option>
              ))}
            </select>
          </div>
        </div>

        {/* Live Math Result Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-xs font-mono-num">
          <div>
            <div className="text-[11px] text-[var(--text-subtle)]">Eleman Komisyonu (%{commissionRate} · {calc.months} ay)</div>
            <div className="text-base font-semibold mt-0.5" style={{ color: 'var(--ok)' }}>{formatCurrency(calc.empTotal)}</div>
            <div className="text-[11px] text-[var(--text-muted)]">Aylık: {formatCurrency(calc.empMonthly)} / ay</div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--text-subtle)]">Müdürlere Kalan Net Havuz</div>
            <div className="text-base font-semibold mt-0.5" style={{ color: 'var(--accent)' }}>{formatCurrency(calc.mgrPoolTotal)}</div>
            <div className="text-[11px] text-[var(--text-muted)]">Aylık Havuz: {formatCurrency(calc.mgrPoolMonthly)} / ay</div>
          </div>
        </div>

        {/* Manager Split Section */}
        <div className="space-y-2.5 pt-2 border-t border-[var(--line)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold">Müdürler Arası Pay Dağıtımı ({companyManagers.length} aktif müdür)</span>
            <label className="flex items-center gap-1.5 text-xs cursor-pointer">
              <input type="checkbox" checked={autoEqualSplit} onChange={(e) => setAutoEqualSplit(e.target.checked)} />
              <span>Otomatik Eşit Böl ({companyManagers.length > 0 ? `%${round2(100 / companyManagers.length)}` : '%100'})</span>
            </label>
          </div>

          {companyManagers.length === 0 ? (
            <div className="text-xs text-[var(--text-subtle)]">Bu şirkette tanımlı aktif müdür bulunamadı.</div>
          ) : (
            <div className="divide-y divide-[var(--line)] border border-[var(--line)] rounded-md">
              {calc.splits.map((s) => (
                <div key={s.userId} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium">{s.displayName}</span>
                  <div className="flex items-center gap-3 font-mono-num">
                    {autoEqualSplit ? (
                      <span className="px-2 py-0.5 rounded bg-[var(--surface-2)]">%{s.sharePercent}</span>
                    ) : (
                      <div className="flex items-center gap-1">
                        <span>%</span>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          max={100}
                          className="crm-input !w-20 !py-1 !text-xs font-mono-num"
                          value={customSplits[s.userId] ?? 0}
                          onChange={(e) => setCustomSplits({ ...customSplits, [s.userId]: Number(e.target.value) })}
                        />
                      </div>
                    )}
                    <span className="font-semibold">{formatCurrency(s.totalAmount || 0)}</span>
                    <span className="text-[var(--text-subtle)]">({formatCurrency(s.monthlyAmount || 0)}/ay)</span>
                  </div>
                </div>
              ))}
            </div>
          )}
          {!autoEqualSplit && (
            <div className="text-[11px] font-mono-num" style={{ color: calc.splitSum > 100.01 ? 'var(--danger)' : 'var(--text-subtle)' }}>
              Toplam Müdür Payı: %{calc.splitSum} / %100
            </div>
          )}
        </div>

        <div>
          <label className="block text-[11px] text-[var(--text-muted)] mb-1">Not</label>
          <input className="crm-input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        {err && <div className="text-xs px-3 py-2 rounded" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>{err}</div>}

        <div className="flex justify-end gap-2 pt-3 border-t border-[var(--line)]">
          <button type="button" onClick={onClose} className="crm-btn text-xs">İptal</button>
          <button type="submit" disabled={saving} className="crm-btn crm-btn-primary text-xs">
            <Check size={14} /> {saving ? 'Kaydediliyor...' : deal ? 'Onayla & Komisyonu Kaydet' : 'Anlaşmayı & Komisyonu Ata'}
          </button>
        </div>
      </form>
    </div>
  )
}