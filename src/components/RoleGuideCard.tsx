import { Lock } from 'lucide-react'
import {
  enforceClientRoleCeiling,
  isPermAllowedForRole,
  PERM_PRESETS,
  roleLabel,
  summarizeAccess,
} from '../lib/permissions'
import type { Company, Group, Permissions, Role, User } from '../types/crm'

export const ROLE_GUIDE = [
  {
    role: 'Sistem Yöneticisi (Admin)',
    scope: 'Tüm şirketler & ortaklıklar',
    can: 'Şirket/ortaklık kurar, tüm rolleri atar, tüm verileri ve güvenlik denetimini görür, kullanıcı gözüyle önizler.',
    cannot: 'Kısıt yok',
  },
  {
    role: 'Müdür',
    scope: 'Yalnızca bağlı şirketi / ortaklığı',
    can: 'Kendi şirketinde müdür yardımcısı, muhasebeci ve eleman ekler; klasman, tablo, görev, anlaşma ve finans/grafikleri tam yönetir.',
    cannot: 'Bağlı olmadığı başka şirketi göremez, şirket/ortaklık silemez, admin/müdür ekleyemez.',
  },
  {
    role: 'Müdür Yardımcısı',
    scope: 'Bağlı şirketi / birimi',
    can: 'Klasman gruplarını ve ekip üyelerini düzenler; görev dağıtır, tablo/belge/anlaşma oluşturur ve kendi kayıtlarını yönetir.',
    cannot: 'Yeni personel hesabı açamaz/silemez, maliyet defterini değiştiremez, başka yöneticinin anlaşmasını silemez (₺ varsayılan gizli).',
  },
  {
    role: 'Muhasebeci',
    scope: 'Bağlı şirketi / ortaklığı',
    can: 'Maliyet tablosu, ₺ tutarları, gelir/maliyet grafikleri, Excel/Word/Sunum ve dinamik tabloları yönetir; anlaşmaları tutarıyla görür.',
    cannot: 'Kullanıcı veya klasman yönetemez, görev dağıtamaz, yeni iş bağlama anlaşması açamaz.',
  },
  {
    role: 'Eleman (Satış / Yazılım / Grafik / Muhasebe...)',
    scope: 'Atandığı şirket & departman klasmanı',
    can: 'Görev alanına göre sadece yetkili tablolarda Gör veya Satır Değiştir yapar; atanan görev durumunu günceller.',
    cannot: 'Tablo/görev/belge OLUŞTURAMAZ; maliyet, şirket kazancı (₺) ve fiyat/gelir grafiklerini ASLA göremez.',
  },
]

const MODULE_MATRIX: {
  label: string
  view?: keyof Permissions
  edit?: keyof Permissions
  create?: keyof Permissions
  editTitle?: string
  createTitle?: string
}[] = [
  { label: 'Dinamik Tablolar', view: 'canViewTables', edit: 'canEditTables', create: 'canCreateTables', editTitle: 'Yetkili tabloda satır değiştir', createTitle: 'Yeni tablo oluştur/sil' },
  { label: 'Görevler', view: 'canViewTasks', edit: 'canUpdateOwnTasks', create: 'canManageTasks', editTitle: 'Atanan görevin durumu', createTitle: 'Yeni görev ekle/ata/sil' },
  { label: 'Maliyet Tablosu', view: 'canViewCosts', create: 'canManageCosts', createTitle: 'Maliyet ekle/düzenle' },
  { label: '₺ Finans & Tutarlar', view: 'canViewFinancials' },
  { label: 'Fiyat & Gelir Grafikleri', view: 'canViewReports' },
  { label: 'İş Bağlama / Portföy', view: 'canViewDeals', edit: 'canSubmitDeals', create: 'canManageDeals', editTitle: 'Müşteri portföyü & sözleşme gönder', createTitle: 'Anlaşma yönet/sil' },
  { label: 'Komisyon & Müdür Payı', view: 'canViewCommissions', create: 'canManageCommissions', createTitle: 'Komisyon % ayarla, onayla & müdür payı dağıt' },
  { label: 'Ofis (Excel/Word/Sunum)', view: 'canViewDocs', edit: 'canEditDocs', create: 'canCreateDocs', editTitle: 'Paylaşılan belge düzenle', createTitle: 'Yeni belge aç/sil' },
  { label: 'Dosya Portalı', view: 'canViewFiles', create: 'canManageFiles', createTitle: 'Dosya yükle/sil' },
  { label: 'Klasman / Personel', edit: 'canManageGroups', create: 'canManageUsers', editTitle: 'Klasman yönet', createTitle: 'Personel ekle/düzenle' },
]

export function RoleGuideStrip() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 pb-5 border-b border-[var(--line)] text-xs">
      {ROLE_GUIDE.map((r) => (
        <div key={r.role} className="space-y-1.5 border-l-2 border-[var(--line-strong)] pl-3">
          <div className="font-semibold text-[var(--text)]">{r.role}</div>
          <div className="text-[11px] font-mono-num text-[var(--accent)]">{r.scope}</div>
          <p className="text-[var(--text-muted)] leading-relaxed"><strong>Yapar:</strong> {r.can}</p>
          <p className="text-[var(--text-subtle)] leading-relaxed"><strong>Yapamaz:</strong> {r.cannot}</p>
        </div>
      ))}
    </div>
  )
}

interface MatrixProps {
  actor: User | null
  role: Role
  employmentType: 'company' | 'shared'
  companyIds: string[]
  groupIds: string[]
  permissions: Permissions
  companies: Company[]
  groups: Group[]
  onSelectPreset: (role: Role, perms: Permissions) => void
  onChangePermissions: (next: Permissions) => void
}

export function PermissionMatrixEditor({
  actor,
  role,
  employmentType,
  companyIds,
  groupIds,
  permissions,
  companies,
  groups,
  onSelectPreset,
  onChangePermissions,
}: MatrixProps) {
  const isAdmin = actor?.role === 'admin'
  const summary = summarizeAccess(role, employmentType, companyIds, groupIds, permissions, companies, groups)

  return (
    <div className="space-y-3 pt-3 border-t border-[var(--line)]">
      <div className="text-[11px] font-medium text-[var(--text-muted)]">5. Hazır Yetki Şablonu & İnce Ayar</div>
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(PERM_PRESETS)
          .filter(([, p]) => isAdmin || p.role !== 'manager')
          .map(([key, preset]) => (
            <button
              type="button"
              key={key}
              title={preset.desc}
              onClick={() => onSelectPreset(preset.role, { ...preset.perms })}
              className="text-[11px] px-2.5 py-1 rounded border border-[var(--line)] hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
      </div>

      <div className="overflow-x-auto border border-[var(--line)] rounded-md">
        <table className="w-full text-[11px]">
          <thead>
            <tr className="bg-[var(--surface-2)] text-[var(--text-subtle)] border-b border-[var(--line)]">
              <th className="text-left py-1.5 px-2 font-medium">Modül</th>
              <th className="text-center py-1.5 px-1.5 font-medium">Gör</th>
              <th className="text-center py-1.5 px-1.5 font-medium">Değiştir</th>
              <th className="text-center py-1.5 px-1.5 font-medium">Oluştur/Yönet</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]">
            {MODULE_MATRIX.map((row) => {
              const canGrant = (k?: keyof Permissions) => {
                if (!k || !isPermAllowedForRole(role, k)) return false
                return isAdmin || Boolean(actor?.permissions[k])
              }
              const setKey = (k: keyof Permissions, v: boolean) => {
                const next = { ...permissions, [k]: v }
                if (v && row.view && isPermAllowedForRole(role, row.view)) next[row.view] = true
                if (v && row.create === k && row.edit && isPermAllowedForRole(role, row.edit)) next[row.edit] = true
                if (!v && row.view === k) {
                  if (row.edit) next[row.edit] = false
                  if (row.create) next[row.create] = false
                }
                onChangePermissions(enforceClientRoleCeiling(role, next))
              }
              const cell = (k?: keyof Permissions, title?: string) => {
                if (!k) return <span className="text-[var(--text-subtle)]">—</span>
                if (!isPermAllowedForRole(role, k)) {
                  return (
                    <span title={`${roleLabel(role)} rolünde güvenlik nedeniyle kilitli`} className="inline-flex text-[var(--text-subtle)] opacity-50">
                      <Lock size={11} />
                    </span>
                  )
                }
                return (
                  <input
                    type="checkbox"
                    title={title}
                    disabled={!canGrant(k)}
                    checked={Boolean(permissions[k])}
                    onChange={(e) => setKey(k, e.target.checked)}
                  />
                )
              }
              return (
                <tr key={row.label}>
                  <td className="py-1.5 px-2 font-medium">{row.label}</td>
                  <td className="text-center py-1.5 px-1.5">{cell(row.view, 'Görüntüle')}</td>
                  <td className="text-center py-1.5 px-1.5">{cell(row.edit, row.editTitle)}</td>
                  <td className="text-center py-1.5 px-1.5">{cell(row.create, row.createTitle)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Live Access Preview */}
      <div className="p-3 rounded-md bg-[var(--surface-2)] border border-[var(--line)] space-y-2 text-[11px]">
        <div className="font-semibold text-xs">Canlı Önizleme: Bu kişi giriş yapınca ne görecek?</div>
        <div>
          <span className="text-[var(--text-subtle)]">Şirket Sınırı: </span>
          <strong>{summary.companyScope}</strong>
        </div>
        <div>
          <span className="text-[var(--text-subtle)] block mb-1">Açık Alanlar:</span>
          <div className="flex flex-wrap gap-1">
            {summary.canDo.map((item) => (
              <span key={item} className="px-1.5 py-0.5 rounded" style={{ background: 'var(--ok-bg)', color: 'var(--ok)' }}>
                {item}
              </span>
            ))}
          </div>
        </div>
        {summary.blocked.length > 0 && (
          <div>
            <span className="text-[var(--text-subtle)] block mb-1">Gizli / Kapalı Alanlar:</span>
            <div className="flex flex-wrap gap-1">
              {summary.blocked.map((item) => (
                <span key={item} className="px-1.5 py-0.5 rounded" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                  {item}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}