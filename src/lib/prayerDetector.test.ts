import { describe, expect, it } from 'vitest'
import {
  detectPrayerType,
  formatDateInput,
  formatTimeInput,
  formatWatermarkTimestamp,
} from './prayerDetector'

describe('detectPrayerType', () => {
  it('detects SUBUH at 04:45', () => {
    const res = detectPrayerType(new Date(2026, 11, 2, 4, 45))
    expect(res.prayer).toBe('SUBUH')
  })

  it('detects DHUHA at 08:30', () => {
    const res = detectPrayerType(new Date(2026, 11, 2, 8, 30))
    expect(res.prayer).toBe('DHUHA')
  })

  it('detects DZUHUR on Wednesday at 12:40', () => {
    const res = detectPrayerType(new Date(2026, 11, 2, 12, 40))
    expect(res.prayer).toBe('DZUHUR')
  })

  it("detects SHALAT JUM'AT on Friday at 12:15", () => {
    const res = detectPrayerType(new Date(2026, 11, 4, 12, 15))
    expect(res.prayer).toBe("SHALAT JUM'AT")
  })

  it('detects ASHAR at 15:30', () => {
    const res = detectPrayerType(new Date(2026, 11, 2, 15, 30))
    expect(res.prayer).toBe('ASHAR')
  })

  it('detects MAGHRIB at 18:05', () => {
    const res = detectPrayerType(new Date(2026, 11, 2, 18, 5))
    expect(res.prayer).toBe('MAGHRIB')
  })

  it('detects ISYA at 19:30 and 00:15', () => {
    expect(detectPrayerType(new Date(2026, 11, 2, 19, 30)).prayer).toBe('ISYA')
    expect(detectPrayerType(new Date(2026, 11, 2, 0, 15)).prayer).toBe('ISYA')
  })

  it('detects TAHAJUD at 02:30', () => {
    expect(detectPrayerType(new Date(2026, 11, 2, 2, 30)).prayer).toBe('TAHAJUD')
  })
})

describe('date/time formatting', () => {
  it('formats date and time inputs correctly', () => {
    const d = new Date(2026, 11, 2, 12, 40)
    expect(formatDateInput(d)).toBe('2026-12-02')
    expect(formatTimeInput(d)).toBe('12:40')
    expect(formatWatermarkTimestamp(d)).toContain('Rabu, 02/12/2026 12:40 GMT')
  })
})
