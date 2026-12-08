import type { PrayerType, StudentProfile, WorkerConfig } from '../types/ibadah'

export interface AutoSubmitRequest {
  profile: StudentProfile
  tanggal: string
  waktu: string
  jenisIbadah: PrayerType
  catatan?: string
  photoDataUrl: string
  fileName: string
  workerConfig: WorkerConfig
}

/**
 * Submits a prayer photo via Google Docs API (/api/docs-submit) when googleDocsId is set,
 * or via Cloud 24/7 (/api/auto-submit) / custom Worker URL.
 */
export async function submitPrayerAutomatically(
  req: AutoSubmitRequest
): Promise<void> {
  const rawDocsId = req.workerConfig.googleDocsId?.trim() || ''
  const docMatch = rawDocsId.match(/\/document\/d\/([a-zA-Z0-9_-]+)/)
  const docsId = (docMatch ? docMatch[1] : rawDocsId).trim()
  if (!docsId) {
    throw new Error('Google Docs ID belum diisi. Buka Settings untuk mengisinya.')
  }

  const res = await fetch('/api/docs-submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      docId: docsId,
      tanggal: req.tanggal,
      waktu: req.waktu,
      jenisIbadah: req.jenisIbadah,
      catatan: req.catatan || 'Berjamaah di Masjid',
      photoBase64: req.photoDataUrl,
      fileName: req.fileName,
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error || `Gagal kirim ke Google Docs (${res.status})`)
  }
}

export interface DeleteDocsPrayerRequest {
  tanggal: string
  waktu?: string
  jenisIbadah: PrayerType
  workerConfig: WorkerConfig
}

export interface DeleteDocsPrayerResponse {
  ok: boolean
  tab: string
  deletedCount: number
  remainingRows: number
}

/**
 * Deletes a recorded prayer row directly from Google Docs (/api/docs-delete),
 * renumbers the No column sequentially, and re-applies the clean 510pt table layout.
 */
export async function deletePrayerFromDocs(
  req: DeleteDocsPrayerRequest
): Promise<DeleteDocsPrayerResponse> {
  const rawDocsId = req.workerConfig.googleDocsId?.trim() || ''
  const docMatch = rawDocsId.match(/\/document\/d\/([a-zA-Z0-9_-]+)/)
  const docsId = (docMatch ? docMatch[1] : rawDocsId).trim()
  if (!docsId) {
    throw new Error('Google Docs ID belum diisi. Buka Settings untuk mengisinya.')
  }

  const res = await fetch('/api/docs-delete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'SholatCam',
    },
    body: JSON.stringify({
      docId: docsId,
      tanggal: req.tanggal,
      waktu: req.waktu,
      jenisIbadah: req.jenisIbadah,
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.ok !== true) {
    throw new Error(data.error || `Gagal menghapus dari Google Docs (${res.status})`)
  }
  return {
    ok: true,
    tab: String(data.tab || req.jenisIbadah),
    deletedCount: Number(data.deletedCount ?? 1),
    remainingRows: Number(data.remainingRows ?? 0),
  }
}
