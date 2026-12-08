import { useState } from 'react'
import { motion } from 'motion/react'
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Expand,
  Images,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
} from 'lucide-react'
import {
  JENIS_KELAMIN_OPTIONS,
  KELAS_OPTIONS,
  type FormEntryMapping,
  type PrayerType,
  type ProcessedPhoto,
  type StudentProfile,
  type WorkerConfig,
} from '../types/ibadah'
import { formatSubmissionSummary } from '../lib/googleFormHelper'
import { submitPrayerAutomatically } from '../lib/autoSubmitClient'
import { CATATAN_PRESETS } from '../lib/catatanPresets'
import { isPrayerRecorded, type PrayerHistoryMap } from '../lib/historyService'
import { motionTokens, springs } from '../lib/motionTokens'
import { PhotoLightbox } from './PhotoLightbox'

interface SubmissionSheetProps {
  photo: ProcessedPhoto | null
  profile: StudentProfile
  onUpdateProfile: (next: StudentProfile) => void
  tanggal: string
  onChangeTanggal: (val: string) => void
  waktu: string
  onChangeWaktu: (val: string) => void
  jenisIbadah: PrayerType
  onChangeJenisIbadah: (val: PrayerType) => void
  catatan: string
  onChangeCatatan: (val: string) => void
  onBeforeSubmit?: () => void
  catatanFromAi?: boolean
  analyzingCatatan?: boolean
  detectionReason: string
  hasExifDate: boolean | null
  mapping: FormEntryMapping
  onBackToCamera: () => void
  onSwitchToGallery?: () => void
  activeBatchId: string | null
  isSentInBatch: boolean
  onMarkBatchSent: (id: string) => void
  workerConfig: WorkerConfig
  history: PrayerHistoryMap
  onRecordSubmitted: (
    tanggal: string,
    jenisIbadah: PrayerType,
    waktu: string,
    source: 'auto' | 'manual'
  ) => void
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void
}

const DOCS_TAB_ITEMS: Array<{ value: PrayerType; label: string; tabName: string }> = [
  { value: 'SUBUH', label: 'Subuh', tabName: 'SUBUH' },
  { value: 'DZUHUR', label: 'Dhuhur/Jum', tabName: 'DHUHUR&JUMAT' },
  { value: 'ASHAR', label: 'Ashar', tabName: 'ASHAR' },
  { value: 'MAGHRIB', label: 'Magrib', tabName: 'MAGRIB' },
  { value: 'ISYA', label: 'Isya', tabName: 'ISYA' },
  { value: 'DHUHA', label: 'Dhuha', tabName: 'DHUHA' },
  { value: 'NGAJI BERSAMA', label: 'Mengaji', tabName: 'MENGAJI' },
  { value: 'TAHAJUD', label: 'Tahajjud', tabName: 'TAHAJJUD' },
]

export function SubmissionSheet({
  photo,
  profile,
  onUpdateProfile,
  tanggal,
  onChangeTanggal,
  waktu,
  onChangeWaktu,
  jenisIbadah,
  onChangeJenisIbadah,
  catatan,
  onChangeCatatan,
  onBeforeSubmit,
  catatanFromAi = false,
  analyzingCatatan = false,
  detectionReason,
  hasExifDate,
  mapping: _mapping,
  onBackToCamera,
  onSwitchToGallery,
  activeBatchId,
  isSentInBatch,
  onMarkBatchSent,
  workerConfig,
  history,
  onRecordSubmitted,
  onNotify,
}: SubmissionSheetProps) {
  const [copied, setCopied] = useState(false)
  const [photoSaved, setPhotoSaved] = useState(false)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [autoSubmitting, setAutoSubmitting] = useState(false)
  const [autoStatus, setAutoStatus] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  if (!photo) {
    return (
      <div className="ios-group mx-auto flex max-w-md flex-col items-center justify-center gap-4 rounded-[26px] p-8 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--bg-fill)] text-[var(--text-primary)]">
          <Camera aria-hidden="true" className="h-7 w-7" />
        </div>
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold tracking-[-0.02em] text-[var(--text-primary)]">
            Belum ada foto untuk dikirim
          </h2>
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">
            Ambil foto sholat langsung dengan watermark GPS atau pilih foto dari
            galeri terlebih dahulu.
          </p>
        </div>
        <div className="flex w-full flex-wrap justify-center gap-2 pt-1">
          <motion.button
            type="button"
            whileTap={{ scale: motionTokens.scale.press }}
            transition={springs.snappy}
            onClick={onBackToCamera}
            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-xs font-bold text-[var(--accent-fg)]"
          >
            <Camera aria-hidden="true" className="h-4 w-4" />
            <span>Buka Kamera</span>
          </motion.button>
          {onSwitchToGallery && (
            <motion.button
              type="button"
              whileTap={{ scale: motionTokens.scale.press }}
              transition={springs.snappy}
              onClick={onSwitchToGallery}
              className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
            >
              <Images aria-hidden="true" className="h-4 w-4 text-[var(--text-secondary)]" />
              <span>Import Galeri</span>
            </motion.button>
          )}
        </div>
      </div>
    )
  }

  const sizeKb = Math.round(photo.sizeBytes / 1024)
  const normalizedPrayer: PrayerType =
    jenisIbadah === "SHALAT JUM'AT" ? 'DZUHUR' : jenisIbadah
  const activeTabMeta =
    DOCS_TAB_ITEMS.find((t) => t.value === normalizedPrayer) ?? DOCS_TAB_ITEMS[1]
  const alreadyRecorded =
    isPrayerRecorded(history, tanggal, normalizedPrayer) ||
    isPrayerRecorded(history, tanggal, jenisIbadah)

  const handleSaveOrSharePhoto = async () => {
    const file = new File([photo.blob], photo.fileName, { type: 'image/jpeg' })
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `Dokumentasi ${normalizedPrayer}`,
        })
        setPhotoSaved(true)
        return
      } catch {
        // Fallback to download
      }
    }

    const link = document.createElement('a')
    link.href = photo.dataUrl
    link.download = photo.fileName
    link.click()
    setPhotoSaved(true)
    onNotify?.('info', 'Foto berhasil disimpan ke perangkat')
  }

  const handleCopySummary = async () => {
    const summary = formatSubmissionSummary({
      profile,
      tanggal,
      waktu,
      jenisIbadah: normalizedPrayer,
    })
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard tidak tersedia di browser ini')
      }
      await navigator.clipboard.writeText(summary)
      setCopied(true)
      onNotify?.('info', 'Ringkasan data sholat tersalin')
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      onNotify?.('error', 'Gagal menyalin ringkasan ke clipboard')
    }
  }

  const handleAutoSubmit = async () => {
    if (autoSubmitting) return

    onBeforeSubmit?.()
    setAutoSubmitting(true)
    setAutoStatus(null)
    try {
      await submitPrayerAutomatically({
        profile,
        tanggal,
        waktu,
        jenisIbadah: normalizedPrayer,
        catatan: catatan.trim() || 'Berjamaah di Masjid',
        photoDataUrl: photo.dataUrl,
        fileName: photo.fileName,
        workerConfig,
      })

      onRecordSubmitted(tanggal, normalizedPrayer, waktu, 'auto')
      if (activeBatchId) onMarkBatchSent(activeBatchId)
      const msg = `Berhasil dikirim ke tab ${normalizedPrayer} di Google Docs!`
      setAutoStatus({ type: 'success', message: msg })
      onNotify?.('success', msg)
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Tidak dapat terhubung ke layanan Google Docs.'
      setAutoStatus({ type: 'error', message: msg })
      onNotify?.('error', msg)
    } finally {
      setAutoSubmitting(false)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)] lg:items-start lg:gap-6">
      {/* Left Column: Inspectable Photo Card */}
      <div className="surface-card flex flex-col gap-3.5 rounded-[24px] p-3.5 lg:sticky lg:top-6">
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className="group relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-black/40 lg:aspect-square"
        >
          <img
            src={photo.dataUrl}
            alt="Preview dokumentasi sholat"
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
          <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/65 px-2.5 py-1 text-[10.5px] font-semibold text-white backdrop-blur-md">
            <Expand className="h-3 w-3" />
            <span>Perbesar</span>
          </span>
        </button>

        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono-nums rounded-lg bg-[var(--bg-fill)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-primary)]">
              {sizeKb} KB / 1024 KB
            </span>
            <span className="rounded-lg bg-[var(--bg-elevated)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--text-muted)]">
              {photo.source === 'camera' ? 'Kamera GPS' : 'Galeri'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => void handleSaveOrSharePhoto()}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
          >
            {typeof navigator.share === 'function' ? (
              <Share2 aria-hidden="true" className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            ) : (
              <Download aria-hidden="true" className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            )}
            <span>{photoSaved ? 'Tersimpan' : 'Simpan / Bagikan'}</span>
          </button>
        </div>

        <p className="px-0.5 text-[11px] text-[var(--text-muted)]">
          {hasExifDate === false
            ? 'Waktu diekstrak dari watermark gambar (EXIF file tidak ditemukan).'
            : 'Waktu otomatis terbaca dari foto. Pastikan jam sudah sesuai watermark.'}
        </p>
      </div>

      {/* Right Column: Unified Structured Editor & Submit CTA */}
      <div className="surface-card flex flex-col divide-y divide-[var(--border-subtle)] rounded-[24px]">
        {/* Section 1: Prayer Type (8 Docs Tabs) */}
        <section className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold tracking-[-0.015em] text-[var(--text-primary)]">
              Tab Tujuan Google Docs
            </h2>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
              <Sparkles aria-hidden="true" className="h-3 w-3 text-[var(--accent)]" />
              {detectionReason}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-[var(--bg-app)] p-1">
            {DOCS_TAB_ITEMS.map((option) => {
              const selected = normalizedPrayer === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChangeJenisIbadah(option.value)}
                  className={`relative flex min-h-[40px] min-w-0 cursor-pointer items-center justify-center rounded-xl px-1.5 text-[11px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] ${
                    selected
                      ? 'text-[var(--accent-fg)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="submit-prayer-pill"
                      transition={springs.snappy}
                      className="absolute inset-0 rounded-xl bg-[var(--accent)]"
                    />
                  )}
                  <span className="relative z-10 truncate">{option.label}</span>
                </button>
              )
            })}
          </div>
        </section>

        {/* Section 2: Date, Time & Catatan */}
        <section className="space-y-3.5 p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[var(--text-muted)]">
                Tanggal
              </span>
              <input
                type="date"
                value={tanggal}
                onChange={(e) => onChangeTanggal(e.target.value)}
                className="font-mono-nums min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[var(--text-muted)]">
                Waktu (24 Jam)
              </span>
              <input
                type="time"
                value={waktu}
                onChange={(e) => onChangeWaktu(e.target.value)}
                className="font-mono-nums min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-sm font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
              />
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="submit-catatan-input"
                className="block text-xs font-semibold text-[var(--text-muted)]"
              >
                Catatan Kolom Docs
              </label>
              {analyzingCatatan ? (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[var(--text-muted)]">
                  <RefreshCw aria-hidden="true" className="h-3 w-3 animate-spin text-[var(--accent)]" />
                  <span>AI membaca situasi lokasi...</span>
                </span>
              ) : catatanFromAi ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--accent)]">
                  <Sparkles aria-hidden="true" className="h-3 w-3" />
                  <span>Terdeteksi AI</span>
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CATATAN_PRESETS.map((preset) => {
                const active = catatan === preset
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeCatatan(preset)}
                    className={`min-h-[34px] cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] ${
                      active
                        ? 'border-[var(--accent-ring)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset}
                  </button>
                )
              })}
            </div>
            <input
              id="submit-catatan-input"
              type="text"
              value={catatan}
              onChange={(e) => onChangeCatatan(e.target.value)}
              placeholder="Contoh: Sholat di Tempat Kerja / Sholat di Kos"
              className="min-h-[42px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-xs font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
            />
          </div>
        </section>

        {/* Section 3: Student Profile */}
        <section className="space-y-2.5 p-4 sm:p-5">
          <h2 className="font-display text-sm font-bold tracking-[-0.015em] text-[var(--text-primary)]">
            Identitas Siswa
          </h2>
          <input
            type="text"
            aria-label="Nama Lengkap Siswa"
            placeholder="Nama Lengkap Siswa"
            value={profile.namaSiswa}
            onChange={(e) =>
              onUpdateProfile({ ...profile, namaSiswa: e.target.value })
            }
            className="min-h-[42px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Kelas"
              value={profile.kelas}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  kelas: e.target.value as StudentProfile['kelas'],
                })
              }
              className="h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-0 text-xs font-medium leading-normal text-[var(--text-primary)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
            >
              <option value="">Pilih Kelas</option>
              {KELAS_OPTIONS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <select
              aria-label="Jenis Kelamin"
              value={profile.jenisKelamin}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  jenisKelamin: e.target.value as StudentProfile['jenisKelamin'],
                })
              }
              className="h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-0 text-xs font-medium leading-normal text-[var(--text-primary)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
            >
              <option value="">Jenis Kelamin</option>
              {JENIS_KELAMIN_OPTIONS.map((jk) => (
                <option key={jk} value={jk}>
                  {jk}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Section 4: Primary Action & Status */}
        <section className="space-y-2.5 p-4 sm:p-5">
          {alreadyRecorded && (
            <div className="rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-3 py-2 text-xs font-semibold text-[var(--success)]">
              <strong>{normalizedPrayer}</strong> pada{' '}
              <span className="font-mono-nums">{tanggal}</span> sudah tercatat di
              Google Docs. Kamu tetap bisa mengirim ulang jika diperlukan.
            </div>
          )}

          <motion.button
            type="button"
            disabled={autoSubmitting}
            onClick={() => void handleAutoSubmit()}
            whileTap={{ scale: motionTokens.scale.press }}
            transition={springs.snappy}
            className="flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-bold text-[var(--accent-fg)] shadow-lg disabled:opacity-60"
          >
            {autoSubmitting ? (
              <RefreshCw aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Send aria-hidden="true" className="h-4 w-4" />
            )}
            <span>
              {autoSubmitting
                ? `Mengirim ke tab ${activeTabMeta.tabName}...`
                : `Kirim ke Google Docs (${activeTabMeta.tabName})`}
            </span>
          </motion.button>

          {autoStatus && (
            <div
              role="status"
              className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                autoStatus.type === 'success'
                  ? 'border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]'
                  : 'border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)]'
              }`}
            >
              {autoStatus.message}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {activeBatchId && (
              <button
                type="button"
                onClick={() => onMarkBatchSent(activeBatchId)}
                className={`flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  isSentInBatch
                    ? 'border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)]'
                }`}
              >
                <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                <span>{isSentInBatch ? 'Ditandai Terkirim' : 'Tandai Terkirim'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className={`flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] ${
                !activeBatchId ? 'sm:col-span-2' : ''
              }`}
            >
              {copied ? (
                <>
                  <Check aria-hidden="true" className="h-4 w-4 text-[var(--success)]" />
                  <span>Ringkasan Tersalin</span>
                </>
              ) : (
                <>
                  <Copy aria-hidden="true" className="h-4 w-4 text-[var(--text-muted)]" />
                  <span>Salin Ringkasan Data</span>
                </>
              )}
            </button>
          </div>

          <p className="pt-0.5 text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
            Foto langsung disisipkan ke tab <strong>{activeTabMeta.tabName}</strong> di
            Google Docs (urut tanggal lama → baru), lalu file sementara di cloud
            otomatis dihapus tanpa duplikat di Drive.
          </p>
        </section>
      </div>

      <PhotoLightbox
        src={lightboxOpen ? photo.dataUrl : null}
        caption={`${normalizedPrayer} · ${tanggal} ${waktu}`}
        onClose={() => setLightboxOpen(false)}
      />
    </div>
  )
}
