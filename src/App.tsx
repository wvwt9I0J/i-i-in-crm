import { useEffect, useState } from 'react'
import { AuthProvider, useAuth } from './context/AuthContext'
import { Layout, type NavTab } from './components/Layout'
import { canAccessTab } from './lib/permissions'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './pages/DashboardPage'
import { DealsPage } from './pages/DealsPage'
import { CostsTasksPage } from './pages/CostsTasksPage'
import { TablesPage } from './pages/TablesPage'
import { OfficePage } from './pages/OfficePage'
import { PortalPage } from './pages/PortalPage'
import { AdminPage } from './pages/AdminPage'

function AppShell() {
  const { loading, user } = useAuth()
  const [tab, setTab] = useState<NavTab>('dashboard')

  // Every user ALWAYS lands on Genel Bakış when logging in or switching accounts
  useEffect(() => {
    setTab('dashboard')
  }, [user?.id])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-sm text-[var(--text-subtle)]">
        BDY CRM yükleniyor...
      </div>
    )
  }

  if (!user) return <LoginPage />

  const safeTab: NavTab = canAccessTab(user, tab) ? tab : 'dashboard'

  return (
    <Layout activeTab={safeTab} onNavigate={(next) => setTab(canAccessTab(user, next) ? next : 'dashboard')}>
      {safeTab === 'dashboard' && <DashboardPage onNavigate={setTab} />}
      {safeTab === 'deals' && <DealsPage />}
      {safeTab === 'costs_tasks' && <CostsTasksPage />}
      {safeTab === 'tables' && <TablesPage />}
      {safeTab === 'office' && <OfficePage />}
      {safeTab === 'portal' && <PortalPage />}
      {safeTab === 'admin' && <AdminPage />}
    </Layout>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  )
}