import { zipSync } from 'fflate'
import type { AccessRule, PortalFile } from '../types/crm'
import { apiFetch } from './api'

export interface PortalUploadProgress {
  phase: 'compressing' | 'uploading' | 'done'
  originalBytes: number
  compressedBytes: number
  compressMs: number
}

// Compresses any file into a ZIP package right in the browser before touching the network,
// then sends it through the Go Portal wall.
export async function uploadThroughPortal(
  file: File,
  opts: {
    companyId: string
    dealId?: string
    folder: string
    acl: AccessRule
    onProgress?: (p: PortalUploadProgress) => void
  }
): Promise<PortalFile> {
  const t0 = performance.now()
  const rawBuf = new Uint8Array(await file.arrayBuffer())
  opts.onProgress?.({
    phase: 'compressing',
    originalBytes: rawBuf.byteLength,
    compressedBytes: 0,
    compressMs: 0,
  })

  // Level 6 gives fast speed + strong savings; already-compressed images/videos stay safely wrapped
  const zipped = zipSync({ [file.name]: [rawBuf, { level: 6 }] })
  const compressMs = Math.round(performance.now() - t0)

  opts.onProgress?.({
    phase: 'uploading',
    originalBytes: rawBuf.byteLength,
    compressedBytes: zipped.byteLength,
    compressMs,
  })

  const fd = new FormData()
  fd.append('file', new Blob([new Uint8Array(zipped)], { type: 'application/zip' }), `${file.name}.zip`)
  fd.append('originalName', file.name)
  fd.append('mimeType', file.type || 'application/octet-stream')
  fd.append('compressed', 'true')
  fd.append('companyId', opts.companyId)
  if (opts.dealId) fd.append('dealId', opts.dealId)
  fd.append('folder', opts.folder || 'Genel')
  fd.append('acl', JSON.stringify(opts.acl))

  const saved = await apiFetch<PortalFile>('/api/portal/upload', {
    method: 'POST',
    body: fd,
  })

  opts.onProgress?.({
    phase: 'done',
    originalBytes: rawBuf.byteLength,
    compressedBytes: zipped.byteLength,
    compressMs,
  })

  return saved
}

export function portalStreamUrl(fileId: string, download = false): string {
  return `/api/portal/stream/${encodeURIComponent(fileId)}${download ? '?download=1' : ''}`
}