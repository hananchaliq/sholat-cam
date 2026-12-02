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
} from 'lucide-react'
import {
  JENIS_KELAMIN_OPTIONS,
  KELAS_OPTIONS,
  PRAYER_OPTIONS,
  type FormEntryMapping,
  type PrayerType,
  type ProcessedPhoto,
  type StudentProfile,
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
}: SubmissionSheetProps) {
  const [copied, setCopied] = useState(false)
  const [photoSaved, setPhotoSaved] = useState(false)

  if (!photo) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-[#121816] p-8 text-center">
        <Camera className="h-9 w-9 text-[#9BA8A2]" />
        <p className="text-sm font-semibold text-[#F4F7F5]">
          Belum ada foto dipilih
        </p>
        <p className="max-w-xs text-xs text-[#9BA8A2]">
          Ambil foto langsung di tab Kamera atau pilih foto sholat dari tab
          Galeri terlebih dahulu.
        </p>
        <button
          type="button"
          onClick={onBackToCamera}
          className="mt-1 min-h-[44px] rounded-xl bg-emerald-400 px-5 py-2.5 text-xs font-semibold text-[#0B0F0E]"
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
        // User cancelled share or unsupported, fall back to download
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

  return (
    <div className="flex flex-col gap-4 pb-4">
      {/* Photo preview + compression proof */}
      <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#121816] p-3">
        <img
          src={photo.dataUrl}
          alt="Preview dokumentasi sholat"
          className="h-24 w-20 shrink-0 rounded-xl object-cover"
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono-nums rounded-md bg-emerald-400/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
              {sizeKb} KB / 1024 KB
            </span>
            <span className="rounded-md bg-white/8 px-2 py-0.5 text-[10px] text-[#9BA8A2]">
              {photo.source === 'camera' ? 'Kamera GPS' : 'Galeri'}
            </span>
          </div>
          <p className="text-xs font-medium text-[#F4F7F5]">
            {hasExifDate === false
              ? 'Waktu diambil dari timestamp file (EXIF tidak ditemukan)'
              : 'Waktu otomatis terbaca dari foto'}
          </p>
          <button
            type="button"
            onClick={() => void handleSaveOrSharePhoto()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-[#F4F7F5] transition-colors hover:bg-white/10"
          >
            {typeof navigator.share === 'function' ? (
              <Share2 className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Download className="h-3.5 w-3.5 text-emerald-400" />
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
      <section className="space-y-2 rounded-2xl border border-white/10 bg-[#121816] p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9BA8A2]">
            Jenis Ibadah
          </h2>
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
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
                    ? 'border-emerald-400 bg-emerald-400 text-[#0B0F0E]'
                    : 'border-white/10 bg-[#0B0F0E] text-[#9BA8A2] hover:text-[#F4F7F5]'
                }`}
              >
                {option}
              </motion.button>
            )
          })}
        </div>
      </section>

      {/* Date & Time */}
      <section className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-[#121816] p-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9BA8A2]">
            Hari / Tanggal
          </span>
          <input
            type="date"
            value={tanggal}
            onChange={(e) => onChangeTanggal(e.target.value)}
            className="font-mono-nums min-h-[44px] rounded-xl border border-white/12 bg-[#0B0F0E] px-3 text-sm text-[#F4F7F5] focus:border-emerald-400 focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9BA8A2]">
            Waktu Ibadah
          </span>
          <input
            type="time"
            value={waktu}
            onChange={(e) => onChangeWaktu(e.target.value)}
            className="font-mono-nums min-h-[44px] rounded-xl border border-white/12 bg-[#0B0F0E] px-3 text-sm text-[#F4F7F5] focus:border-emerald-400 focus:outline-none"
          />
        </label>
      </section>

      {/* Student Profile (saved locally) */}
      <section className="space-y-3 rounded-2xl border border-white/10 bg-[#121816] p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9BA8A2]">
          Data Siswa (Tersimpan di HP)
        </h2>

        <input
          type="text"
          placeholder="Nama Lengkap Siswa"
          value={profile.namaSiswa}
          onChange={(e) =>
            onUpdateProfile({ ...profile, namaSiswa: e.target.value })
          }
          className="min-h-[44px] w-full rounded-xl border border-white/12 bg-[#0B0F0E] px-3 text-sm text-[#F4F7F5] placeholder:text-[#64716B] focus:border-emerald-400 focus:outline-none"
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
            className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0F0E] px-3 text-xs font-medium text-[#F4F7F5] focus:border-emerald-400 focus:outline-none"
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
            className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0F0E] px-3 text-xs font-medium text-[#F4F7F5] focus:border-emerald-400 focus:outline-none"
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
        <motion.a
          href={prefilledUrl}
          target="_blank"
          rel="noopener noreferrer"
          whileTap={{ scale: motionTokens.scale.press }}
          transition={springs.snappy}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-400 px-4 py-3 text-sm font-bold text-[#0B0F0E] shadow-lg shadow-emerald-950/40"
        >
          <ExternalLink className="h-4 w-4" />
          <span>
            {isMapped
              ? 'Buka Google Form (Terisi Otomatis)'
              : 'Buka Google Form Sekolah'}
          </span>
        </motion.a>

        <button
          type="button"
          onClick={() => void handleCopySummary()}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-white/12 bg-[#121816] px-4 py-2.5 text-xs font-semibold text-[#F4F7F5] transition-colors hover:bg-white/5"
        >
          {copied ? (
            <>
              <Check className="h-4 w-4 text-emerald-400" />
              <span>Ringkasan Data Tersalin</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4 text-[#9BA8A2]" />
              <span>Salin Ringkasan Data</span>
            </>
          )}
        </button>

        <p className="px-1 text-center text-[11px] text-[#9BA8A2]">
          {isMapped
            ? 'Setelah Google Form terbuka, tap Add File dan pilih foto yang sudah disimpan.'
            : 'Tips: Atur mapping entry ID di Pengaturan (ikon gerigi) agar semua kolom Google Form otomatis terisi.'}
        </p>
      </div>
    </div>
  )
}
