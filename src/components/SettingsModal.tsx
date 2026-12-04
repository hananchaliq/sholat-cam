import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { X, Link2, Smartphone, Palette, Bot } from 'lucide-react'
import type { FormEntryMapping, StudentProfile, WorkerConfig } from '../types/ibadah'
import { extractEntryIdsFromUrl } from '../lib/googleFormHelper'
import { THEMES, type ThemeId } from '../lib/themes'
import { springs } from '../lib/motionTokens'

interface SettingsModalProps {
  open: boolean
  onClose: () => void
  profile: StudentProfile
  onChangeProfile: (next: StudentProfile) => void
  mapping: FormEntryMapping
  onChangeMapping: (next: FormEntryMapping) => void
  theme: ThemeId
  onChangeTheme: (next: ThemeId) => void
  workerConfig: WorkerConfig
  onChangeWorkerConfig: (next: WorkerConfig) => void
}

export function SettingsModal({
  open,
  onClose,
  profile,
  onChangeProfile,
  mapping,
  onChangeMapping,
  theme,
  onChangeTheme,
  workerConfig,
  onChangeWorkerConfig,
}: SettingsModalProps) {
  const [pasteUrl, setPasteUrl] = useState('')
  const [parseMessage, setParseMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  const handleParsePrefilledUrl = () => {
    const keys = extractEntryIdsFromUrl(pasteUrl)
    if (keys.length === 0) {
      setParseMessage('Tidak ditemukan parameter entry.* pada link tersebut.')
      return
    }
    onChangeMapping({
      namaSiswa: keys[0] ?? mapping.namaSiswa,
      kelas: keys[1] ?? mapping.kelas,
      jenisKelamin: keys[2] ?? mapping.jenisKelamin,
      hariTanggal: keys[3] ?? mapping.hariTanggal,
      waktuIbadah: keys[4] ?? mapping.waktuIbadah,
      jenisIbadah: keys[5] ?? mapping.jenisIbadah,
    })
    setParseMessage(`Berhasil memetakan ${keys.length} kolom dari link!`)
    setPasteUrl('')
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-xs sm:items-center"
          onClick={onClose}
        >
          <motion.div
            key="settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={springs.smooth}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)] shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 id="settings-title" className="text-base font-bold">
                Pengaturan SholatCam
              </h2>
              <button
                type="button"
                aria-label="Tutup pengaturan"
                onClick={onClose}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5">
              {/* Theme Switcher */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
                  <Palette className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Tema Tampilan</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {THEMES.map((t) => {
                    const active = theme === t.id
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onChangeTheme(t.id)}
                        className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)]'
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/20"
                          style={{ backgroundColor: t.swatch }}
                        />
                        <span className="truncate">{t.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Custom Note for Watermark */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--text-muted)]">
                  Teks Note Watermark Kamera
                </label>
                <input
                  type="text"
                  value={profile.customNote}
                  onChange={(e) =>
                    onChangeProfile({ ...profile, customNote: e.target.value })
                  }
                  placeholder="Captured by GPS Map Camera"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              {/* Google Form Pre-fill Mapping */}
              <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent)]">
                  <Link2 className="h-4 w-4" />
                  <span>Auto-Fill Kolom Google Form</span>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                  Tempel link <em>Pre-filled</em> dari Google Form sekolah sekali
                  saja agar kolom Nama, Kelas, Tanggal, Waktu &amp; Jenis Ibadah
                  otomatis terisi saat dibuka.
                </p>

                <div className="flex gap-2">
                  <input
                    type="url"
                    value={pasteUrl}
                    onChange={(e) => setPasteUrl(e.target.value)}
                    placeholder="https://docs.google.com/forms/...&entry.123=..."
                    className="min-h-[40px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleParsePrefilledUrl}
                    className="min-h-[40px] rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-fg)]"
                  >
                    Ekstrak
                  </button>
                </div>

                {parseMessage && (
                  <p className="text-[11px] text-[var(--accent)]">{parseMessage}</p>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  {(
                    [
                      ['namaSiswa', 'Nama Siswa'],
                      ['kelas', 'Kelas'],
                      ['jenisKelamin', 'Jenis Kelamin'],
                      ['hariTanggal', 'Hari/Tanggal'],
                      ['waktuIbadah', 'Waktu Ibadah'],
                      ['jenisIbadah', 'Jenis Ibadah'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex flex-col gap-1">
                      <span className="text-[var(--text-muted)]">{label}</span>
                      <input
                        type="text"
                        value={mapping[key]}
                        placeholder="entry.xxxxxx"
                        onChange={(e) =>
                          onChangeMapping({ ...mapping, [key]: e.target.value })
                        }
                        className="font-mono-nums min-h-[36px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Auto-Submit Worker (Playwright) */}
              <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent)]">
                  <Bot className="h-4 w-4" />
                  <span>1-Klik Kirim Otomatis (Worker)</span>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                  Jalankan folder <code>worker/</code> gratis di PC/VPS untuk
                  mengirim langsung ke Google Form di belakang layar tanpa buka
                  halaman form.
                </p>
                <input
                  type="url"
                  value={workerConfig.workerUrl}
                  onChange={(e) =>
                    onChangeWorkerConfig({
                      ...workerConfig,
                      workerUrl: e.target.value,
                    })
                  }
                  placeholder="http://localhost:8787 atau URL tunnel"
                  className="font-mono-nums min-h-[40px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <input
                  type="password"
                  value={workerConfig.workerSecret}
                  onChange={(e) =>
                    onChangeWorkerConfig({
                      ...workerConfig,
                      workerSecret: e.target.value,
                    })
                  }
                  placeholder="Worker Secret (opsional)"
                  className="min-h-[40px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <input
                  type="text"
                  value={workerConfig.googleDocsId || ''}
                  onChange={(e) =>
                    onChangeWorkerConfig({
                      ...workerConfig,
                      googleDocsId: e.target.value,
                    })
                  }
                  placeholder="Google Docs ID (isi jika kirim ke Jurnal Docs)"
                  className="font-mono-nums min-h-[40px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              {/* iPhone PWA Install Guide */}
              <div className="space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <Smartphone className="h-4 w-4 text-[var(--accent)]" />
                  <span>Cara Install di iPhone (PWA)</span>
                </div>
                <ol className="list-inside list-decimal space-y-1 text-[11px] text-[var(--text-muted)]">
                  <li>Buka web ini di Safari iPhone.</li>
                  <li>Ketuk ikon Share (kotak dengan panah ke atas).</li>
                  <li>
                    Pilih <strong>Add to Home Screen</strong>.
                  </li>
                </ol>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
