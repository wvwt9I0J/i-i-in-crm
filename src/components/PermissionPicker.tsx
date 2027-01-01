import { useAuth } from '../context/AuthContext'
import type { AccessLevel, AccessRule } from '../types/crm'

interface Props {
  value: AccessRule
  onChange: (next: AccessRule) => void
}

const LEVELS: { value: AccessLevel; label: string }[] = [
  { value: 'none', label: 'Yok' },
  { value: 'view', label: 'Sadece Gör' },
  { value: 'edit', label: 'Ekle / Değiştir' },
  { value: 'manage', label: 'Tam Yetki' },
]

export function PermissionPicker({ value, onChange }: Props) {
  const { companies, groups, users } = useAuth()
  const rule: AccessRule = {
    scope: value?.scope || 'company',
    companyIds: value?.companyIds || [],
    roleAccess: value?.roleAccess || {},
    groupAccess: value?.groupAccess || {},
    userAccess: value?.userAccess || {},
  }

  const setGroupLevel = (gid: string, lv: AccessLevel) => {
    const next = { ...(rule.groupAccess || {}) }
    if (lv === 'none') delete next[gid]
    else next[gid] = lv
    onChange({ ...rule, groupAccess: next })
  }

  const setUserLevel = (uid: string, lv: AccessLevel) => {
    const next = { ...(rule.userAccess || {}) }
    if (lv === 'none') delete next[uid]
    else next[uid] = lv
    onChange({ ...rule, userAccess: next })
  }

  const setRoleLevel = (role: string, lv: AccessLevel) => {
    const next = { ...(rule.roleAccess || {}) }
    if (lv === 'none') delete next[role]
    else next[role] = lv
    onChange({ ...rule, roleAccess: next })
  }

  const toggleCompany = (cid: string) => {
    const cur = rule.companyIds || []
    const next = cur.includes(cid) ? cur.filter((x) => x !== cid) : [...cur, cid]
    onChange({ ...rule, companyIds: next })
  }

  return (
    <div className="space-y-4 pt-3 border-t border-[var(--line)]">
      <div>
        <label className="block text-xs font-medium uppercase tracking-wider text-[var(--text-subtle)] mb-1.5">
          Görünürlük Kapsamı (Kimler Görebilir?)
        </label>
        <select
          className="crm-input"
          value={rule.scope === 'all' ? 'partnership' : rule.scope}
          onChange={(e) => onChange({ ...rule, scope: e.target.value as AccessRule['scope'] })}
        >
          <option value="company">Yalnızca Seçili Şirket (İzole Duvar)</option>
          <option value="partnership">Bağlı Ortak Şirketler (İlgisiz Şirketlere Kapalı)</option>
          <option value="restricted">Kısıtlı (Sadece Aşağıdaki Klasman / Kişiler)</option>
        </select>
        <p className="text-[11px] text-[var(--text-subtle)] mt-1">
          Şirket duvarı aktiftir: Rol ve klasman yetkileri yalnızca seçili şirket veya bağlı ortaklık içinde geçerlidir, başka şirketlere sızmaz.
        </p>
      </div>

      {companies.length > 0 && (
        <div>
          <div className="text-xs font-medium text-[var(--text-muted)] mb-1.5">Şirket Kapsamı</div>
          <div className="flex flex-wrap gap-2">
            {companies.map((c) => {
              const active = (rule.companyIds || []).includes(c.id)
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleCompany(c.id)}
                  className="text-xs px-2.5 py-1 rounded border transition-colors cursor-pointer"
                  style={{
                    borderColor: active ? 'var(--accent)' : 'var(--line)',
                    background: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                >
                  {c.name}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <div className="text-xs font-medium text-[var(--text-muted)] mb-1.5">Rol Bazlı Yetki</div>
          <div className="space-y-1.5">
            {[
              { k: 'manager', label: 'Müdürler' },
              { k: 'assistant_manager', label: 'Müdür Yardımcıları' },
              { k: 'accountant', label: 'Muhasebeciler' },
              { k: 'employee', label: 'Elemanlar' },
            ].map((r) => (
              <div key={r.k} className="flex items-center justify-between gap-2 text-xs">
                <span>{r.label}</span>
                <select
                  className="crm-input !w-36 !py-1 !text-xs"
                  value={rule.roleAccess?.[r.k] || 'none'}
                  onChange={(e) => setRoleLevel(r.k, e.target.value as AccessLevel)}
                >
                  {LEVELS.map((l) => (
                    <option key={l.value} value={l.value}>{l.label}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        {groups.length > 0 && (
          <div>
            <div className="text-xs font-medium text-[var(--text-muted)] mb-1.5">Klasman (Grup) Yetkileri</div>
            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
              {groups.map((g) => (
                <div key={g.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 truncate">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: g.color }} />
                    {g.name}
                  </span>
                  <select
                    className="crm-input !w-36 !py-1 !text-xs"
                    value={rule.groupAccess?.[g.id] || 'none'}
                    onChange={(e) => setGroupLevel(g.id, e.target.value as AccessLevel)}
                  >
                    {LEVELS.map((l) => (
                      <option key={l.value} value={l.value}>{l.label}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {users.filter((u) => u.role !== 'admin').length > 0 && (
        <div>
          <div className="text-xs font-medium text-[var(--text-muted)] mb-1.5">Kişiye Özel Yetki</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-32 overflow-y-auto pr-1">
            {users
              .filter((u) => u.role !== 'admin')
              .map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate">{u.displayName}</span>
                  <select
                    className="crm-input !w-32 !py-1 !text-xs"
                    value={rule.userAccess?.[u.id] || 'none'}
                    onChange={(e) => setUserLevel(u.id, e.target.value as AccessLevel)}
                  >
                    {LEVELS.map((l) => (
                      <option key={l.value} value={l.value}>{l.label}</option>
                    ))}
                  </select>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  )
}