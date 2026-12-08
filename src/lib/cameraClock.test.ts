import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CAMERA_CLOCK,
  applyCustomDate,
  applyCustomTime,
  formatClockWithSeconds,
  getEffectiveCameraTime,
  nudgeCameraClock,
  setSyncToPhone,
} from './cameraClock'

describe('cameraClock', () => {
  it('defaults to syncing with the phone clock in real time', () => {
    expect(DEFAULT_CAMERA_CLOCK.syncToPhone).toBe(true)
    expect(DEFAULT_CAMERA_CLOCK.offsetMs).toBe(0)

    const now = new Date(2026, 11, 8, 8, 45, 12)
    const effective = getEffectiveCameraTime(now, DEFAULT_CAMERA_CLOCK)
    expect(effective.getTime()).toBe(now.getTime())
  })

  it('keeps custom time ticking forward in real time from the configured offset', () => {
    const startNow = new Date(2026, 11, 8, 8, 45, 50)
    const afterSet = applyCustomTime(startNow, DEFAULT_CAMERA_CLOCK, '12:15')

    expect(afterSet.syncToPhone).toBe(false)
    const atZero = getEffectiveCameraTime(startNow, afterSet)
    expect(formatClockWithSeconds(atZero)).toBe('12:15:00')

    // 75 seconds later in real wall-clock time -> custom clock advances to 12:16:15
    const laterNow = new Date(startNow.getTime() + 75_000)
    const atLater = getEffectiveCameraTime(laterNow, afterSet)
    expect(formatClockWithSeconds(atLater)).toBe('12:16:15')
  })

  it('applies custom date while preserving the active custom time', () => {
    const now = new Date(2026, 11, 8, 9, 10, 30)
    const withTime = applyCustomTime(now, DEFAULT_CAMERA_CLOCK, '15:22')
    const withDate = applyCustomDate(now, withTime, '2026-12-05')

    const effective = getEffectiveCameraTime(now, withDate)
    expect(effective.getFullYear()).toBe(2026)
    expect(effective.getMonth()).toBe(11)
    expect(effective.getDate()).toBe(5)
    expect(effective.getHours()).toBe(15)
    expect(effective.getMinutes()).toBe(22)
    expect(effective.getSeconds()).toBe(0)
  })

  it('ignores invalid date or time inputs safely without mutating state', () => {
    const now = new Date(2026, 11, 8, 9, 10, 30)
    const initial = { syncToPhone: false, offsetMs: 60_000 }

    expect(applyCustomDate(now, initial, 'not-a-date')).toEqual(initial)
    expect(applyCustomDate(now, initial, '2026-02-31')).toEqual(initial)
    expect(applyCustomDate(now, initial, '2026-02-29')).toEqual(initial)
    expect(applyCustomDate(now, initial, '0202-12-08')).toEqual(initial)
    expect(applyCustomTime(now, initial, '25:99')).toEqual(initial)
    expect(applyCustomTime(now, initial, '')).toEqual(initial)
  })

  it('handles leap-year dates and midnight rollover cleanly', () => {
    const now = new Date(2026, 11, 8, 10, 0, 0)
    const leap = applyCustomDate(now, DEFAULT_CAMERA_CLOCK, '2024-02-29')
    const leapDate = getEffectiveCameraTime(now, leap)
    expect(leapDate.getFullYear()).toBe(2024)
    expect(leapDate.getMonth()).toBe(1)
    expect(leapDate.getDate()).toBe(29)

    const nearMidnight = applyCustomTime(now, DEFAULT_CAMERA_CLOCK, '23:59:50')
    const afterMidnightNow = new Date(now.getTime() + 20_000)
    const rolled = getEffectiveCameraTime(afterMidnightNow, nearMidnight)
    expect(rolled.getDate()).toBe(9)
    expect(formatClockWithSeconds(rolled)).toBe('00:00:10')
  })

  it('nudges clock forward and backward in minutes and switches to manual mode', () => {
    const now = new Date(2026, 11, 8, 12, 0, 15)
    const minusFive = nudgeCameraClock(DEFAULT_CAMERA_CLOCK, -5)
    expect(minusFive.syncToPhone).toBe(false)
    expect(formatClockWithSeconds(getEffectiveCameraTime(now, minusFive))).toBe(
      '11:55:15'
    )

    const plusOne = nudgeCameraClock(minusFive, 1)
    expect(formatClockWithSeconds(getEffectiveCameraTime(now, plusOne))).toBe(
      '11:56:15'
    )
  })

  it('resets offset to 0 when re-enabling syncToPhone', () => {
    const custom = { syncToPhone: false, offsetMs: -3_600_000 }
    const synced = setSyncToPhone(custom, true)
    expect(synced).toEqual({ syncToPhone: true, offsetMs: 0 })

    const turnedOff = setSyncToPhone(synced, false)
    expect(turnedOff).toEqual({ syncToPhone: false, offsetMs: 0 })
  })
})
