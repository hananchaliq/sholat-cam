import { describe, expect, it } from 'vitest'
import {
  buildBatchItemFromPhoto,
  markDuplicatePrayers,
  type BatchPhotoItem,
} from './batchAnalyzer'
import type { ProcessedPhoto } from '../types/ibadah'

function makePhoto(date: Date): ProcessedPhoto {
  return {
    blob: new Blob(['x'], { type: 'image/jpeg' }),
    dataUrl: 'data:image/jpeg;base64,eA==',
    fileName: 'test.jpg',
    sizeBytes: 120000,
    width: 800,
    height: 1000,
    capturedAt: date,
    source: 'gallery',
    location: null,
    hasWatermark: false,
  }
}

describe('markDuplicatePrayers', () => {
  it('flags second photo of same prayer on the same date as duplicate', () => {
    const items: BatchPhotoItem[] = [
      buildBatchItemFromPhoto('1', makePhoto(new Date(2026, 11, 2, 15, 20)), true),
      buildBatchItemFromPhoto('2', makePhoto(new Date(2026, 11, 2, 15, 35)), true),
      buildBatchItemFromPhoto('3', makePhoto(new Date(2026, 11, 2, 18, 10)), true),
    ]

    const result = markDuplicatePrayers(items)
    expect(result[0].isDuplicate).toBe(false)
    expect(result[0].duplicateCount).toBe(2)
    expect(result[1].isDuplicate).toBe(true)
    expect(result[1].duplicateCount).toBe(2)
    expect(result[2].isDuplicate).toBe(false)
    expect(result[2].duplicateCount).toBe(1)
  })

  it('flags photo as alreadySubmitted when prayer is recorded in history', () => {
    const items: BatchPhotoItem[] = [
      buildBatchItemFromPhoto('1', makePhoto(new Date(2026, 11, 2, 15, 20)), true),
      buildBatchItemFromPhoto('2', makePhoto(new Date(2026, 11, 2, 18, 10)), true),
    ]

    const result = markDuplicatePrayers(items, {
      '2026-12-02': {
        ASHAR: { sentAt: '2026-12-02T08:30:00Z', waktu: '15:20', source: 'auto' },
      },
    })

    expect(result[0].alreadySubmitted).toBe(true)
    expect(result[1].alreadySubmitted).toBe(false)
  })

  it('sorts batch items strictly chronologically oldest date first to newest last', () => {
    const items: BatchPhotoItem[] = [
      buildBatchItemFromPhoto('newest', makePhoto(new Date(2026, 11, 7, 11, 50)), true),
      buildBatchItemFromPhoto('oldest', makePhoto(new Date(2026, 10, 8, 4, 20)), true),
      buildBatchItemFromPhoto('middle', makePhoto(new Date(2026, 11, 2, 18, 5)), true),
    ]

    const result = markDuplicatePrayers(items)
    expect(result.map((r) => r.id)).toEqual(['oldest', 'middle', 'newest'])
  })

  it('uses AI suggestedCatatan when detected instead of defaulting everything to Berjamaah di Masjid', () => {
    const kosItem = buildBatchItemFromPhoto(
      'kos',
      makePhoto(new Date(2026, 11, 8, 12, 10)),
      true,
      {
        model: 'gemini-flash-lite-latest',
        result: {
          isPrayerPhoto: true,
          detectedDate: '2026-12-08',
          detectedTime: '12:10',
          jenisIbadah: 'DZUHUR',
          suggestedCatatan: 'Sholat di Kos',
          locationText: 'Kos Putra',
          reason: 'Sajadah di kamar kos',
        },
      }
    )
    expect(kosItem.catatan).toBe('Sholat di Kos')
    expect(kosItem.aiCatatanDetected).toBe(true)

    const workItem = buildBatchItemFromPhoto(
      'work',
      makePhoto(new Date(2026, 11, 8, 15, 20)),
      true,
      {
        model: 'gemini-flash-lite-latest',
        result: {
          isPrayerPhoto: true,
          detectedDate: '2026-12-08',
          detectedTime: '15:20',
          jenisIbadah: 'ASHAR',
          suggestedCatatan: 'Sholat di Tempat Kerja',
          locationText: 'Kantor PKL',
          reason: 'Sholat di ruang kerja',
        },
      }
    )
    expect(workItem.catatan).toBe('Sholat di Tempat Kerja')
    expect(workItem.aiCatatanDetected).toBe(true)

    const ngajiFallback = buildBatchItemFromPhoto(
      'ngaji',
      makePhoto(new Date(2026, 11, 8, 18, 30)),
      true,
      {
        model: 'gemini-flash-lite-latest',
        result: {
          isPrayerPhoto: true,
          detectedDate: '2026-12-08',
          detectedTime: '18:30',
          jenisIbadah: 'NGAJI BERSAMA',
          suggestedCatatan: null,
          locationText: null,
          reason: 'Membaca Al-Quran',
        },
      }
    )
    expect(ngajiFallback.catatan).toBe('Tadarus Al-Quran')
    expect(ngajiFallback.aiCatatanDetected).toBe(false)
  })
})
