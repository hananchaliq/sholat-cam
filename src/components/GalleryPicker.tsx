import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertCircle,
  CheckCircle2,
  Expand,
  Filter,
  ImagePlus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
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
import { CATATAN_PRESETS } from '../lib/catatanPresets'
import { fetchDocsHistory, type PrayerHistoryMap } from '../lib/historyService'
import { listItemExit, motionTokens, springs } from '../lib/motionTokens'
import { PhotoLightbox } from './PhotoLightbox'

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
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void
}

const DOCS_TAB_OPTIONS: Array<{ value: PrayerType; label: string }> = [
  { value: 'SUBUH', label: 'SUBUH' },
  { value: 'DZUHUR', label: 'DHUHUR & JUMAT' },
  { value: 'ASHAR', label: 'ASHAR' },
  { value: 'MAGHRIB', label: 'MAGRIB' },
  { value: 'ISYA', label: 'ISYA' },
  { value: 'DHUHA', label: 'DHUHA' },
  { value: 'NGAJI BERSAMA', label: 'MENGAJI' },
  { value: 'TAHAJUD', label: 'TAHAJJUD' },
]

export function GalleryPicker({
  profile,
  workerConfig,
  history,
  batchItems,
  onUpdateBatch,
  onHistoryLoaded,
  onSelectForSubmit,
  onRecordSubmitted,
  onNotify,
}: GalleryPickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [applyWatermark, setApplyWatermark] = useState(false)
  const [useAi, setUseAi] = useState(true)
  const [onlyPendingUnique, setOnlyPendingUnique] = useState(true)
  const [docsHistory, setDocsHistory] = useState<PrayerHistoryMap>(history)
  const effectiveDocsHistory =
    Object.keys(docsHistory).length > 0 ? docsHistory : history
  const [isDragging, setIsDragging] = useState(false)
  const [lightboxItem, setLightboxItem] = useState<{
    src: string
    caption: string
  } | null>(null)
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
        note: profile.customNote || 'Captured by GPS Map Hanan',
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

  const processFilesList = async (files: File[]) => {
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
      setErrorMsg(
        `${failedCount} file gagal dibaca (pastikan format gambar valid).`
      )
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

    const merged = markDuplicatePrayers(newItems, freshHistory).filter(
      (item) => item.timeReadFailed || !item.isDuplicate
    )
    onUpdateBatch(merged)
    setProgress(null)
    if (inputRef.current) inputRef.current.value = ''

    if (files.length === 1 && newItems.length === 1) {
      onSelectForSubmit(merged[merged.length - 1])
    } else if (merged.length > 0) {
      onNotify?.('info', `${merged.length} foto siap ditinjau dan dikirim ke Docs`)
    }
  }

  const handleFilesChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files ?? [])
    await processFilesList(files)
  }

  const handleDrop = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault()
    setIsDragging(false)
    const files = Array.from(e.dataTransfer.files ?? []).filter((f) =>
      f.type.startsWith('image/')
    )
    await processFilesList(files)
  }

  const annotatedItems = markDuplicatePrayers(batchItems, effectiveDocsHistory)
  const skippedCount = annotatedItems.filter(
    (item) => item.isDuplicate || item.alreadySubmitted
  ).length

  const handleUpdateItem = (
    id: string,
    patch: Partial<Pick<BatchPhotoItem, 'jenisIbadah' | 'tanggal' | 'waktu' | 'catatan'>>
  ) => {
    const updated = batchItems.map((it) => {
      if (it.id !== id) return it
      const clearAiFlag = patch.catatan !== undefined ? { aiCatatanDetected: false } : {}
      const clearTimeFail =
        patch.tanggal !== undefined ||
        patch.waktu !== undefined ||
        patch.jenisIbadah !== undefined
          ? { timeReadFailed: false }
          : {}
      return { ...it, ...patch, ...clearAiFlag, ...clearTimeFail }
    })
    onUpdateBatch(markDuplicatePrayers(updated, effectiveDocsHistory))
  }

  const handleRemoveItem = (id: string) => {
    const remaining = batchItems.filter((it) => it.id !== id)
    onUpdateBatch(markDuplicatePrayers(remaining, effectiveDocsHistory))
  }

  const eligibleItems = onlyPendingUnique
    ? annotatedItems.filter((item) => !item.isDuplicate && !item.alreadySubmitted)
    : annotatedItems.filter((item) => !item.sent)
  const visibleItems = onlyPendingUnique ? eligibleItems : annotatedItems

  const handleSendAllEligible = async () => {
    if (batchSending || eligibleItems.length === 0) return

    setErrorMsg(null)
    let working = [...annotatedItems]
    let sentTotal = 0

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
          catatan: target.catatan.trim() || 'Berjamaah di Masjid',
          photoDataUrl: target.photo.dataUrl,
          fileName: target.photo.fileName,
          workerConfig,
        })

        sentTotal += 1
        onRecordSubmitted(target.tanggal, target.jenisIbadah, target.waktu, 'auto')
        working = working.map((it) =>
          it.id === target.id ? { ...it, sent: true, alreadySubmitted: true } : it
        )
        onUpdateBatch(working)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal kirim'
        setErrorMsg(`Berhenti pada ${target.jenisIbadah} (${target.tanggal}): ${msg}`)
        onNotify?.('error', `Gagal kirim ${target.jenisIbadah}: ${msg}`)
        break
      }
    }

    setBatchSending(null)
    if (sentTotal > 0) {
      const docsId = workerConfig.googleDocsId?.trim() || ''
      if (docsId) {
        const refreshed = await fetchDocsHistory(docsId)
        if (refreshed) {
          setDocsHistory(refreshed)
          onHistoryLoaded(refreshed)
        }
      }
      onNotify?.('success', `${sentTotal} foto berhasil dikirim urut (lama → baru) ke Google Docs!`)
    }
  }

  const progressPct = progress
    ? Math.round((progress.done / progress.total) * 100)
    : 0

  return (
    <div className="flex flex-col gap-4">
      {/* Upload + Options Row */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <div className="relative">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => void handleFilesChange(e)}
            className="peer sr-only"
            id="gallery-photo-input"
          />
          <motion.label
            htmlFor="gallery-photo-input"
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => void handleDrop(e)}
            whileTap={{ scale: motionTokens.scale.subtlePress }}
            transition={springs.snappy}
            className={`surface-card flex min-h-[172px] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-[24px] border-2 border-dashed p-6 text-center transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent)] ${
              isDragging
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-strong)] hover:border-[var(--accent)]'
            }`}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <ImagePlus aria-hidden="true" className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <p className="font-display text-[15.5px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                {progress
                  ? `Menganalisis ${progress.done} / ${progress.total} foto...`
                  : isDragging
                    ? 'Lepaskan foto di sini'
                    : 'Import 1 atau Banyak Foto (50–100+)'}
              </p>
              <p className="mx-auto max-w-sm text-xs text-[var(--text-muted)]">
                Seret foto atau ketuk untuk memilih. AI membaca watermark gambar &amp;
                menyaring otomatis berdasarkan isi Google Docs.
              </p>
            </div>

            {progress && (
              <div className="mt-1 w-full max-w-xs space-y-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                  <motion.div
                    className="h-full rounded-full bg-[var(--accent)]"
                    initial={{ width: 0 }}
                    animate={{ width: `${progressPct}%` }}
                    transition={springs.smooth}
                  />
                </div>
                <p className="font-mono-nums text-[10.5px] font-semibold text-[var(--accent)]">
                  {progressPct}% selesai
                </p>
              </div>
            )}
          </motion.label>
        </div>

        {/* Smart Switches */}
        <div className="surface-card flex flex-col justify-center divide-y divide-[var(--border-subtle)] rounded-[24px] px-4">
          <div className="flex min-h-[68px] items-center justify-between gap-3 py-3">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
              <div>
                <p id="switch-ai-label" className="text-xs font-bold text-[var(--text-primary)]">
                  Analisis AI Gemini
                </p>
                <p id="switch-ai-desc" className="text-[11px] text-[var(--text-muted)]">
                  Baca tanggal &amp; jam 24h langsung dari watermark gambar
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={useAi}
              aria-labelledby="switch-ai-label"
              aria-describedby="switch-ai-desc"
              onClick={() => setUseAi((v) => !v)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                useAi ? 'bg-[var(--accent)]' : 'bg-[var(--bg-elevated)]'
              }`}
            >
              <motion.span
                layout
                transition={springs.snappy}
                className={`h-5 w-5 rounded-full bg-white shadow-sm ${
                  useAi ? 'ml-auto' : 'mr-auto'
                }`}
              />
            </button>
          </div>

          <div className="flex min-h-[68px] items-center justify-between gap-3 py-3">
            <div className="pl-6">
              <p id="switch-wm-label" className="text-xs font-bold text-[var(--text-primary)]">
                Tempel Watermark GPS
              </p>
              <p id="switch-wm-desc" className="text-[11px] text-[var(--text-muted)]">
                Matikan jika foto sudah punya watermark aplikasi lain
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={applyWatermark}
              aria-labelledby="switch-wm-label"
              aria-describedby="switch-wm-desc"
              onClick={() => setApplyWatermark((v) => !v)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                applyWatermark ? 'bg-[var(--accent)]' : 'bg-[var(--bg-elevated)]'
              }`}
            >
              <motion.span
                layout
                transition={springs.snappy}
                className={`h-5 w-5 rounded-full bg-white shadow-sm ${
                  applyWatermark ? 'ml-auto' : 'mr-auto'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-[var(--danger-border)] bg-[var(--danger-soft)] p-3.5 text-xs font-semibold text-[var(--danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Batch Queue & Controls */}
      {annotatedItems.length > 0 && (
        <section className="space-y-3.5">
          {/* Primary Batch Action Toolbar */}
          <div className="ios-group flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-nums text-xs font-bold text-[var(--text-primary)]">
                {eligibleItems.length} siap kirim
              </span>
              {skippedCount > 0 && (
                <span className="font-mono-nums text-xs text-[var(--text-muted)]">
                  ({skippedCount} sudah di Docs)
                </span>
              )}
              <span className="rounded-full bg-[var(--bg-fill)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-secondary)]">
                Urut Lama ke Baru
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {skippedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyPendingUnique((v) => !v)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors duration-150 ${
                    onlyPendingUnique
                      ? 'border-[var(--accent-ring)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)]'
                  }`}
                >
                  <Filter className="h-3.5 w-3.5" />
                  <span>
                    {onlyPendingUnique
                      ? `Filter Docs (${skippedCount} Skip)`
                      : 'Tampilkan Semua'}
                  </span>
                </button>
              )}

              <button
                type="button"
                aria-label="Hapus semua antrian"
                onClick={() => onUpdateBatch([])}
                className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] transition-colors duration-150 hover:border-[var(--danger-border)] hover:text-[var(--danger)]"
              >
                <Trash2 className="h-4 w-4" />
              </button>

              {eligibleItems.length > 0 && (
                <motion.button
                  type="button"
                  disabled={Boolean(batchSending)}
                  onClick={() => void handleSendAllEligible()}
                  whileTap={{ scale: motionTokens.scale.press }}
                  transition={springs.snappy}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-xs font-bold text-[var(--accent-fg)] shadow-md disabled:opacity-65 sm:flex-initial"
                >
                  {batchSending ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span className="font-mono-nums">
                        {batchSending.current}/{batchSending.total} · {batchSending.label}
                      </span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      <span>Kirim Semua ({eligibleItems.length})</span>
                    </>
                  )}
                </motion.button>
              )}
            </div>
          </div>

          {/* Editable Photo Cards Grid */}
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            <AnimatePresence mode="popLayout">
              {visibleItems.map((item) => {
                const isSkipped = item.isDuplicate || item.alreadySubmitted
                return (
                  <motion.div
                    layout
                    key={item.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={listItemExit}
                    transition={springs.smooth}
                    className={`surface-card flex items-start gap-3 rounded-2xl p-3 ${
                      isSkipped ? 'opacity-80' : ''
                    }`}
                  >
                    {/* Tappable Photo Thumbnail -> Lightbox */}
                    <button
                      type="button"
                      aria-label="Perbesar foto untuk melihat watermark"
                      onClick={() =>
                        setLightboxItem({
                          src: item.photo.dataUrl,
                          caption: `${item.jenisIbadah} · ${item.tanggal} ${item.waktu}`,
                        })
                      }
                      className="group relative h-20 w-16 shrink-0 overflow-hidden rounded-xl"
                    >
                      <img
                        src={item.photo.dataUrl}
                        alt={item.jenisIbadah}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                      <span className="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-md bg-black/60 text-white opacity-90">
                        <Expand className="h-3 w-3" />
                      </span>
                    </button>

                    {/* Inline Controls */}
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-center justify-between gap-1.5">
                        <select
                          aria-label="Jenis ibadah / tab Docs"
                          value={
                            DOCS_TAB_OPTIONS.some((o) => o.value === item.jenisIbadah)
                              ? item.jenisIbadah
                              : 'DZUHUR'
                          }
                          onChange={(e) =>
                            handleUpdateItem(item.id, {
                              jenisIbadah: e.target.value as PrayerType,
                            })
                          }
                          className="font-display h-[32px] min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-app)] px-2 py-0 text-[11px] font-bold leading-normal text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
                        >
                          {DOCS_TAB_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onSelectForSubmit(item)}
                            className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                          >
                            <Send className="h-3 w-3 text-[var(--text-secondary)]" />
                            <span>Detail</span>
                          </button>

                          <button
                            type="button"
                            aria-label="Hapus foto ini"
                            onClick={() => handleRemoveItem(item.id)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] transition-colors hover:border-[var(--danger-border)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="date"
                          aria-label="Tanggal"
                          value={item.tanggal}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { tanggal: e.target.value })
                          }
                          className="font-mono-nums min-h-[34px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 text-[11px] font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
                        />
                        <input
                          type="time"
                          aria-label="Waktu"
                          value={item.waktu}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { waktu: e.target.value })
                          }
                          className="font-mono-nums min-h-[34px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 text-[11px] font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        {item.aiCatatanDetected && (
                          <span
                            title="Catatan situasi terdeteksi otomatis oleh AI"
                            className="inline-flex h-[32px] shrink-0 items-center gap-1 rounded-lg border border-[var(--accent-ring)] bg-[var(--accent-soft)] px-2 text-[10px] font-bold text-[var(--accent)]"
                          >
                            <Sparkles aria-hidden="true" className="h-3 w-3" />
                            <span>AI</span>
                          </span>
                        )}
                        <select
                          aria-label="Catatan lokasi sholat"
                          value={item.catatan}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { catatan: e.target.value })
                          }
                          className="h-[32px] min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-0 text-[11px] font-medium leading-normal text-[var(--text-primary)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
                        >
                          {!CATATAN_PRESETS.includes(
                            item.catatan as (typeof CATATAN_PRESETS)[number]
                          ) && (
                            <option value={item.catatan}>{item.catatan}</option>
                          )}
                          {CATATAN_PRESETS.map((preset) => (
                            <option key={preset} value={preset}>
                              {preset}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.alreadySubmitted && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[var(--success-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--success)]">
                            <CheckCircle2 className="h-3 w-3" />
                            Sudah di Docs
                          </span>
                        )}
                        {item.timeReadFailed && (
                          <span className="rounded-md bg-[var(--danger-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--danger)]">
                            Cek Waktu Manual
                          </span>
                        )}
                        {item.isDuplicate && !item.alreadySubmitted && (
                          <span className="rounded-md bg-[var(--warning-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--warning)]">
                            Duplikat
                          </span>
                        )}
                        <span className="truncate text-[10.5px] text-[var(--text-muted)]">
                          {item.aiReason || item.detectionReason}
                        </span>
                      </div>
                    </div>
                  </motion.div>
                )
              })}
            </AnimatePresence>
          </div>
        </section>
      )}

      <PhotoLightbox
        src={lightboxItem?.src ?? null}
        caption={lightboxItem?.caption}
        onClose={() => setLightboxItem(null)}
      />
    </div>
  )
}
