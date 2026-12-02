import type { PrayerType } from '../types/ibadah'

const HARI_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const

export interface PrayerDetectionResult {
  prayer: PrayerType
  reason: string
}

/**
 * Detects the most likely prayer/ibadah type based on local wall-clock time and day of week.
 */
export function detectPrayerType(date: Date): PrayerDetectionResult {
  const minutes = date.getHours() * 60 + date.getMinutes()
  const isFriday = date.getDay() === 5

  if (minutes >= 60 && minutes < 255) {
    return { prayer: 'TAHAJUD', reason: 'Rentang waktu 01:00 – 04:14' }
  }
  if (minutes >= 255 && minutes < 360) {
    return { prayer: 'SUBUH', reason: 'Rentang waktu 04:15 – 05:59' }
  }
  if (minutes >= 360 && minutes < 675) {
    return { prayer: 'DHUHA', reason: 'Rentang waktu 06:00 – 11:14' }
  }
  if (minutes >= 675 && minutes < 890) {
    if (isFriday && minutes >= 690 && minutes <= 810) {
      return {
        prayer: "SHALAT JUM'AT",
        reason: 'Hari Jumat rentang 11:30 – 13:30',
      }
    }
    return { prayer: 'DZUHUR', reason: 'Rentang waktu 11:15 – 14:49' }
  }
  if (minutes >= 890 && minutes < 1065) {
    return { prayer: 'ASHAR', reason: 'Rentang waktu 14:50 – 17:44' }
  }
  if (minutes >= 1065 && minutes < 1140) {
    return { prayer: 'MAGHRIB', reason: 'Rentang waktu 17:45 – 18:59' }
  }
  return { prayer: 'ISYA', reason: 'Rentang waktu 19:00 – 00:59' }
}

export function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatDateInput(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function formatTimeInput(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export function formatGmtOffset(date: Date): string {
  const offsetMinutes = -date.getTimezoneOffset()
  const sign = offsetMinutes >= 0 ? '+' : '-'
  const abs = Math.abs(offsetMinutes)
  const hours = pad2(Math.floor(abs / 60))
  const mins = pad2(abs % 60)
  return `GMT${sign}${hours}.${mins}`
}

/**
 * Formats timestamp like "Rabu, 02/12/2026 12:40 GMT+07.00" to match GPS Map Camera.
 */
export function formatWatermarkTimestamp(date: Date): string {
  const hari = HARI_ID[date.getDay()]
  const tanggal = `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}`
  const waktu = formatTimeInput(date)
  return `${hari}, ${tanggal} ${waktu} ${formatGmtOffset(date)}`
}
