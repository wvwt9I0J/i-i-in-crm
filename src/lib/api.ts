export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

let activePreviewUserId = ''

export function setApiPreviewUserId(id: string) {
  activePreviewUserId = id
}

export function getApiPreviewUserId(): string {
  return activePreviewUserId
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('X-Requested-With', 'BDY-CRM')
  if (activePreviewUserId) {
    headers.set('X-Preview-User-Id', activePreviewUserId)
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  })

  if (!res.ok) {
    let msg = `Sunucu hatası (${res.status})`
    try {
      const data = await res.json()
      if (data?.error) msg = data.error
    } catch {
      // ignore parse failure
    }
    throw new ApiError(msg, res.status)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export function formatCurrency(amount: number, currency = 'TRY'): string {
  try {
    return new Intl.NumberFormat('tr-TR', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount || 0)
  } catch {
    return `${(amount || 0).toLocaleString('tr-TR')} ${currency}`
  }
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`
}