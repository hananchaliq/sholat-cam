import type { PrayerType } from '../types/ibadah'
import { isPrayerRecorded, type PrayerHistoryMap } from './historyService'
import { formatDateInput, pad2 } from './prayerDetector'
import type { DailyPrayerTimes } from './prayerSchedule'

export type WajibPrayerKey = 'SUBUH' | 'DZUHUR' | 'ASHAR' | 'MAGHRIB' | 'ISYA'
export type MissingPrayerFilter = 'ALL' | WajibPrayerKey

export interface MissingPrayerSlot {
  /** Stable key: "YYYY-MM-DD|CANONICAL_PRAYER" */
  id: string
  /** ISO date YYYY-MM-DD */
  tanggal: string
  /** Canonical Wajib Docs tab prayer key */
  canonicalPrayer: WajibPrayerKey
  /** Exact prayer type (SHALAT JUM'AT on Fridays for DZUHUR) */
  prayer: PrayerType
  /** Friendly short label ("Subuh", "Dhuhur", "Jum'at", "Ashar", "Magrib", "Isya") */
  label: string
  /** Target Google Docs tab name */
  docsTab: string
  /** Suggested realistic HH:MM guaranteed inside detectPrayerType's window */
  suggestedTime: string
  /** Short Indonesian day + date label, e.g. "Rab, 18 Nov" */
  shortDateLabel: string
  /** True when tanggal matches today */
  isToday: boolean
}

export const WAJIB_FILTER_OPTIONS: ReadonlyArray<{
  key: MissingPrayerFilter
  label: string
}> = [
  { key: 'ALL', label: 'Semua' },
  { key: 'SUBUH', label: 'Subuh' },
  { key: 'DZUHUR', label: 'Dhuhur' },
  { key: 'ASHAR', label: 'Ashar' },
  { key: 'MAGHRIB', label: 'Magrib' },
  { key: 'ISYA', label: 'Isya' },
]

const WAJIB_ORDER: readonly WajibPrayerKey[] = [
  'SUBUH',
  'DZUHUR',
  'ASHAR',
  'MAGHRIB',
  'ISYA',
]

const FALLBACK_WAJIB_TIMES: Record<WajibPrayerKey, string> = {
  SUBUH: '04:20',
  DZUHUR: '11:45',
  ASHAR: '15:10',
  MAGHRIB: '17:55',
  ISYA: '19:08',
}

// Guaranteed safe minute windows that round-trip cleanly through detectPrayerType()
const SAFE_WINDOWS: Record<
  WajibPrayerKey | "SHALAT JUM'AT",
  { min: number; max: number; offsetMin: number }
> = {
  SUBUH: { min: 4 * 60 + 20, max: 5 * 60 + 45, offsetMin: 15 },
  DZUHUR: { min: 11 * 60 + 30, max: 14 * 60 + 30, offsetMin: 15 },
  "SHALAT JUM'AT": { min: 11 * 60 + 45, max: 13 * 60 + 15, offsetMin: 25 },
  ASHAR: { min: 15 * 60, max: 17 * 60 + 20, offsetMin: 15 },
  MAGHRIB: { min: 17 * 60 + 50, max: 18 * 60 + 45, offsetMin: 10 },
  ISYA: { min: 19 * 60 + 5, max: 22 * 60 + 30, offsetMin: 15 },
}

const SHORT_DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const

const DOCS_TAB_FOR_WAJIB: Record<WajibPrayerKey, string> = {
  SUBUH: 'SUBUH',
  DZUHUR: 'DHUHUR&JUMAT',
  ASHAR: 'ASHAR',
  MAGHRIB: 'MAGRIB',
  ISYA: 'ISYA',
}

const SHORT_LABEL_FOR_WAJIB: Record<WajibPrayerKey, string> = {
  SUBUH: 'Subuh',
  DZUHUR: 'Dhuhur',
  ASHAR: 'Ashar',
  MAGHRIB: 'Magrib',
  ISYA: 'Isya',
}

function parseHHMMToMinutes(hhmm?: string): number | null {
  if (!hhmm) return null
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (Number.isNaN(h) || Number.isNaN(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null
  }
  return h * 60 + min
}

function formatMinutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)))
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`
}

function parseYmdLocal(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim())
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const dt = new Date(y, mo - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) {
    return null
  }
  return dt
}

function getScheduledStartMinutes(
  key: WajibPrayerKey,
  dailyTimes?: DailyPrayerTimes | null
): number {
  const raw = dailyTimes?.[key] || FALLBACK_WAJIB_TIMES[key]
  return parseHHMMToMinutes(raw) ?? parseHHMMToMinutes(FALLBACK_WAJIB_TIMES[key]) ?? 0
}

/**
 * Resolves the recurring journal tracking start date: 6 November of the active cycle.
 * Nov 6 – Dec 31 -> YYYY-11-06; Jan 1 – Nov 5 -> (YYYY-1)-11-06.
 */
export function resolveMissingStartDate(now: Date): string {
  const year = now.getFullYear()
  const month = now.getMonth() // 0-indexed (10 = November)
  const day = now.getDate()
  const startYear = month > 10 || (month === 10 && day >= 6) ? year : year - 1
  return `${startYear}-11-06`
}

/**
 * Generates a realistic HH:MM time for a prayer slot that always falls cleanly inside
 * detectPrayerType()'s window (and never exceeds wall-clock time on today's date).
 */
export function suggestPrayerTime(
  prayer: WajibPrayerKey | "SHALAT JUM'AT",
  dailyTimes?: DailyPrayerTimes | null,
  options?: { isToday?: boolean; now?: Date }
): string {
  const canonical: WajibPrayerKey = prayer === "SHALAT JUM'AT" ? 'DZUHUR' : prayer
  const win = SAFE_WINDOWS[prayer]
  const baseMin = getScheduledStartMinutes(canonical, dailyTimes)
  let targetMin = Math.max(win.min, Math.min(win.max, baseMin + win.offsetMin))

  if (options?.isToday && options.now) {
    const nowMin = options.now.getHours() * 60 + options.now.getMinutes()
    if (nowMin < targetMin) {
      targetMin = Math.max(win.min, Math.min(win.max, nowMin))
    }
  }

  return formatMinutesToHHMM(targetMin)
}

/**
 * Determines which of the 5 Wajib prayer windows is currently active at `now`.
 */
export function getCurrentActiveWajibPrayer(
  now: Date,
  dailyTimes?: DailyPrayerTimes | null
): WajibPrayerKey {
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const subuh = getScheduledStartMinutes('SUBUH', dailyTimes)
  const dzuhur = getScheduledStartMinutes('DZUHUR', dailyTimes)
  const ashar = getScheduledStartMinutes('ASHAR', dailyTimes)
  const maghrib = getScheduledStartMinutes('MAGHRIB', dailyTimes)
  const isya = getScheduledStartMinutes('ISYA', dailyTimes)

  if (nowMin >= isya || nowMin < subuh) return 'ISYA'
  if (nowMin >= maghrib) return 'MAGHRIB'
  if (nowMin >= ashar) return 'ASHAR'
  if (nowMin >= dzuhur) return 'DZUHUR'
  return 'SUBUH'
}

export function computeMissingPrayerSlots(params: {
  history: PrayerHistoryMap
  now: Date
  dailyTimes?: DailyPrayerTimes | null
  startDate?: string
  order?: 'newest' | 'oldest'
}): MissingPrayerSlot[] {
  const { history, now, dailyTimes, order = 'newest' } = params
  const todayYmd = formatDateInput(now)
  const startYmd = params.startDate || resolveMissingStartDate(now)
  const startDt = parseYmdLocal(startYmd)
  const endDt = parseYmdLocal(todayYmd)
  if (!startDt || !endDt || startDt.getTime() > endDt.getTime()) return []

  const nowMin = now.getHours() * 60 + now.getMinutes()
  const slots: MissingPrayerSlot[] = []

  const cursor = new Date(startDt.getTime())
  let guardDays = 0
  while (cursor.getTime() <= endDt.getTime() && guardDays < 400) {
    guardDays += 1
    const ymd = formatDateInput(cursor)
    const isToday = ymd === todayYmd
    const isFriday = cursor.getDay() === 5
    const shortDateLabel = `${SHORT_DAYS[cursor.getDay()]}, ${pad2(cursor.getDate())} ${SHORT_MONTHS[cursor.getMonth()]}`

    for (const canonical of WAJIB_ORDER) {
      const prayer: WajibPrayerKey | "SHALAT JUM'AT" =
        canonical === 'DZUHUR' && isFriday ? "SHALAT JUM'AT" : canonical

      // On today's date, only include prayers whose adzan time has already entered
      if (isToday) {
        const startMin = getScheduledStartMinutes(canonical, dailyTimes)
        if (nowMin < startMin) continue
      }

      if (isPrayerRecorded(history, ymd, prayer)) continue

      slots.push({
        id: `${ymd}|${canonical}`,
        tanggal: ymd,
        canonicalPrayer: canonical,
        prayer,
        label: prayer === "SHALAT JUM'AT" ? "Jum'at" : SHORT_LABEL_FOR_WAJIB[canonical],
        docsTab: DOCS_TAB_FOR_WAJIB[canonical],
        suggestedTime: suggestPrayerTime(prayer, dailyTimes, { isToday, now }),
        shortDateLabel,
        isToday,
      })
    }

    cursor.setDate(cursor.getDate() + 1)
  }

  return order === 'newest' ? slots.reverse() : slots
}

export function countMissingByPrayer(
  slots: MissingPrayerSlot[]
): Record<MissingPrayerFilter, number> {
  const counts: Record<MissingPrayerFilter, number> = {
    ALL: slots.length,
    SUBUH: 0,
    DZUHUR: 0,
    ASHAR: 0,
    MAGHRIB: 0,
    ISYA: 0,
  }
  for (const slot of slots) {
    counts[slot.canonicalPrayer] += 1
  }
  return counts
}

export function resolveDefaultMissingFilter(
  now: Date,
  dailyTimes: DailyPrayerTimes | null | undefined,
  slots: MissingPrayerSlot[]
): MissingPrayerFilter {
  const active = getCurrentActiveWajibPrayer(now, dailyTimes)
  if (slots.some((s) => s.canonicalPrayer === active)) {
    return active
  }
  return 'ALL'
}
