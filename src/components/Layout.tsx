import React, { useState } from 'react'
import {
  BarChart3,
  Briefcase,
  CheckSquare,
  Database,
  FileSpreadsheet,
  HardDrive,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  SlidersHorizontal,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import {
  canSeeAdmin,
  canSeeCosts,
  canSeeDeals,
  canSeeDocs,
  canSeeFiles,
  canSeeTables,
  canSeeTasks,
  roleLabel,
} from '../lib/permissions'
import { AppearanceDrawer } from './AppearanceDrawer'
import { NotificationBell } from './NotificationBell'

export type NavTab = 'dashboard' | 'deals' | 'costs_tasks' | 'tables' | 'office' | 'portal' | 'admin'

interface Props {
  activeTab: NavTab
  onNavigate: (tab: NavTab) => void
  children: React.ReactNode
}

export function Layout({ activeTab, onNavigate, children }: Props) {
  const { user, previewUserId, exitPreview, companies, activeCompanyId, setActiveCompanyId, logout, updatePreferences, backend } = useAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)
  if (!user) return null

  const collapsed = user.preferences.sidebarCollapsed
  const hasCosts = canSeeCosts(user)
  const hasTasks = canSeeTasks(user)
  const costTaskLabel =
    hasCosts && hasTasks ? 'Maliyet & Görevler' : hasCosts ? 'Maliyet Tablosu' : 'Görevlerim'

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; show: boolean }[] = [
    { id: 'dashboard', label: 'Genel Bakış', icon: <BarChart3 size={17} />, show: true },
    { id: 'deals', label: 'İş Bağlama & Anlaşmalar', icon: <Briefcase size={17} />, show: canSeeDeals(user) },
    { id: 'costs_tasks', label: costTaskLabel, icon: <CheckSquare size={17} />, show: hasCosts || hasTasks },
    { id: 'tables', label: 'Dinamik Tablolar', icon: <Database size={17} />, show: canSeeTables(user) },
    { id: 'office', label: 'Ofis Stüdyosu', icon: <FileSpreadsheet size={17} />, show: canSeeDocs(user) },
    { id: 'portal', label: 'Dosya Portalı', icon: <HardDrive size={17} />, show: canSeeFiles(user) },
    { id: 'admin', label: 'Yönetim & Yetkiler', icon: <Shield size={17} />, show: canSeeAdmin(user) },
  ]

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <aside
        className="no-print shrink-0 flex flex-col border-r border-[var(--line)] bg-[var(--surface)] transition-all duration-150"
        style={{ width: collapsed ? 64 : 236 }}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-[var(--line)]">
          {!collapsed && (
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: 'var(--accent)' }} />
              <span className="font-semibold text-sm tracking-tight truncate">BDY CRM</span>
            </div>
          )}
          <button
            onClick={() => updatePreferences({ sidebarCollapsed: !collapsed })}
            className="crm-btn crm-btn-ghost !p-1.5"
            title={collapsed ? 'Menüyü Genişlet' : 'Menüyü Daralt'}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <nav className="flex-1 py-3 px-2.5 space-y-0.5 overflow-y-auto">
          {navItems
            .filter((n) => n.show)
            .map((item) => {
              const active = activeTab === item.id
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  title={collapsed ? item.label : undefined}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13.5px] font-medium transition-colors cursor-pointer"
                  style={{
                    background: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                >
                  <span className="shrink-0">{item.icon}</span>
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              )
            })}
        </nav>

        <div className="p-3 border-t border-[var(--line)] space-y-2">
          {!collapsed && (
            <div className="px-1.5">
              <div className="text-xs font-semibold truncate">{user.displayName}</div>
              <div className="text-[11px] text-[var(--text-subtle)] flex items-center justify-between mt-0.5">
                <span>{roleLabel(user.role)}</span>
                <span className="font-mono-num uppercase text-[10px]">{backend === 'postgres' ? 'PG' : 'LOCAL'}</span>
              </div>
            </div>
          )}
          <div className="flex items-center gap-1">
            <button onClick={() => setDrawerOpen(true)} className="crm-btn crm-btn-ghost flex-1 !py-1.5 !px-2 text-xs" title="Görünüm & Düzen">
              <SlidersHorizontal size={14} />
              {!collapsed && <span>Dizayn</span>}
            </button>
            <button onClick={logout} className="crm-btn crm-btn-danger !py-1.5 !px-2 text-xs" title="Çıkış Yap">
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {previewUserId && (
          <div className="no-print px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-medium border-b" style={{ background: 'var(--warn-bg)', color: 'var(--warn)', borderColor: 'var(--warn)' }}>
            <span>
              ÖNİZLEME MODU (Salt Okunur): Şu an <strong>{user.displayName}</strong> ({user.username} · {roleLabel(user.role)}) kullanıcısının ekranını görüyorsunuz.
            </span>
            <button onClick={exitPreview} className="crm-btn !py-1 !px-2.5 text-xs" style={{ borderColor: 'var(--warn)', color: 'var(--warn)' }}>
              Önizlemeden Çık (Yöneticiye Dön)
            </button>
          </div>
        )}
        <header className="no-print h-14 px-6 border-b border-[var(--line)] bg-[var(--surface)] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-sm font-semibold truncate">
              {navItems.find((n) => n.id === activeTab)?.label || 'Genel Bakış'}
            </h1>
            {companies.length > 1 && (
              <select
                aria-label="Şirket Filtresi"
                className="crm-input !w-auto !py-1 !text-xs max-w-[220px]"
                value={activeCompanyId}
                onChange={(e) => setActiveCompanyId(e.target.value)}
              >
                <option value="">Tüm Yetkili Şirketler ({companies.length})</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-[var(--text-subtle)]">
            <NotificationBell />
            <span className="hidden sm:inline font-mono-num">{user.username}</span>
            <button onClick={() => setDrawerOpen(true)} className="crm-btn !py-1 !px-2.5 text-xs">
              <SlidersHorizontal size={13} /> Görünüm
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto" style={{ padding: '1.5rem var(--pad-x)' }}>
          <div className="max-w-[1440px] mx-auto">{children}</div>
        </main>
      </div>

      <AppearanceDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </div>
  )
}