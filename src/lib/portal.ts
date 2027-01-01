import { zipSync } from 'fflate'
import type { AccessRule, PortalFile } from '../types/crm'
import { apiFetch } from './api'

export interface PortalUploadProgress {
  phase: 'compressing' | 'uploading' | 'done'
  originalBytes: number
  compressedBytes: number
  compressMs: number
}

function fastZipLevel(file: File): 0 | 3 {
  const mime = (file.type || '').toLowerCase()
  const name = file.name.toLowerCase()
  // Already-compressed binary formats use instant 0ms Store wrapping; text/PDF/PNG/Office use ultra-fast deflate level 3
  if (
    mime.includes('jpeg') || mime.includes('jpg') || mime.includes('webp') || mime.includes('avif') ||
    mime.includes('mp4') || mime.includes('webm') || mime.includes('mpeg') || mime.includes('zip') ||
    /\.(jpe?g|webp|avif|mp4|webm|mp3|zip|gz)$/.test(name)
  ) {
    return 0
  }
  return 3
}

// Compresses any file into a ZIP package right in the browser with sub-20ms adaptive speed,
// then sends it through the Go Streaming Portal wall.
export async function uploadThroughPortal(
  file: File,
  opts: {
    companyId: string
    dealId?: string
    folder: string
    acl: AccessRule
    purpose?: 'contract' | 'general'
    salespersonId?: string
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

  const level = fastZipLevel(file)
  const zipped = zipSync({ [file.name]: [rawBuf, { level }] })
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
  if (opts.purpose) fd.append('purpose', opts.purpose)
  if (opts.salespersonId) fd.append('salespersonId', opts.salespersonId)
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