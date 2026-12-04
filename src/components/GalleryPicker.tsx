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
  RefreshCw,
} from 'lucide-react'
import type {
  LocationInfo,
  PrayerType,
  ProcessedPhoto,
  StudentProfile,
  WorkerConfig,
} from '../types/ibadah'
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
import { submitPrayerAutomatically } from '../lib/autoSubmitClient'
import { fetchDocsHistory, type PrayerHistoryMap } from '../lib/historyService'
import { motionTokens, springs } from '../lib/motionTokens'

interface GalleryPickerProps {
  profile: StudentProfile
  workerConfig: WorkerConfig
  history: PrayerHistoryMap
  batchItems: BatchPhotoItem[]
  onUpdateBatch: (items: BatchPhotoItem[]) => void
  onHistoryLoaded: (history: PrayerHistoryMap) => void
  onSelectForSubmit: (item: BatchPhotoItem) => void
  onRecordSubmitted: (
    tanggal: string,
    jenisIbadah: PrayerType,
    waktu: string,
    source: 'auto' | 'manual'
  ) => void
}

export function GalleryPicker({
  profile,
  workerConfig,
  history: _history,
  batchItems,
  onUpdateBatch,
  onHistoryLoaded,
  onSelectForSubmit,
  onRecordSubmitted,
}: GalleryPickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [applyWatermark, setApplyWatermark] = useState(false)
  const [useAi, setUseAi] = useState(true)
  const [onlyPendingUnique, setOnlyPendingUnique] = useState(true)
  const [docsHistory, setDocsHistory] = useState<PrayerHistoryMap>({})
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(
    null
  )
  const [batchSending, setBatchSending] = useState<{
    current: number
    total: number
    label: string
  } | null>(null)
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
        note: profile.customNote || 'Captured by GPS Map Camera',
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

    const concurrency = 2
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
      if (i + concurrency < files.length) {
        await new Promise((r) => setTimeout(r, 350))
      }
    }

    if (failedCount > 0) {
      setErrorMsg(`${failedCount} file gagal dibaca (pastikan format gambar valid).`)
    }

    // Fresh Google Docs history is the only source of truth for "already submitted".
    const docsId = workerConfig.googleDocsId?.trim() || ''
    let freshHistory: PrayerHistoryMap = {}
    if (docsId) {
      const fetched =
        (await fetchDocsHistory(docsId)) ?? (await fetchDocsHistory(docsId))
      if (fetched) {
        freshHistory = fetched
        setDocsHistory(fetched)
        onHistoryLoaded(fetched)
      }
    }

    // Each import starts a fresh batch, keeps only 1 per prayer+date (drops duplicates),
    // and checks "already submitted" strictly against Google Docs.
    const merged = markDuplicatePrayers(newItems, freshHistory).filter(
      (item) => item.timeReadFailed || !item.isDuplicate
    )
    onUpdateBatch(merged)
    setProgress(null)
    if (inputRef.current) inputRef.current.value = ''

    if (files.length === 1 && newItems.length === 1) {
      onSelectForSubmit(merged[merged.length - 1])
    }
  }

  const annotatedItems = markDuplicatePrayers(batchItems, docsHistory)
  const skippedCount = annotatedItems.filter(
    (item) => item.isDuplicate || item.alreadySubmitted
  ).length
  const handleUpdateItem = (
    id: string,
    patch: Partial<Pick<BatchPhotoItem, 'jenisIbadah' | 'tanggal' | 'waktu'>>
  ) => {
    const updated = batchItems.map((it) =>
      it.id === id ? { ...it, ...patch, timeReadFailed: false } : it
    )
    onUpdateBatch(markDuplicatePrayers(updated, docsHistory))
  }

  const handleRemoveItem = (id: string) => {
    const remaining = batchItems.filter((it) => it.id !== id)
    onUpdateBatch(markDuplicatePrayers(remaining, docsHistory))
  }

  const eligibleItems = onlyPendingUnique
    ? annotatedItems.filter((item) => !item.isDuplicate && !item.alreadySubmitted)
    : annotatedItems.filter((item) => !item.sent)
  const visibleItems = onlyPendingUnique ? eligibleItems : annotatedItems

  const handleSendAllEligible = async () => {
    if (batchSending || eligibleItems.length === 0) return
    if (!profile.namaSiswa.trim()) {
      setErrorMsg('Isi Nama Siswa terlebih dahulu di tab Kirim sebelum kirim massal.')
      return
    }

    setErrorMsg(null)
    let working = [...annotatedItems]

    for (let i = 0; i < eligibleItems.length; i++) {
      const target = eligibleItems[i]
      setBatchSending({
        current: i + 1,
        total: eligibleItems.length,
        label: `${target.jenisIbadah} · ${target.tanggal}`,
      })

      try {
        await submitPrayerAutomatically({
          profile,
          tanggal: target.tanggal,
          waktu: target.waktu,
          jenisIbadah: target.jenisIbadah,
          photoDataUrl: target.photo.dataUrl,
          fileName: target.photo.fileName,
          workerConfig,
        })

        onRecordSubmitted(target.tanggal, target.jenisIbadah, target.waktu, 'auto')
        working = working.map((it) =>
          it.id === target.id ? { ...it, sent: true, alreadySubmitted: true } : it
        )
        onUpdateBatch(working)
      } catch (err) {
        setErrorMsg(
          `Berhenti pada ${target.jenisIbadah} (${target.tanggal}): ${
            err instanceof Error ? err.message : 'Gagal kirim'
          }`
        )
        break
      }
    }

    setBatchSending(null)
  }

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
        className="flex min-h-[156px] cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-[var(--accent)]/45 bg-[var(--bg-surface)] p-5 text-center transition-colors hover:border-[var(--accent)]"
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
            Otomatis saring foto ganda &amp; lewati sholat yang sudah pernah
            terkirim di Jadwal.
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
                Membaca teks tanggal/jam di foto aplikasi lain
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
          className="flex items-start gap-2 rounded-xl border border-red-800/50 bg-red-900/15 p-3 text-xs font-semibold text-red-600"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Batch Queue + Anti-Double Filter + Auto Batch Send */}
      {annotatedItems.length > 0 && (
        <section className="space-y-2.5">
          {eligibleItems.length > 0 && (
            <motion.button
              type="button"
              disabled={Boolean(batchSending)}
              onClick={() => void handleSendAllEligible()}
              whileTap={{ scale: motionTokens.scale.press }}
              transition={springs.snappy}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-4 py-3 text-xs font-bold text-[var(--accent-fg)] shadow-lg disabled:opacity-65"
            >
              {batchSending ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>
                    Mengirim {batchSending.current}/{batchSending.total}:{' '}
                    {batchSending.label}
                  </span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>
                    Kirim Semua Otomatis ({eligibleItems.length} Foto Siap)
                  </span>
                </>
              )}
            </motion.button>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              {eligibleItems.length} siap kirim
              {skippedCount > 0 ? ` · ${skippedCount} dilewati` : ''}
            </div>

            <div className="flex items-center gap-1.5">
              {skippedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyPendingUnique((v) => !v)}
                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                    onlyPendingUnique
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  }`}
                >
                  <Filter className="h-3 w-3" />
                  <span>
                    {onlyPendingUnique
                      ? `Filter Aktif (${skippedCount} Skip)`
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

          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-2.5">
            {visibleItems.map((item) => {
              const isSkipped = item.isDuplicate || item.alreadySubmitted
              return (
                <div
                  key={item.id}
                  className={`flex items-center gap-3 rounded-2xl border p-2.5 transition-colors ${
                    isSkipped
                      ? 'border-amber-400/35 bg-amber-400/5 opacity-80'
                      : 'surface-card'
                  }`}
                >
                  <img
                    src={item.photo.dataUrl}
                    alt={item.jenisIbadah}
                    className="h-16 w-14 shrink-0 rounded-lg object-cover"
                  />

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        aria-label="Jenis sholat"
                        value={item.jenisIbadah}
                        onChange={(e) =>
                          handleUpdateItem(item.id, {
                            jenisIbadah: e.target.value as PrayerType,
                          })
                        }
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)] focus:outline-none"
                      >
                        {(['SUBUH', 'DZUHUR', 'ASHAR', 'MAGHRIB', 'ISYA'] as PrayerType[]).map(
                          (p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          )
                        )}
                      </select>
                      <input
                        type="date"
                        aria-label="Tanggal"
                        value={item.tanggal}
                        onChange={(e) =>
                          handleUpdateItem(item.id, { tanggal: e.target.value })
                        }
                        className="font-mono-nums rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-1.5 py-0.5 text-[10px] text-[var(--text-primary)] focus:outline-none"
                      />
                      <input
                        type="time"
                        aria-label="Waktu"
                        value={item.waktu}
                        onChange={(e) =>
                          handleUpdateItem(item.id, { waktu: e.target.value })
                        }
                        className="font-mono-nums rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-1.5 py-0.5 text-[10px] text-[var(--text-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Hapus foto ini"
                        onClick={() => handleRemoveItem(item.id)}
                        className="ml-auto flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.alreadySubmitted && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                          <CheckCircle2 className="h-3 w-3" />
                          Sudah Terkirim
                        </span>
                      )}
                      {item.isDuplicate && !item.alreadySubmitted && (
                        <span className="rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                          Duplikat (Skip)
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
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 text-[11px] font-semibold text-[var(--text-primary)]"
                  >
                    <Send className="h-3 w-3 text-[var(--accent)]" />
                    <span>Detail</span>
                  </button>
                </div>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
