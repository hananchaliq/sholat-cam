import { describe, expect, it } from 'vitest'
import {
  CATATAN_PRESETS,
  normalizeSuggestedCatatan,
} from '../api/analyze-photo'

describe('analyze-photo situation & catatan detection', () => {
  it('exposes all 6 canonical catatan presets including tempat kerja and kos', () => {
    expect(CATATAN_PRESETS).toEqual([
      'Berjamaah di Masjid',
      'Berjamaah di Mushola',
      'Sholat di Tempat Kerja',
      'Sholat di Kos',
      'Munfarid di Rumah',
      'Tadarus Al-Quran',
    ])
  })

  it('normalizes exact and synonymous AI catatan phrases cleanly', () => {
    expect(normalizeSuggestedCatatan('Sholat di Tempat Kerja')).toBe(
      'Sholat di Tempat Kerja'
    )
    expect(normalizeSuggestedCatatan('sholat ditempat kerja / kantor')).toBe(
      'Sholat di Tempat Kerja'
    )
    expect(normalizeSuggestedCatatan('sholat di kamar kost')).toBe(
      'Sholat di Kos'
    )
    expect(normalizeSuggestedCatatan('Berjamaah di Musholla kantor')).toBe(
      'Berjamaah di Mushola'
    )
    expect(normalizeSuggestedCatatan('Sholat munfarid di rumah')).toBe(
      'Munfarid di Rumah'
    )
    expect(normalizeSuggestedCatatan('Membaca Al-Quran bersama')).toBe(
      'Tadarus Al-Quran'
    )
    expect(normalizeSuggestedCatatan('Berjamaah di Masjid')).toBe(
      'Berjamaah di Masjid'
    )
  })

  it('infers situation from watermark locationText when rawCatatan is null', () => {
    expect(
      normalizeSuggestedCatatan(null, 'DZUHUR', 'Kost Putra Melati, Sleman')
    ).toBe('Sholat di Kos')
    expect(
      normalizeSuggestedCatatan(null, 'ASHAR', 'PT Nusantara Digital Office, Jakarta')
    ).toBe('Sholat di Tempat Kerja')
    expect(
      normalizeSuggestedCatatan(null, 'MAGHRIB', 'Mushola Al-Ikhlas, Ende')
    ).toBe('Berjamaah di Mushola')
    expect(
      normalizeSuggestedCatatan(null, 'SUBUH', 'Masjid Agung Al-Falah')
    ).toBe('Berjamaah di Masjid')
  })

  it('defaults NGAJI BERSAMA to Tadarus Al-Quran when rawCatatan is absent', () => {
    expect(normalizeSuggestedCatatan(null, 'NGAJI BERSAMA', null)).toBe(
      'Tadarus Al-Quran'
    )
  })

  it('returns null instead of blindly defaulting to Berjamaah di Masjid when situation is unknown', () => {
    expect(
      normalizeSuggestedCatatan(null, 'DZUHUR', 'Jl. Merdeka No. 12, Yogyakarta')
    ).toBeNull()
    expect(normalizeSuggestedCatatan('', 'ISYA', null)).toBeNull()
  })

  it('does not misclassify Indonesian street/landmark substrings in locationText', () => {
    expect(
      normalizeSuggestedCatatan(null, 'DZUHUR', 'Perumahan Griya Asri, Ende')
    ).toBeNull()
    expect(
      normalizeSuggestedCatatan(null, 'ASHAR', 'Jl. Protokol Utama No. 5')
    ).toBeNull()
    expect(
      normalizeSuggestedCatatan(null, 'MAGHRIB', 'Rumah Sakit Umum Daerah Ende')
    ).toBeNull()
    expect(
      normalizeSuggestedCatatan(null, 'ISYA', 'Rumah Makan Padang Sederhana')
    ).toBeNull()
    expect(
      normalizeSuggestedCatatan(null, 'SUBUH', 'Jl. Pekerjaan Umum No. 8')
    ).toBeNull()
  })
})
