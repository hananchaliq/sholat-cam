import { describe, expect, it } from 'vitest'
import {
  computeMissingPrayerSlots,
  countMissingByPrayer,
  getCurrentActiveWajibPrayer,
  resolveDefaultMissingFilter,
  resolveMissingStartDate,
  suggestPrayerTime,
} from './missingPrayers'
import { detectPrayerType } from './prayerDetector'
import type { DailyPrayerTimes } from './prayerSchedule'
import type { PrayerHistoryMap } from './historyService'

const SAMPLE_TIMES: DailyPrayerTimes = {
  TAHAJUD: '02:30',
  SUBUH: '04:20',
  DHUHA: '06:15',
  DZUHUR: '11:45',
  ASHAR: '15:10',
  MAGHRIB: '17:55',
  ISYA: '19:08',
  NGAJI_BERSAMA: '18:30',
  sourceLabel: 'Kemenag RI',
}

describe('missingPrayers', () => {
  it('resolves tracking start date to Nov 6 of the active academic cycle', () => {
    expect(resolveMissingStartDate(new Date(2026, 11, 8, 12, 10))).toBe('2026-11-06')
    expect(resolveMissingStartDate(new Date(2026, 10, 6, 6, 0))).toBe('2026-11-06')
    expect(resolveMissingStartDate(new Date(2027, 0, 15, 10, 0))).toBe('2026-11-06')
    expect(resolveMissingStartDate(new Date(2026, 10, 5, 20, 0))).toBe('2025-11-06')
  })

  it('generates realistic suggested times that detectPrayerType maps back to the exact prayer & tab', () => {
    const thursday = new Date(2026, 11, 3) // Thursday
    const friday = new Date(2026, 11, 4) // Friday

    const checkRoundTrip = (
      prayer: 'SUBUH' | 'DZUHUR' | "SHALAT JUM'AT" | 'ASHAR' | 'MAGHRIB' | 'ISYA',
      baseDate: Date
    ) => {
      const hhmm = suggestPrayerTime(prayer, SAMPLE_TIMES)
      const [h, m] = hhmm.split(':').map(Number)
      const dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), h, m)
      expect(detectPrayerType(dt).prayer).toBe(prayer)
    }

    checkRoundTrip('SUBUH', thursday)
    checkRoundTrip('DZUHUR', thursday)
    checkRoundTrip("SHALAT JUM'AT", friday)
    checkRoundTrip('ASHAR', thursday)
    checkRoundTrip('MAGHRIB', thursday)
    checkRoundTrip('ISYA', thursday)
  })

  it('excludes prayers on today whose scheduled time has not arrived yet, and respects Friday Jum\'at <-> Dzuhur equivalence', () => {
    // Tuesday, Dec 8, 2026 at 12:15 (Subuh & Dzuhur passed; Ashar/Maghrib/Isya not yet)
    const now = new Date(2026, 11, 8, 12, 15)
    const history: PrayerHistoryMap = {
      '2026-12-04': {
        // Friday logged under canonical DZUHUR in Docs -> satisfies SHALAT JUM'AT!
        DZUHUR: { sentAt: '2026-12-04', waktu: '12:15', source: 'auto' },
        SUBUH: { sentAt: '2026-12-04', waktu: '04:35', source: 'auto' },
        ASHAR: { sentAt: '2026-12-04', waktu: '15:20', source: 'auto' },
        MAGHRIB: { sentAt: '2026-12-04', waktu: '18:05', source: 'auto' },
        ISYA: { sentAt: '2026-12-04', waktu: '19:20', source: 'auto' },
      },
      '2026-12-08': {
        SUBUH: { sentAt: '2026-12-08', waktu: '04:38', source: 'auto' },
      },
    }

    const slots = computeMissingPrayerSlots({
      history,
      now,
      dailyTimes: SAMPLE_TIMES,
      startDate: '2026-12-04',
    })

    // Dec 4: all 5 recorded -> 0 missing
    expect(slots.filter((s) => s.tanggal === '2026-12-04')).toHaveLength(0)

    // Dec 8 (today at 12:15): Subuh recorded, Dzuhur missing, Ashar/Maghrib/Isya not arrived yet -> 1 missing
    const todayMissing = slots.filter((s) => s.tanggal === '2026-12-08')
    expect(todayMissing).toHaveLength(1)
    expect(todayMissing[0].canonicalPrayer).toBe('DZUHUR')
    expect(todayMissing[0].isToday).toBe(true)

    // Dec 5, 6, 7 -> 3 full days * 5 = 15 missing + 1 today = 16 total
    expect(slots).toHaveLength(16)
  })

  it('marks Friday missing midday slot as SHALAT JUM\'AT mapped to DHUHUR&JUMAT tab', () => {
    const now = new Date(2026, 11, 5, 10, 0) // Saturday Dec 5
    const slots = computeMissingPrayerSlots({
      history: {},
      now,
      dailyTimes: SAMPLE_TIMES,
      startDate: '2026-12-04', // Friday Dec 4
    })

    const fridayMidday = slots.find(
      (s) => s.tanggal === '2026-12-04' && s.canonicalPrayer === 'DZUHUR'
    )
    expect(fridayMidday).toBeDefined()
    expect(fridayMidday?.prayer).toBe("SHALAT JUM'AT")
    expect(fridayMidday?.label).toBe("Jum'at")
    expect(fridayMidday?.docsTab).toBe('DHUHUR&JUMAT')
  })

  it('auto-focuses the active prayer window (e.g. entering Dzuhur) when missing slots exist, falling back to ALL when caught up', () => {
    const dhuhurNow = new Date(2026, 11, 8, 12, 10)
    expect(getCurrentActiveWajibPrayer(dhuhurNow, SAMPLE_TIMES)).toBe('DZUHUR')

    const slotsWithMissingDzuhur = computeMissingPrayerSlots({
      history: {},
      now: dhuhurNow,
      dailyTimes: SAMPLE_TIMES,
      startDate: '2026-12-07',
    })
    expect(resolveDefaultMissingFilter(dhuhurNow, SAMPLE_TIMES, slotsWithMissingDzuhur)).toBe(
      'DZUHUR'
    )

    const counts = countMissingByPrayer(slotsWithMissingDzuhur)
    expect(counts.DZUHUR).toBe(2) // Dec 7 & Dec 8
    expect(counts.SUBUH).toBe(2)
    expect(counts.ASHAR).toBe(1) // Only Dec 7
    expect(counts.ALL).toBe(7)

    // When all Dzuhur slots are already submitted, default filter falls back to ALL
    const historyAllDzuhurDone: PrayerHistoryMap = {
      '2026-12-07': { DZUHUR: { sentAt: '2026-12-07', waktu: '12:00', source: 'auto' } },
      '2026-12-08': { DZUHUR: { sentAt: '2026-12-08', waktu: '12:05', source: 'auto' } },
    }
    const slotsNoDzuhur = computeMissingPrayerSlots({
      history: historyAllDzuhurDone,
      now: dhuhurNow,
      dailyTimes: SAMPLE_TIMES,
      startDate: '2026-12-07',
    })
    expect(resolveDefaultMissingFilter(dhuhurNow, SAMPLE_TIMES, slotsNoDzuhur)).toBe('ALL')
  })

  it('clamps today suggested time so it never exceeds current wall-clock minute', () => {
    // 11:48 is 3 mins after Dhuhur adzan (11:45), before default +15m (12:00)
    const earlyDhuhur = new Date(2026, 11, 8, 11, 48)
    const suggested = suggestPrayerTime('DZUHUR', SAMPLE_TIMES, {
      isToday: true,
      now: earlyDhuhur,
    })
    expect(suggested).toBe('11:48')
  })
})
