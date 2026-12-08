import type { PrayerType, ProcessedPhoto } from '../types/ibadah'
import { detectPrayerType, formatDateInput, formatTimeInput } from './prayerDetector'
import { isPrayerRecorded, type PrayerHistoryMap } from './historyService'
import { resolveInitialCatatan } from './catatanPresets'

export interface BatchPhotoItem {
  id: string
  photo: ProcessedPhoto
  tanggal: string
  waktu: string
  jenisIbadah: PrayerType
  catatan: string
  aiCatatanDetected?: boolean
  detectionReason: string
  hasExifDate: boolean
  aiVerified: boolean | null
  aiReason: string | null
  isDuplicate: boolean
  alreadySubmitted: boolean
  duplicateKey: string
  duplicateCount: number
  sent: boolean
  timeReadFailed?: boolean
}

export interface AiAnalysisResponse {
  model: string
  result: {
    isPrayerPhoto: boolean
    detectedDate: string | null
    detectedTime: string | null
    jenisIbadah: PrayerType | null
    suggestedCatatan?: string | null
    locationText: string | null
    reason: string
  }
}

/**
 * Calls the secure Vercel serverless endpoint to analyze a compressed photo with Gemini.
 */
export async function analyzePhotoWithAi(
  dataUrl: string
): Promise<AiAnalysisResponse | null> {
  try {
    const [header, base64] = dataUrl.split(',')
    if (!base64) return null
    const mimeMatch = header.match(/data:(.*?);/)
    const mimeType = mimeMatch?.[1] || 'image/jpeg'

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch('/api/analyze-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      })

      if (res.ok) {
        return (await res.json()) as AiAnalysisResponse
      }
      if (attempt === 0 && (res.status === 429 || res.status >= 500)) {
        await new Promise((r) => setTimeout(r, 800))
        continue
      }
      return null
    }
    return null
  } catch {
    return null
  }
}

/**
 * Sorts imported photos strictly chronologically (oldest date first -> newest last,
 * tie-breaking by 24h time). Items whose timestamp could not be read stay at the end.
 */
export function sortBatchChronologically(
  items: BatchPhotoItem[]
): BatchPhotoItem[] {
  return [...items].sort((a, b) => {
    const aFail = a.timeReadFailed ? 1 : 0
    const bFail = b.timeReadFailed ? 1 : 0
    if (aFail !== bFail) return aFail - bFail

    const dateCmp = a.tanggal.localeCompare(b.tanggal)
    if (dateCmp !== 0) return dateCmp
    return a.waktu.localeCompare(b.waktu)
  })
}

/**
 * Marks duplicate prayer photos on the same date + prayer type (e.g. two Ashar photos on 2026-12-02)
 * AND flags photos whose date + prayer type has already been submitted in history.
 */
export function markDuplicatePrayers(
  items: BatchPhotoItem[],
  history: PrayerHistoryMap = {}
): BatchPhotoItem[] {
  const sorted = sortBatchChronologically(items)
  const counts = new Map<string, number>()
  for (const item of sorted) {
    const key = `${item.tanggal}|${item.jenisIbadah}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  const seen = new Set<string>()
  return sorted.map((item) => {
    const key = `${item.tanggal}|${item.jenisIbadah}`
    const total = counts.get(key) ?? 1
    const isDuplicate = !item.timeReadFailed && seen.has(key)
    if (!item.timeReadFailed) seen.add(key)

    const alreadySubmitted =
      item.sent || isPrayerRecorded(history, item.tanggal, item.jenisIbadah)

    return {
      ...item,
      duplicateKey: key,
      duplicateCount: total,
      isDuplicate,
      alreadySubmitted,
    }
  })
}

export function buildBatchItemFromPhoto(
  id: string,
  photo: ProcessedPhoto,
  hasExifDate: boolean,
  ai?: AiAnalysisResponse | null
): BatchPhotoItem {
  const aiResult = ai?.result
  const hasAiDate = Boolean(
    aiResult?.detectedDate && /^\d{4}-\d{2}-\d{2}$/.test(aiResult.detectedDate)
  )
  const hasAiTime = Boolean(
    aiResult?.detectedTime && /^\d{2}:\d{2}$/.test(aiResult.detectedTime)
  )
  const timeReadFailed = !hasAiDate && !hasAiTime && !hasExifDate

  const tanggal = hasAiDate
    ? aiResult!.detectedDate!
    : formatDateInput(photo.capturedAt)

  const waktu = hasAiTime
    ? aiResult!.detectedTime!
    : formatTimeInput(photo.capturedAt)

  const [y, m, d] = tanggal.split('-').map(Number)
  const [hh, mm] = waktu.split(':').map(Number)
  const effectiveDate = new Date(
    y || photo.capturedAt.getFullYear(),
    (m || 1) - 1,
    d || 1,
    Number.isNaN(hh) ? photo.capturedAt.getHours() : hh,
    Number.isNaN(mm) ? photo.capturedAt.getMinutes() : mm
  )

  const detected = detectPrayerType(effectiveDate)
  const rawPrayer = aiResult?.jenisIbadah ?? detected.prayer
  const jenisIbadah: PrayerType =
    rawPrayer === "SHALAT JUM'AT" ? 'DZUHUR' : rawPrayer
  const { catatan, fromAi } = resolveInitialCatatan(
    aiResult?.suggestedCatatan,
    jenisIbadah
  )

  return {
    id,
    photo,
    tanggal,
    waktu,
    jenisIbadah,
    catatan,
    aiCatatanDetected: fromAi,
    detectionReason: timeReadFailed
      ? 'Gagal membaca waktu dari gambar'
      : aiResult?.reason || detected.reason,
    hasExifDate,
    aiVerified: aiResult ? aiResult.isPrayerPhoto : null,
    aiReason: aiResult?.reason ?? null,
    isDuplicate: false,
    alreadySubmitted: false,
    duplicateKey: `${tanggal}|${jenisIbadah}`,
    duplicateCount: 1,
    sent: false,
    timeReadFailed,
  }
}
