import { useRef, useState } from 'react'
import { motion } from 'motion/react'
import {
  ImagePlus,
  Sparkles,
  AlertCircle,
  Filter,
  CheckCircle2,
  Trash2,
  Send,
} from 'lucide-react'
import type { LocationInfo, ProcessedPhoto } from '../types/ibadah'
import { readPhotoExif } from '../lib/exifReader'
import { reverseGeocode } from '../lib/locationService'
import {
  compressCanvasToMaxBytes,
  loadImageFromFile,
} from '../lib/imageCompressor'
import { renderPhotoWithWatermark } from '../lib/watermarkRenderer'
import {
  analyzePhotoWithAi,
  buildBatchItemFromPhoto,
  markDuplicatePrayers,
  type BatchPhotoItem,
} from '../lib/batchAnalyzer'
import { motionTokens, springs } from '../lib/motionTokens'

interface GalleryPickerProps {
  note: string
  batchItems: BatchPhotoItem[]
  onUpdateBatch: (items: BatchPhotoItem[]) => void
  onSelectForSubmit: (item: BatchPhotoItem) => void
}

export function GalleryPicker({
  note,
  batchItems,
  onUpdateBatch,
  onSelectForSubmit,
}: GalleryPickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [applyWatermark, setApplyWatermark] = useState(false)
  const [useAi, setUseAi] = useState(true)
  const [hideDuplicates, setHideDuplicates] = useState(true)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(
    null
  )
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const processSingleFile = async (
    file: File,
    idx: number
  ): Promise<BatchPhotoItem> => {
    const exif = await readPhotoExif(file)
    let location: LocationInfo | null = null

    if (exif.latitude !== null && exif.longitude !== null) {
      location = await reverseGeocode(exif.latitude, exif.longitude)
    }

    const img = await loadImageFromFile(file)
    let canvas: HTMLCanvasElement

    if (applyWatermark) {
      canvas = await renderPhotoWithWatermark(img, {
        location,
        capturedAt: exif.capturedAt,
        note: note || 'Captured by GPS Map Camera',
      })
    } else {
      canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas tidak tersedia')
      ctx.drawImage(img, 0, 0)
    }

    const compressed = await compressCanvasToMaxBytes(canvas)
    const processed: ProcessedPhoto = {
      ...compressed,
      fileName: `sholat_${exif.capturedAt.getTime()}_${idx}.jpg`,
      capturedAt: exif.capturedAt,
      source: 'gallery',
      location,
      hasWatermark: applyWatermark,
    }

    const aiResponse = useAi ? await analyzePhotoWithAi(processed.dataUrl) : null
    return buildBatchItemFromPhoto(
      `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      processed,
      exif.hasExifDate,
      aiResponse
    )
  }

  const handleFilesChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files ?? [])
    if (files.length === 0) return

    setErrorMsg(null)
    setProgress({ done: 0, total: files.length })

    const newItems: BatchPhotoItem[] = []
    let failedCount = 0

    // Process in batches of 3 to keep iPhone Safari memory stable
    const concurrency = 3
    for (let i = 0; i < files.length; i += concurrency) {
      const slice = files.slice(i, i + concurrency)
      const results = await Promise.allSettled(
        slice.map((file, offset) => processSingleFile(file, i + offset))
      )

      for (const res of results) {
        if (res.status === 'fulfilled') {
          newItems.push(res.value)
        } else {
          failedCount += 1
        }
      }
      setProgress({
        done: Math.min(i + concurrency, files.length),
        total: files.length,
      })
    }

    if (failedCount > 0) {
      setErrorMsg(`${failedCount} file gagal dibaca (pastikan format gambar valid).`)
    }

    const merged = markDuplicatePrayers([...batchItems, ...newItems])
    onUpdateBatch(merged)
    setProgress(null)
    if (inputRef.current) inputRef.current.value = ''

    // If only 1 photo was picked, jump directly to Kirim Form
    if (files.length === 1 && newItems.length === 1) {
      onSelectForSubmit(merged[merged.length - 1])
    }
  }

  const duplicateTotal = batchItems.filter((item) => item.isDuplicate).length
  const visibleItems = hideDuplicates
    ? batchItems.filter((item) => !item.isDuplicate)
    : batchItems

  return (
    <div className="flex flex-col gap-3.5 pb-4">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => void handleFilesChange(e)}
        className="sr-only"
        id="gallery-photo-input"
      />

      <motion.label
        htmlFor="gallery-photo-input"
        whileTap={{ scale: motionTokens.scale.press }}
        transition={springs.snappy}
        className="flex min-h-[168px] cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-[var(--accent)]/45 bg-[var(--bg-surface)] p-5 text-center transition-colors hover:border-[var(--accent)]"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <ImagePlus className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {progress
              ? `Menganalisis ${progress.done} / ${progress.total} foto...`
              : 'Import 1 atau Banyak Foto (50–100+)'}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Otomatis baca waktu EXIF + AI, kompres ≤ 1 MB, &amp; filter sholat
            ganda di tanggal sama.
          </p>
        </div>

        {progress && (
          <div className="mt-1 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[var(--bg-elevated)]">
            <div
              className="h-full bg-[var(--accent)] transition-all duration-200"
              style={{
                width: `${Math.round((progress.done / progress.total) * 100)}%`,
              }}
            />
          </div>
        )}
      </motion.label>

      {/* Options */}
      <div className="grid grid-cols-1 gap-2">
        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Analisis AI Gemini (Baca Watermark &amp; Validasi)
              </p>
              <p className="text-[10.5px] text-[var(--text-muted)]">
                Membaca teks tanggal/jam di foto aplikasi lain &amp; cek foto
                sholat
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={useAi}
            onChange={(e) => setUseAi(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>

        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
          <div>
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Tempel Watermark GPS Map Camera
            </p>
            <p className="text-[10.5px] text-[var(--text-muted)]">
              Matikan jika foto sudah punya watermark dari aplikasi lain
            </p>
          </div>
          <input
            type="checkbox"
            checked={applyWatermark}
            onChange={(e) => setApplyWatermark(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-400"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Batch Queue + Duplicate Filter */}
      {batchItems.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Antrian Foto ({visibleItems.length} unik
              {duplicateTotal > 0 ? ` · ${duplicateTotal} duplikat` : ''})
            </div>

            <div className="flex items-center gap-1.5">
              {duplicateTotal > 0 && (
                <button
                  type="button"
                  onClick={() => setHideDuplicates((v) => !v)}
                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                    hideDuplicates
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  }`}
                >
                  <Filter className="h-3 w-3" />
                  <span>
                    {hideDuplicates
                      ? `Duplikat Disembunyikan (${duplicateTotal})`
                      : 'Tampilkan Semua'}
                  </span>
                </button>
              )}

              <button
                type="button"
                aria-label="Hapus semua antrian"
                onClick={() => onUpdateBatch([])}
                className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {visibleItems.map((item) => (
              <div
                key={item.id}
                className={`flex items-center gap-3 rounded-xl border p-2.5 ${
                  item.isDuplicate
                    ? 'border-amber-400/40 bg-amber-400/5'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                }`}
              >
                <img
                  src={item.photo.dataUrl}
                  alt={item.jenisIbadah}
                  className="h-16 w-14 shrink-0 rounded-lg object-cover"
                />

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                      {item.jenisIbadah}
                    </span>
                    <span className="font-mono-nums text-[11px] text-[var(--text-primary)]">
                      {item.tanggal} · {item.waktu}
                    </span>
                    {item.duplicateCount > 1 && (
                      <span className="rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                        {item.isDuplicate
                          ? 'Duplikat'
                          : `${item.duplicateCount}x di hari ini`}
                      </span>
                    )}
                    {item.sent && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[var(--accent)]">
                        <CheckCircle2 className="h-3 w-3" />
                        Terkirim
                      </span>
                    )}
                  </div>

                  <p className="truncate text-[10.5px] text-[var(--text-muted)]">
                    {item.aiReason || item.detectionReason}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectForSubmit(item)}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-[11px] font-bold text-[var(--accent-fg)]"
                >
                  <Send className="h-3 w-3" />
                  <span>Kirim</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
