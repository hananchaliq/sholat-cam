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
  const docsId = req.workerConfig.googleDocsId?.trim() || ''
  if (docsId) {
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
    return
  }

  if (!req.profile.namaSiswa.trim()) {
    throw new Error('Isi Nama Siswa terlebih dahulu sebelum kirim otomatis.')
  }

  const payload = {
    namaSiswa: req.profile.namaSiswa.trim(),
    kelas: req.profile.kelas,
    jenisKelamin: req.profile.jenisKelamin,
    tanggal: req.tanggal,
    waktu: req.waktu,
    jenisIbadah: req.jenisIbadah,
    photoBase64: req.photoDataUrl,
    fileName: req.fileName,
  }

  const cleanUrl = req.workerConfig.workerUrl.trim().replace(/\/+$/, '')
  const useCloudRunner = cleanUrl.length === 0
  const useVercelProxy = !useCloudRunner && cleanUrl.includes('.loca.lt')

  const res = useCloudRunner
    ? await fetch('/api/auto-submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
    : useVercelProxy
      ? await fetch('/api/worker-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workerUrl: cleanUrl,
            workerSecret: req.workerConfig.workerSecret.trim(),
            payload,
          }),
        })
      : await fetch(`${cleanUrl}/submit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(req.workerConfig.workerSecret.trim()
              ? { Authorization: `Bearer ${req.workerConfig.workerSecret.trim()}` }
              : {}),
          },
          body: JSON.stringify(payload),
        })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error || `Gagal kirim (${res.status})`)
  }

  if (data.jobId) {
    const maxAttempts = useCloudRunner ? 48 : 40
    const intervalMs = useCloudRunner ? 2500 : 1500
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await new Promise((r) => window.setTimeout(r, intervalMs))
      const statusUrl = useCloudRunner
        ? `/api/auto-submit?jobId=${encodeURIComponent(data.jobId)}`
        : useVercelProxy
          ? `/api/worker-proxy?workerUrl=${encodeURIComponent(cleanUrl)}&jobId=${encodeURIComponent(data.jobId)}`
          : `${cleanUrl}/status/${data.jobId}`
      const statusRes = await fetch(statusUrl)
      const statusData = await statusRes.json().catch(() => ({}))
      if (statusData.status === 'done') {
        return
      }
      if (statusData.status === 'error') {
        throw new Error(statusData.error || 'Gagal mengirim ke Google Form')
      }
    }
    throw new Error('Timeout menunggu konfirmasi Google Form')
  }
}
