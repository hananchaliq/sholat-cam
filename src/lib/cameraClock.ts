import { pad2 } from './prayerDetector'

export interface CameraClockState {
  /** Default true: follows the device/iPhone clock in real time */
  syncToPhone: boolean
  /** Offset in ms added to wall-clock `now` while syncToPhone is false */
  offsetMs: number
}

export const DEFAULT_CAMERA_CLOCK: CameraClockState = {
  syncToPhone: true,
  offsetMs: 0,
}

export function getEffectiveCameraTime(
  now: Date,
  state: CameraClockState
): Date {
  if (state.syncToPhone) return new Date(now.getTime())
  return new Date(now.getTime() + state.offsetMs)
}

export function setSyncToPhone(
  _state: CameraClockState,
  syncToPhone: boolean
): CameraClockState {
  if (syncToPhone) {
    return { syncToPhone: true, offsetMs: 0 }
  }
  return { syncToPhone: false, offsetMs: 0 }
}

export function applyCustomDate(
  now: Date,
  state: CameraClockState,
  dateStr: string
): CameraClockState {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) return state

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return state
  }

  const current = getEffectiveCameraTime(now, state)
  const target = new Date(
    year,
    month - 1,
    day,
    current.getHours(),
    current.getMinutes(),
    current.getSeconds(),
    0
  )

  // Guard against calendar rollover such as 2026-02-31 -> March 3
  if (
    target.getFullYear() !== year ||
    target.getMonth() !== month - 1 ||
    target.getDate() !== day
  ) {
    return state
  }

  return {
    syncToPhone: false,
    offsetMs: target.getTime() - now.getTime(),
  }
}

export function applyCustomTime(
  now: Date,
  state: CameraClockState,
  timeStr: string
): CameraClockState {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim())
  if (!match) return state

  const hours = Number(match[1])
  const minutes = Number(match[2])
  const seconds = match[3] !== undefined ? Number(match[3]) : 0

  if (
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59 ||
    seconds < 0 ||
    seconds > 59
  ) {
    return state
  }

  const current = getEffectiveCameraTime(now, state)
  const target = new Date(
    current.getFullYear(),
    current.getMonth(),
    current.getDate(),
    hours,
    minutes,
    seconds,
    0
  )

  return {
    syncToPhone: false,
    offsetMs: target.getTime() - now.getTime(),
  }
}

export function nudgeCameraClock(
  state: CameraClockState,
  deltaMinutes: number
): CameraClockState {
  const baseOffset = state.syncToPhone ? 0 : state.offsetMs
  return {
    syncToPhone: false,
    offsetMs: baseOffset + deltaMinutes * 60_000,
  }
}

export function formatClockWithSeconds(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
}
