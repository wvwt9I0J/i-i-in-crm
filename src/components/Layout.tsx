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
import { AppearanceDrawer } from './AppearanceDrawer'

export type NavTab = 'dashboard' | 'deals' | 'costs_tasks' | 'tables' | 'office' | 'portal' | 'admin'

interface Props {
  activeTab: NavTab
  onNavigate: (tab: NavTab) => void
  children: React.ReactNode
}

export function Layout({ activeTab, onNavigate, children }: Props) {
  const { user, companies, activeCompanyId, setActiveCompanyId, logout, updatePreferences, backend } = useAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)
  if (!user) return null

  const collapsed = user.preferences.sidebarCollapsed

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; show: boolean }[] = [
    { id: 'dashboard', label: 'Genel Bakış', icon: <BarChart3 size={17} />, show: true },
    {
      id: 'deals',
      label: 'İş Bağlama & Anlaşmalar',
      icon: <Briefcase size={17} />,
      show: user.role === 'admin' || user.permissions.canViewDeals || user.permissions.canManageDeals,
    },
    { id: 'costs_tasks', label: 'Maliyet & Görevler', icon: <CheckSquare size={17} />, show: true },
    { id: 'tables', label: 'Dinamik Tablolar', icon: <Database size={17} />, show: true },
    { id: 'office', label: 'Ofis Stüdyosu', icon: <FileSpreadsheet size={17} />, show: true },
    { id: 'portal', label: 'Dosya Portalı', icon: <HardDrive size={17} />, show: true },
    {
      id: 'admin',
      label: 'Yönetim & Yetkiler',
      icon: <Shield size={17} />,
      show: user.role === 'admin' || user.permissions.canManageUsers || user.permissions.canManageGroups,
    },
  ]

  const roleLabel = user.role === 'admin' ? 'Yönetici' : user.role === 'manager' ? 'Müdür' : 'Çalışan'

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {/* Slim Left Rail */}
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
                <span>{roleLabel}</span>
                <span className="font-mono-num uppercase text-[10px]">{backend === 'postgres' ? 'PG' : 'LOCAL'}</span>
              </div>
            </div>
          )}
          <div className="flex items-center gap-1">
            <button
              onClick={() => setDrawerOpen(true)}
              className="crm-btn crm-btn-ghost flex-1 !py-1.5 !px-2 text-xs"
              title="Görünüm & Düzen"
            >
              <SlidersHorizontal size={14} />
              {!collapsed && <span>Dizayn</span>}
            </button>
            <button
              onClick={logout}
              className="crm-btn crm-btn-danger !py-1.5 !px-2 text-xs"
              title="Çıkış Yap"
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="no-print h-14 px-6 border-b border-[var(--line)] bg-[var(--surface)] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-sm font-semibold truncate">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
            {companies.length > 0 && (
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
            <span className="hidden sm:inline font-mono-num">@{user.username}</span>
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