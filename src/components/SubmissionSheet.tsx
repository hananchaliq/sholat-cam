import { useState } from 'react'
import { motion } from 'motion/react'
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Share2,
  Sparkles,
  Camera,
  CheckCircle2,
  Send,
  RefreshCw,
} from 'lucide-react'
import {
  JENIS_KELAMIN_OPTIONS,
  KELAS_OPTIONS,
  PRAYER_OPTIONS,
  type FormEntryMapping,
  type PrayerType,
  type ProcessedPhoto,
  type StudentProfile,
  type WorkerConfig,
} from '../types/ibadah'
import {
  buildGoogleFormUrl,
  formatSubmissionSummary,
} from '../lib/googleFormHelper'
import { motionTokens, springs } from '../lib/motionTokens'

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
  detectionReason: string
  hasExifDate: boolean | null
  mapping: FormEntryMapping
  onBackToCamera: () => void
  activeBatchId: string | null
  isSentInBatch: boolean
  onMarkBatchSent: (id: string) => void
  workerConfig: WorkerConfig
}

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
  detectionReason,
  hasExifDate,
  mapping,
  onBackToCamera,
  activeBatchId,
  isSentInBatch,
  onMarkBatchSent,
  workerConfig,
}: SubmissionSheetProps) {
  const [copied, setCopied] = useState(false)
  const [photoSaved, setPhotoSaved] = useState(false)
  const [autoSubmitting, setAutoSubmitting] = useState(false)
  const [autoStatus, setAutoStatus] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  if (!photo) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
        <Camera className="h-9 w-9 text-[var(--text-muted)]" />
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          Belum ada foto dipilih
        </p>
        <p className="max-w-xs text-xs text-[var(--text-muted)]">
          Ambil foto langsung di tab Kamera atau import foto sholat dari tab
          Galeri terlebih dahulu.
        </p>
        <button
          type="button"
          onClick={onBackToCamera}
          className="mt-1 min-h-[44px] rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-fg)]"
        >
          Buka Kamera
        </button>
      </div>
    )
  }

  const sizeKb = Math.round(photo.sizeBytes / 1024)
  const prefilledUrl = buildGoogleFormUrl(
    {
      profile,
      tanggal,
      waktu,
      jenisIbadah,
    },
    mapping
  )
  const isMapped = Object.values(mapping).some((v) => v.trim().startsWith('entry.'))

  const handleSaveOrSharePhoto = async () => {
    const file = new File([photo.blob], photo.fileName, { type: 'image/jpeg' })
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `Dokumentasi ${jenisIbadah}`,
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
  }

  const handleCopySummary = async () => {
    const summary = formatSubmissionSummary({
      profile,
      tanggal,
      waktu,
      jenisIbadah,
    })
    await navigator.clipboard.writeText(summary)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  const hasCustomWorker = workerConfig.workerUrl.trim().length > 0

  const handleAutoSubmit = async () => {
    if (autoSubmitting) return
    if (!profile.namaSiswa.trim()) {
      setAutoStatus({
        type: 'error',
        message: 'Isi Nama Siswa terlebih dahulu sebelum kirim otomatis.',
      })
      return
    }

    setAutoSubmitting(true)
    setAutoStatus(null)
    try {
      const payload = {
        namaSiswa: profile.namaSiswa.trim(),
        kelas: profile.kelas,
        jenisKelamin: profile.jenisKelamin,
        tanggal,
        waktu,
        jenisIbadah,
        photoBase64: photo.dataUrl,
        fileName: photo.fileName,
      }

      const cleanUrl = workerConfig.workerUrl.trim().replace(/\/+$/, '')
      const useCloudRunner = !hasCustomWorker
      const useVercelProxy = hasCustomWorker && cleanUrl.includes('.loca.lt')

      const res = useCloudRunner
        ? await fetch('/api/auto-submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : useVercelProxy
          ? await fetch('/api/worker-proxy', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                workerUrl: cleanUrl,
                workerSecret: workerConfig.workerSecret.trim(),
                payload,
              }),
            })
          : await fetch(`${cleanUrl}/submit`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(workerConfig.workerSecret.trim()
                  ? { Authorization: `Bearer ${workerConfig.workerSecret.trim()}` }
                  : {}),
              },
              body: JSON.stringify(payload),
            })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || `Gagal kirim (${res.status})`)
      }

      // Poll until cloud runner or custom worker finishes submitting
      if (data.jobId) {
        let finished = false
        const maxAttempts = useCloudRunner ? 48 : 40
        const intervalMs = useCloudRunner ? 2500 : 1500
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          await new Promise((r) => window.setTimeout(r, intervalMs))
          const statusUrl = useCloudRunner
            ? `/api/auto-submit?jobId=${encodeURIComponent(data.jobId)}`
            : useVercelProxy
              ? `/api/worker-proxy?workerUrl=${encodeURIComponent(cleanUrl)}&jobId=${encodeURIComponent(data.jobId)}`
              : `${cleanUrl}/status/${data.jobId}`
          const statusRes = await fetch(statusUrl)
          const statusData = await statusRes.json().catch(() => ({}))
          if (statusData.status === 'done') {
            finished = true
            break
          }
          if (statusData.status === 'error') {
            throw new Error(statusData.error || 'Gagal mengirim ke Google Form')
          }
        }
        if (!finished) {
          throw new Error('Timeout menunggu konfirmasi Google Form')
        }
      }

      if (activeBatchId) onMarkBatchSent(activeBatchId)
      setAutoStatus({
        type: 'success',
        message: 'Berhasil dikirim otomatis ke Google Form!',
      })
    } catch (err) {
      setAutoStatus({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Tidak dapat terhubung ke layanan kirim otomatis.',
      })
    } finally {
      setAutoSubmitting(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 pb-4">
      {/* Photo preview + compression proof */}
      <div className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
        <img
          src={photo.dataUrl}
          alt="Preview dokumentasi sholat"
          className="h-24 w-20 shrink-0 rounded-xl object-cover"
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono-nums rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
              {sizeKb} KB / 1024 KB
            </span>
            <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] text-[var(--text-muted)]">
              {photo.source === 'camera' ? 'Kamera GPS' : 'Galeri'}
            </span>
          </div>
          <p className="text-xs font-medium text-[var(--text-primary)]">
            {hasExifDate === false
              ? 'Waktu dari file / AI (EXIF asli tidak ditemukan)'
              : 'Waktu otomatis terbaca dari foto'}
          </p>
          <button
            type="button"
            onClick={() => void handleSaveOrSharePhoto()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-primary)]"
          >
            {typeof navigator.share === 'function' ? (
              <Share2 className="h-3.5 w-3.5 text-[var(--accent)]" />
            ) : (
              <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
            )}
            <span>
              {photoSaved
                ? 'Foto Siap di Perangkat'
                : 'Simpan / Bagikan Foto (≤ 1 MB)'}
            </span>
          </button>
        </div>
      </div>

      {/* Auto-detected Prayer Type */}
      <section className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Jenis Ibadah
          </h2>
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)]">
            <Sparkles className="h-3 w-3" />
            {detectionReason}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {PRAYER_OPTIONS.map((option) => {
            const selected = jenisIbadah === option
            return (
              <motion.button
                key={option}
                type="button"
                whileTap={{ scale: motionTokens.scale.press }}
                transition={springs.snappy}
                onClick={() => onChangeJenisIbadah(option)}
                className={`min-h-[40px] rounded-xl border px-2 py-2 text-[11px] font-semibold transition-colors ${
                  selected
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {option}
              </motion.button>
            )
          })}
        </div>
      </section>

      {/* Date & Time */}
      <section className="grid grid-cols-2 gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Hari / Tanggal
          </span>
          <input
            type="date"
            value={tanggal}
            onChange={(e) => onChangeTanggal(e.target.value)}
            className="font-mono-nums min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Waktu Ibadah
          </span>
          <input
            type="time"
            value={waktu}
            onChange={(e) => onChangeWaktu(e.target.value)}
            className="font-mono-nums min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />
        </label>
      </section>

      {/* Student Profile (saved locally) */}
      <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Data Siswa (Tersimpan di HP)
        </h2>

        <input
          type="text"
          placeholder="Nama Lengkap Siswa"
          value={profile.namaSiswa}
          onChange={(e) =>
            onUpdateProfile({ ...profile, namaSiswa: e.target.value })
          }
          className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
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
            className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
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
            className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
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

      {/* Final Actions */}
      <div className="flex flex-col gap-2">
        <motion.button
          type="button"
          disabled={autoSubmitting}
          onClick={() => void handleAutoSubmit()}
          whileTap={{ scale: motionTokens.scale.press }}
          transition={springs.snappy}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-bold text-[var(--accent-fg)] shadow-lg disabled:opacity-60"
        >
          {autoSubmitting ? (
            <RefreshCw className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          <span>
            {autoSubmitting
              ? 'Mengirim Otomatis di Cloud (~30 detik)...'
              : hasCustomWorker
                ? 'Kirim Otomatis (Worker Kustom)'
                : 'Kirim Otomatis Sekarang (Cloud 24/7)'}
          </span>
        </motion.button>

        {autoStatus && (
          <div
            role="status"
            className={`rounded-xl border px-3 py-2 text-xs font-medium ${
              autoStatus.type === 'success'
                ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-amber-400/40 bg-amber-400/10 text-amber-400'
            }`}
          >
            {autoStatus.message}
          </div>
        )}

        <motion.a
          href={prefilledUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            if (activeBatchId) onMarkBatchSent(activeBatchId)
          }}
          whileTap={{ scale: motionTokens.scale.press }}
          transition={springs.snappy}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-sm font-bold text-[var(--text-primary)]"
        >
          <ExternalLink className="h-4 w-4" />
          <span>
            {isMapped
              ? 'Buka Google Form (Terisi Otomatis)'
              : 'Buka Google Form Sekolah'}
          </span>
        </motion.a>

        {activeBatchId && (
          <button
            type="button"
            onClick={() => onMarkBatchSent(activeBatchId)}
            className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border px-4 py-2 text-xs font-semibold ${
              isSentInBatch
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
            }`}
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {isSentInBatch
                ? 'Ditandai Sudah Dikirim'
                : 'Tandai Sudah Dikirim di Antrian'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => void handleCopySummary()}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
        >
          {copied ? (
            <>
              <Check className="h-4 w-4 text-[var(--accent)]" />
              <span>Ringkasan Data Tersalin</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4 text-[var(--text-muted)]" />
              <span>Salin Ringkasan Data</span>
            </>
          )}
        </button>

        <p className="px-1 text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
          Google Form dengan fitur <em>Add File</em> mewajibkan login Google di
          browser dan melarang upload file otomatis dari pihak ketiga — simpan
          foto ≤ 1 MB lalu tap <strong>Add File</strong> di tab Google Form.
        </p>
      </div>
    </div>
  )
}
