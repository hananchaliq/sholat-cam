import type { PrayerType } from '../types/ibadah'

export const CATATAN_PRESETS = [
  'Berjamaah di Masjid',
  'Berjamaah di Mushola',
  'Sholat di Tempat Kerja',
  'Sholat di Kos',
  'Munfarid di Rumah',
  'Tadarus Al-Quran',
] as const

export type CatatanPreset = (typeof CATATAN_PRESETS)[number]

export function resolveInitialCatatan(
  suggestedCatatan: string | null | undefined,
  jenisIbadah: PrayerType
): { catatan: string; fromAi: boolean } {
  const clean = suggestedCatatan?.trim()
  if (clean) return { catatan: clean, fromAi: true }
  if (jenisIbadah === 'NGAJI BERSAMA') {
    return { catatan: 'Tadarus Al-Quran', fromAi: false }
  }
  return { catatan: 'Berjamaah di Masjid', fromAi: false }
}
