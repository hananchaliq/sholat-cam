import type { PrayerType } from '../types/ibadah'

export interface PrayerHistoryEntry {
  sentAt: string
  waktu: string
  source: 'auto' | 'manual'
}

export type PrayerHistoryMap = Record<string, Partial<Record<PrayerType, PrayerHistoryEntry>>>

const LOCAL_HISTORY_KEY = 'sholatcam_history_v2'

export function loadLocalHistory(): PrayerHistoryMap {
  try {
    localStorage.removeItem('sholatcam_history_v1')
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as PrayerHistoryMap
  } catch {
    return {}
  }
}

export function saveLocalHistory(history: PrayerHistoryMap): void {
  localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(history))
}

export function isPrayerRecorded(
  history: PrayerHistoryMap,
  tanggal: string,
  jenisIbadah: PrayerType
): boolean {
  const day = history[tanggal]
  if (!day) return false
  if (day[jenisIbadah]) return true
  if (jenisIbadah === "SHALAT JUM'AT" && day.DZUHUR) return true
  if (jenisIbadah === 'DZUHUR' && day["SHALAT JUM'AT"]) return true
  return false
}

export function mergeHistory(
  local: PrayerHistoryMap,
  cloud: PrayerHistoryMap
): PrayerHistoryMap {
  const merged: PrayerHistoryMap = { ...local }
  for (const [date, entries] of Object.entries(cloud)) {
    merged[date] = {
      ...(merged[date] ?? {}),
      ...entries,
    }
  }
  return merged
}

export async function fetchCloudHistory(): Promise<PrayerHistoryMap | null> {
  try {
    const res = await fetch('/api/history')
    if (!res.ok) return null
    const data = (await res.json()) as { history?: PrayerHistoryMap }
    return data.history ?? null
  } catch {
    return null
  }
}

export async function syncPrayerRecordToCloud(params: {
  tanggal: string
  jenisIbadah: PrayerType
  waktu: string
  source: 'auto' | 'manual'
  checked: boolean
}): Promise<PrayerHistoryMap | null> {
  try {
    const res = await fetch('/api/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    })
    if (!res.ok) return null
    const data = (await res.json()) as { history?: PrayerHistoryMap }
    return data.history ?? null
  } catch {
    return null
  }
}

export async function fetchDocsHistory(
  docId: string
): Promise<PrayerHistoryMap | null> {
  const clean = docId.trim()
  if (!clean) return null
  try {
    const res = await fetch(
      `/api/docs-history?docId=${encodeURIComponent(clean)}&_t=${Date.now()}`,
      { cache: 'no-store' }
    )
    if (!res.ok) return null
    const data = (await res.json()) as { history?: PrayerHistoryMap }
    return data.history ?? null
  } catch {
    return null
  }
}
