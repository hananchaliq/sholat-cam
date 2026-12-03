import type { PrayerType, ProcessedPhoto } from '../types/ibadah'
import { detectPrayerType, formatDateInput, formatTimeInput } from './prayerDetector'
import { isPrayerRecorded, type PrayerHistoryMap } from './historyService'

export interface BatchPhotoItem {
  id: string
  photo: ProcessedPhoto
  tanggal: string
  waktu: string
  jenisIbadah: PrayerType
  detectionReason: string
  hasExifDate: boolean
  aiVerified: boolean | null
  aiReason: string | null
  isDuplicate: boolean
  alreadySubmitted: boolean
  duplicateKey: string
  duplicateCount: number
  sent: boolean
}

export interface AiAnalysisResponse {
  model: string
  result: {
    isPrayerPhoto: boolean
    detectedDate: string | null
    detectedTime: string | null
    jenisIbadah: PrayerType | null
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

    const res = await fetch('/api/analyze-photo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: base64, mimeType }),
    })

    if (!res.ok) return null
    return (await res.json()) as AiAnalysisResponse
  } catch {
    return null
  }
}

/**
 * Marks duplicate prayer photos on the same date + prayer type (e.g. two Ashar photos on 2026-12-02)
 * AND flags photos whose date + prayer type has already been submitted in history.
 */
export function markDuplicatePrayers(
  items: BatchPhotoItem[],
  history: PrayerHistoryMap = {}
): BatchPhotoItem[] {
  const counts = new Map<string, number>()
  for (const item of items) {
    const key = `${item.tanggal}|${item.jenisIbadah}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  const seen = new Set<string>()
  return items.map((item) => {
    const key = `${item.tanggal}|${item.jenisIbadah}`
    const total = counts.get(key) ?? 1
    const isDuplicate = seen.has(key)
    seen.add(key)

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
  const tanggal =
    !hasExifDate &&
    aiResult?.detectedDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(aiResult.detectedDate)
      ? aiResult.detectedDate
      : formatDateInput(photo.capturedAt)

  const waktu =
    !hasExifDate &&
    aiResult?.detectedTime &&
    /^\d{2}:\d{2}$/.test(aiResult.detectedTime)
      ? aiResult.detectedTime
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
  const jenisIbadah = aiResult?.jenisIbadah ?? detected.prayer

  return {
    id,
    photo,
    tanggal,
    waktu,
    jenisIbadah,
    detectionReason: aiResult?.reason || detected.reason,
    hasExifDate,
    aiVerified: aiResult ? aiResult.isPrayerPhoto : null,
    aiReason: aiResult?.reason ?? null,
    isDuplicate: false,
    alreadySubmitted: false,
    duplicateKey: `${tanggal}|${jenisIbadah}`,
    duplicateCount: 1,
    sent: false,
  }
}
