import { describe, expect, it } from 'vitest'
import {
  buildGoogleFormUrl,
  extractEntryIdsFromUrl,
  GOOGLE_FORM_BASE_URL,
} from './googleFormHelper'
import type { FormEntryMapping, StudentProfile } from '../types/ibadah'

const sampleProfile: StudentProfile = {
  namaSiswa: 'Hanan Chaliq',
  kelas: 'XII PPLG 1',
  jenisKelamin: 'LAKI-LAKI',
  customNote: 'Captured by GPS Map Camera',
}

describe('buildGoogleFormUrl', () => {
  it('returns base URL when no entry IDs are mapped', () => {
    const emptyMap: FormEntryMapping = {
      namaSiswa: '',
      kelas: '',
      jenisKelamin: '',
      hariTanggal: '',
      waktuIbadah: '',
      jenisIbadah: '',
    }

    const url = buildGoogleFormUrl(
      {
        profile: sampleProfile,
        tanggal: '2026-12-02',
        waktu: '12:40',
        jenisIbadah: 'DZUHUR',
      },
      emptyMap
    )

    expect(url).toBe(GOOGLE_FORM_BASE_URL)
  })

  it('appends pre-filled entry parameters when mapped', () => {
    const map: FormEntryMapping = {
      namaSiswa: 'entry.101',
      kelas: 'entry.102',
      jenisKelamin: 'entry.103',
      hariTanggal: 'entry.104',
      waktuIbadah: 'entry.105',
      jenisIbadah: 'entry.106',
    }

    const url = buildGoogleFormUrl(
      {
        profile: sampleProfile,
        tanggal: '2026-12-02',
        waktu: '12:40',
        jenisIbadah: 'DZUHUR',
      },
      map
    )

    const parsed = new URL(url)
    expect(parsed.searchParams.get('usp')).toBe('pp_url')
    expect(parsed.searchParams.get('entry.101')).toBe('Hanan Chaliq')
    expect(parsed.searchParams.get('entry.104')).toBe('2026-12-02')
    expect(parsed.searchParams.get('entry.106')).toBe('DZUHUR')
  })
})

describe('extractEntryIdsFromUrl', () => {
  it('extracts unique entry keys in order', () => {
    const keys = extractEntryIdsFromUrl(
      'https://docs.google.com/forms/d/e/1FAIpQLTest/viewform?usp=pp_url&entry.11=A&entry.22=B&entry.33=C'
    )
    expect(keys).toEqual(['entry.11', 'entry.22', 'entry.33'])
  })

  it('returns empty array for invalid URL', () => {
    expect(extractEntryIdsFromUrl('not-a-url')).toEqual([])
  })
})
