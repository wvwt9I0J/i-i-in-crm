import React, { useState } from 'react'
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export function LoginPage() {
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(username.trim(), password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Giriş yapılamadı')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] px-6">
      <div className="w-full max-w-sm">
        <div className="mb-8">
          <div className="flex items-center gap-2.5 mb-3">
            <span className="w-3 h-3 rounded-sm" style={{ background: 'var(--accent)' }} />
            <span className="text-xs font-mono-num uppercase tracking-widest text-[var(--text-subtle)]">
              BDY Kurumsal CRM
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Hesabınıza Giriş Yapın</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Tanımlı kullanıcı adınız ve şifreniz ile güvenli giriş yapın.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">Kullanıcı Adı</label>
            <input
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              className="crm-input font-mono-num"
              placeholder="Kullanıcı adınız"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">Şifre</label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                autoComplete="current-password"
                required
                className="crm-input !pr-10"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-subtle)] hover:text-[var(--text)] cursor-pointer"
                aria-label={showPass ? 'Şifreyi gizle' : 'Şifreyi göster'}
              >
                {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {password !== password.trim() && (
            <div className="text-xs px-3 py-2 rounded" style={{ background: 'var(--warn-bg)', color: 'var(--warn)' }}>
              Dikkat: Şifre alanında başta veya sonda boşluk karakteri bulunuyor.
            </div>
          )}

          {error && (
            <div className="text-xs px-3 py-2 rounded border" style={{ background: 'var(--danger-bg)', color: 'var(--danger)', borderColor: 'var(--danger)' }}>
              {error}
            </div>
          )}

          <button type="submit" disabled={busy} className="crm-btn crm-btn-primary w-full !py-2.5">
            <Lock size={14} />
            {busy ? 'Doğrulanıyor...' : 'Giriş Yap'}
          </button>
        </form>

        <div className="mt-8 pt-5 border-t border-[var(--line)] flex items-center gap-2 text-xs text-[var(--text-subtle)]">
          <ShieldCheck size={14} />
          <span>Postgres Kilit Koruması · Bcrypt · HttpOnly Oturum</span>
        </div>
      </div>
    </div>
  )
}