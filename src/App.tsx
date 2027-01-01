import { useState } from 'react'
import { AuthProvider, useAuth } from './context/AuthContext'
import { Layout, type NavTab } from './components/Layout'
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

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-sm text-[var(--text-subtle)]">
        BDY CRM yükleniyor...
      </div>
    )
  }

  if (!user) return <LoginPage />

  return (
    <Layout activeTab={tab} onNavigate={setTab}>
      {tab === 'dashboard' && <DashboardPage onNavigate={setTab} />}
      {tab === 'deals' && <DealsPage />}
      {tab === 'costs_tasks' && <CostsTasksPage />}
      {tab === 'tables' && <TablesPage />}
      {tab === 'office' && <OfficePage />}
      {tab === 'portal' && <PortalPage />}
      {tab === 'admin' && <AdminPage />}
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