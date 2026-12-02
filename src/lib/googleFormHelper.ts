import type { FormEntryMapping, PrayerType, StudentProfile } from '../types/ibadah'

export const GOOGLE_FORM_BASE_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSefdAuxWBkJlyw6CN1jE0PHzDiXLge92vNKJy3xjHLGSxH4qw/viewform'

export interface IbadahSubmissionPayload {
  profile: StudentProfile
  tanggal: string // YYYY-MM-DD
  waktu: string // HH:mm
  jenisIbadah: PrayerType
}

/**
 * Builds a Google Form URL, adding pre-filled parameters for every mapped entry ID.
 */
export function buildGoogleFormUrl(
  payload: IbadahSubmissionPayload,
  mapping: FormEntryMapping
): string {
  const url = new URL(GOOGLE_FORM_BASE_URL)
  url.searchParams.set('usp', 'pp_url')

  const entries: Array<[string, string]> = [
    [mapping.namaSiswa, payload.profile.namaSiswa.trim()],
    [mapping.kelas, payload.profile.kelas],
    [mapping.jenisKelamin, payload.profile.jenisKelamin],
    [mapping.hariTanggal, payload.tanggal],
    [mapping.waktuIbadah, payload.waktu],
    [mapping.jenisIbadah, payload.jenisIbadah],
  ]

  let hasMapped = false
  for (const [entryKey, value] of entries) {
    const cleanKey = entryKey.trim()
    if (cleanKey.startsWith('entry.') && value) {
      url.searchParams.set(cleanKey, value)
      hasMapped = true
    }
  }

  return hasMapped ? url.toString() : GOOGLE_FORM_BASE_URL
}

/**
 * Extracts `entry.xxxxxx` keys from a Google Form pre-filled URL in field order.
 */
export function extractEntryIdsFromUrl(rawUrl: string): string[] {
  try {
    const parsed = new URL(rawUrl.trim())
    const keys: string[] = []
    parsed.searchParams.forEach((_, key) => {
      if (key.startsWith('entry.') && !keys.includes(key)) {
        keys.push(key)
      }
    })
    return keys
  } catch {
    return []
  }
}

export function formatSubmissionSummary(payload: IbadahSubmissionPayload): string {
  return [
    `Nama Siswa: ${payload.profile.namaSiswa || '-'}`,
    `Kelas: ${payload.profile.kelas || '-'}`,
    `Jenis Kelamin: ${payload.profile.jenisKelamin || '-'}`,
    `Hari/Tanggal: ${payload.tanggal}`,
    `Waktu Ibadah: ${payload.waktu}`,
    `Jenis Ibadah: ${payload.jenisIbadah}`,
  ].join('\n')
}
