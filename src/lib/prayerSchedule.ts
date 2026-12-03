import type { PrayerType } from '../types/ibadah'

export interface DailyPrayerTimes {
  SUBUH: string
  DHUHA: string
  DZUHUR: string
  ASHAR: string
  MAGHRIB: string
  ISYA: string
  TAHAJUD: string
  NGAJI_BERSAMA: string
  sourceLabel: string
}

const DEFAULT_TIMES: DailyPrayerTimes = {
  TAHAJUD: '02:30',
  SUBUH: '04:20',
  DHUHA: '06:15',
  DZUHUR: '11:45',
  ASHAR: '15:10',
  MAGHRIB: '17:55',
  ISYA: '19:08',
  NGAJI_BERSAMA: '18:30',
  sourceLabel: 'Estimasi WIB',
}

function cleanTime(raw?: string): string {
  if (!raw) return ''
  const match = raw.match(/\d{2}:\d{2}/)
  return match ? match[0] : ''
}

function addMinutes(hhmm: string, delta: number): string {
  const [h, m] = hhmm.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm
  const total = (h * 60 + m + delta + 1440) % 1440
  const nh = String(Math.floor(total / 60)).padStart(2, '0')
  const nm = String(total % 60).padStart(2, '0')
  return `${nh}:${nm}`
}

/**
 * Fetches daily prayer times from Aladhan API (Method 20 = Kemenag RI).
 * Falls back gracefully to default Indonesia schedule when offline.
 */
export async function fetchDailyPrayerTimes(
  tanggal: string, // YYYY-MM-DD
  coords?: { latitude: number; longitude: number } | null
): Promise<DailyPrayerTimes> {
  const [yyyy, mm, dd] = tanggal.split('-')
  const dateParam = dd && mm && yyyy ? `${dd}-${mm}-${yyyy}` : ''
  const lat = coords?.latitude ?? -7.766445
  const lng = coords?.longitude ?? 110.4187

  try {
    const url = `https://api.aladhan.com/v1/timings/${dateParam}?latitude=${encodeURIComponent(
      lat
    )}&longitude=${encodeURIComponent(lng)}&method=20`
    const res = await fetch(url)
    if (!res.ok) return DEFAULT_TIMES

    const json = await res.json()
    const t = json?.data?.timings
    if (!t) return DEFAULT_TIMES

    const sunrise = cleanTime(t.Sunrise) || '05:45'
    const dhuha = addMinutes(sunrise, 20)

    return {
      TAHAJUD: cleanTime(t.Lastthird) || DEFAULT_TIMES.TAHAJUD,
      SUBUH: cleanTime(t.Fajr) || DEFAULT_TIMES.SUBUH,
      DHUHA: dhuha,
      DZUHUR: cleanTime(t.Dhuhr) || DEFAULT_TIMES.DZUHUR,
      ASHAR: cleanTime(t.Asr) || DEFAULT_TIMES.ASHAR,
      MAGHRIB: cleanTime(t.Maghrib) || DEFAULT_TIMES.MAGHRIB,
      ISYA: cleanTime(t.Isha) || DEFAULT_TIMES.ISYA,
      NGAJI_BERSAMA: addMinutes(cleanTime(t.Maghrib) || DEFAULT_TIMES.MAGHRIB, 20),
      sourceLabel: coords ? 'Kemenag RI · GPS' : 'Kemenag RI',
    }
  } catch {
    return DEFAULT_TIMES
  }
}

export function getScheduledPrayersForDate(tanggal: string): Array<{
  prayer: PrayerType
  label: string
  timeKey: keyof DailyPrayerTimes
  isWajib: boolean
}> {
  const [y, m, d] = tanggal.split('-').map(Number)
  const dateObj = new Date(y || 2026, (m || 1) - 1, d || 1)
  const isFriday = dateObj.getDay() === 5

  return [
    { prayer: 'SUBUH', label: 'Subuh', timeKey: 'SUBUH', isWajib: true },
    { prayer: 'DHUHA', label: 'Dhuha', timeKey: 'DHUHA', isWajib: false },
    isFriday
      ? { prayer: "SHALAT JUM'AT", label: "Shalat Jum'at", timeKey: 'DZUHUR', isWajib: true }
      : { prayer: 'DZUHUR', label: 'Dzuhur', timeKey: 'DZUHUR', isWajib: true },
    { prayer: 'ASHAR', label: 'Ashar', timeKey: 'ASHAR', isWajib: true },
    { prayer: 'MAGHRIB', label: 'Maghrib', timeKey: 'MAGHRIB', isWajib: true },
    { prayer: 'NGAJI BERSAMA', label: 'Ngaji Bersama', timeKey: 'NGAJI_BERSAMA', isWajib: false },
    { prayer: 'ISYA', label: 'Isya', timeKey: 'ISYA', isWajib: true },
    { prayer: 'TAHAJUD', label: 'Tahajud', timeKey: 'TAHAJUD', isWajib: false },
  ]
}
