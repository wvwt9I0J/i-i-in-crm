import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { apiFetch, setApiPreviewUserId } from '../lib/api'
import type { Company, Group, Partnership, User, UserPreferences, WorkspaceData } from '../types/crm'

interface AuthContextValue {
  loading: boolean
  user: User | null
  realAdminUser: User | null
  previewUserId: string
  startPreviewAs: (userId: string) => Promise<void>
  exitPreview: () => Promise<void>
  companies: Company[]
  partnerships: Partnership[]
  groups: Group[]
  users: User[]
  backend: string
  activeCompanyId: string
  setActiveCompanyId: (id: string) => void
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  refreshWorkspace: () => Promise<void>
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const DEFAULT_PREFS: UserPreferences = {
  theme: 'paper',
  accent: 'ink',
  density: 'comfortable',
  sidebarCollapsed: false,
  showCharts: true,
  dashboardWidgets: [
    { id: 'kpis', visible: true },
    { id: 'charts', visible: true },
    { id: 'deals', visible: true },
    { id: 'tasks', visible: true },
    { id: 'costs', visible: true },
  ],
}

function applyPrefsToDOM(p: UserPreferences) {
  const root = document.documentElement
  root.setAttribute('data-theme', p.theme || 'paper')
  root.setAttribute('data-accent', p.accent || 'ink')
  root.setAttribute('data-density', p.density || 'comfortable')
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null)
  const [realAdminUser, setRealAdminUser] = useState<User | null>(null)
  const [previewUserId, setPreviewUserId] = useState('')
  const [activeCompanyId, setActiveCompanyId] = useState('')

  const refreshWorkspace = useCallback(async () => {
    try {
      const data = await apiFetch<WorkspaceData>('/api/workspace')
      const mergedPrefs: UserPreferences = {
        ...DEFAULT_PREFS,
        ...(data.user.preferences || {}),
        dashboardWidgets: data.user.preferences?.dashboardWidgets?.length
          ? data.user.preferences.dashboardWidgets
          : DEFAULT_PREFS.dashboardWidgets,
      }
      data.user.preferences = mergedPrefs
      applyPrefsToDOM(mergedPrefs)
      setWorkspace(data)
      if (!previewUserId && data.user.role === 'admin') {
        setRealAdminUser(data.user)
      }
    } catch {
      setWorkspace(null)
      applyPrefsToDOM(DEFAULT_PREFS)
    } finally {
      setLoading(false)
    }
  }, [previewUserId])

  useEffect(() => {
    refreshWorkspace()
  }, [refreshWorkspace])

  const startPreviewAs = async (uid: string) => {
    setApiPreviewUserId(uid)
    setPreviewUserId(uid)
    setActiveCompanyId('')
    try {
      const data = await apiFetch<WorkspaceData>('/api/workspace')
      data.user.preferences = { ...DEFAULT_PREFS, ...(data.user.preferences || {}) }
      setWorkspace(data)
    } catch {
      setApiPreviewUserId('')
      setPreviewUserId('')
    }
  }

  const exitPreview = async () => {
    setApiPreviewUserId('')
    setPreviewUserId('')
    setActiveCompanyId('')
    const data = await apiFetch<WorkspaceData>('/api/workspace')
    data.user.preferences = { ...DEFAULT_PREFS, ...(data.user.preferences || {}) }
    applyPrefsToDOM(data.user.preferences)
    setWorkspace(data)
  }

  const login = async (username: string, password: string) => {
    setApiPreviewUserId('')
    setPreviewUserId('')
    await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    })
    await refreshWorkspace()
  }

  const logout = async () => {
    setApiPreviewUserId('')
    setPreviewUserId('')
    setRealAdminUser(null)
    await apiFetch('/api/auth/logout', { method: 'POST' })
    setWorkspace(null)
    setActiveCompanyId('')
    applyPrefsToDOM(DEFAULT_PREFS)
  }

  const updatePreferences = async (patch: Partial<UserPreferences>) => {
    if (!workspace || previewUserId) return
    const next: UserPreferences = { ...workspace.user.preferences, ...patch }
    applyPrefsToDOM(next)
    setWorkspace({
      ...workspace,
      user: { ...workspace.user, preferences: next },
    })
    try {
      await apiFetch('/api/auth/preferences', {
        method: 'PUT',
        body: JSON.stringify(next),
      })
    } catch {
      // keep optimistic UI
    }
  }

  return (
    <AuthContext.Provider
      value={{
        loading,
        user: workspace?.user || null,
        realAdminUser,
        previewUserId,
        startPreviewAs,
        exitPreview,
        companies: workspace?.companies || [],
        partnerships: workspace?.partnerships || [],
        groups: workspace?.groups || [],
        users: workspace?.users || [],
        backend: workspace?.backend || '',
        activeCompanyId,
        setActiveCompanyId,
        login,
        logout,
        refreshWorkspace,
        updatePreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be inside AuthProvider')
  return ctx
}