import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Palette,
  Smartphone,
  User,
  X,
} from 'lucide-react'
import {
  JENIS_KELAMIN_OPTIONS,
  KELAS_OPTIONS,
  type FormEntryMapping,
  type StudentProfile,
  type WorkerConfig,
} from '../types/ibadah'
import { THEMES, type ThemeId } from '../lib/themes'
import { motionTokens, springs } from '../lib/motionTokens'

const SERVICE_ACCOUNT_EMAIL =
  'sholat-cam-bot@bugscope-web-1162.iam.gserviceaccount.com'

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

function extractDocsId(raw: string): string {
  const clean = raw.trim()
  const match = clean.match(/\/document\/d\/([a-zA-Z0-9_-]+)/)
  return (match ? match[1] : clean).trim()
}

export function SettingsModal({
  open,
  onClose,
  profile,
  onChangeProfile,
  theme,
  onChangeTheme,
  workerConfig,
  onChangeWorkerConfig,
}: SettingsModalProps) {
  const [copiedBot, setCopiedBot] = useState(false)

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  const cleanDocsId = extractDocsId(workerConfig.googleDocsId || '')
  const docsUrl = cleanDocsId
    ? `https://docs.google.com/document/d/${cleanDocsId}/edit`
    : null

  const handleCopyBotEmail = async () => {
    try {
      if (!navigator.clipboard?.writeText) return
      await navigator.clipboard.writeText(SERVICE_ACCOUNT_EMAIL)
      setCopiedBot(true)
      window.setTimeout(() => setCopiedBot(false), 2000)
    } catch {
      // ignore clipboard denial silently
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center"
          onClick={onClose}
        >
          <motion.div
            key="settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.98 }}
            transition={springs.sheet}
            onClick={(e) => e.stopPropagation()}
            className="surface-card max-h-[86dvh] w-full max-w-lg overflow-y-auto rounded-[28px] p-5 text-[var(--text-primary)] shadow-2xl sm:p-6"
          >
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h2 id="settings-title" className="text-base font-bold tracking-tight">
                  Pengaturan SholatCam
                </h2>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Tema tampilan, koneksi Google Docs, &amp; profil siswa
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup pengaturan"
                onClick={onClose}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-6">
              {/* 1. Theme Switcher (3-Color Harmony Preview Cards) */}
              <section className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <Palette className="h-4 w-4 text-[var(--accent)]" />
                  <span>Tema Tampilan (3 Warna Utama)</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {THEMES.map((t) => {
                    const active = theme === t.id
                    return (
                      <motion.button
                        key={t.id}
                        type="button"
                        whileTap={{ scale: motionTokens.scale.subtlePress }}
                        transition={springs.snappy}
                        onClick={() => onChangeTheme(t.id)}
                        className={`relative flex flex-col gap-2 rounded-2xl border p-3 text-left transition-colors duration-150 ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-app)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          {/* Mini 3-color preview swatch */}
                          <div className="flex items-center gap-1">
                            <span
                              className="h-4 w-4 rounded-full ring-1 ring-[var(--border-strong)] shadow-xs"
                              style={{ backgroundColor: t.bgPreview }}
                            />
                            <span
                              className="-ml-1.5 h-4 w-4 rounded-full ring-1 ring-[var(--border-strong)] shadow-xs"
                              style={{ backgroundColor: t.surfacePreview }}
                            />
                            <span
                              className="-ml-1.5 h-4 w-4 rounded-full ring-1 ring-[var(--border-strong)] shadow-xs"
                              style={{ backgroundColor: t.swatch }}
                            />
                          </div>
                          {active && (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)]">
                              <Check className="h-3 w-3 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-[var(--text-primary)]">
                            {t.label}
                          </div>
                          <div className="text-[10px] leading-tight text-[var(--text-muted)]">
                            {t.subtitle}
                          </div>
                        </div>
                      </motion.button>
                    )
                  })}
                </div>
              </section>

              {/* 2. Google Docs Integration */}
              <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                    <FileText className="h-4 w-4 text-[var(--accent)]" />
                    <span>Integrasi Google Docs Jurnal</span>
                  </div>
                  {docsUrl && (
                    <a
                      href={docsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline"
                    >
                      <span>Buka Docs</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                  Tempel ID atau link lengkap Google Docs jurnalmu. Semua foto &amp;
                  riwayat sholat wajib otomatis tersinkron langsung ke tab Docs.
                </p>

                <input
                  type="text"
                  aria-label="Google Docs ID atau URL"
                  value={workerConfig.googleDocsId || ''}
                  onChange={(e) =>
                    onChangeWorkerConfig({
                      ...workerConfig,
                      googleDocsId: e.target.value,
                    })
                  }
                  placeholder="ID atau URL docs.google.com/document/d/..."
                  className="font-mono-nums min-h-[42px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />

                {cleanDocsId && (
                  <p className="font-mono-nums truncate text-[10.5px] text-[var(--accent)]">
                    ID Aktif: {cleanDocsId}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold text-[var(--text-muted)]">
                      Email Bot (Share sebagai Editor)
                    </p>
                    <p className="font-mono-nums truncate text-[10.5px] text-[var(--text-primary)]">
                      {SERVICE_ACCOUNT_EMAIL}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyBotEmail()}
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 text-[11px] font-semibold text-[var(--text-primary)]"
                  >
                    {copiedBot ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                </div>
              </section>

              {/* 3. Student Profile & Watermark Note */}
              <section className="space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <User className="h-4 w-4 text-[var(--accent)]" />
                  <span>Profil &amp; Watermark Kamera</span>
                </div>

                <input
                  type="text"
                  aria-label="Nama Lengkap Siswa"
                  value={profile.namaSiswa}
                  onChange={(e) =>
                    onChangeProfile({ ...profile, namaSiswa: e.target.value })
                  }
                  placeholder="Nama Lengkap Siswa"
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />

                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Kelas"
                    value={profile.kelas}
                    onChange={(e) =>
                      onChangeProfile({
                        ...profile,
                        kelas: e.target.value as StudentProfile['kelas'],
                      })
                    }
                    className="h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-0 text-xs font-medium leading-normal text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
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
                      onChangeProfile({
                        ...profile,
                        jenisKelamin: e.target.value as StudentProfile['jenisKelamin'],
                      })
                    }
                    className="h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-0 text-xs font-medium leading-normal text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    <option value="">Jenis Kelamin</option>
                    {JENIS_KELAMIN_OPTIONS.map((jk) => (
                      <option key={jk} value={jk}>
                        {jk}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="settings-watermark-note"
                    className="text-[11px] font-semibold text-[var(--text-muted)]"
                  >
                    Teks Note Watermark Kamera
                  </label>
                  <input
                    id="settings-watermark-note"
                    type="text"
                    value={profile.customNote}
                    onChange={(e) =>
                      onChangeProfile({ ...profile, customNote: e.target.value })
                    }
                    placeholder="Captured by GPS Map Hanan"
                    className="min-h-[42px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </section>

              {/* 4. iPhone PWA Install Guide */}
              <section className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                  <Smartphone className="h-4 w-4 text-[var(--accent)]" />
                  <span>Install sebagai Aplikasi (iPhone PWA)</span>
                </div>
                <ol className="list-inside list-decimal space-y-1 text-[11px] text-[var(--text-muted)]">
                  <li>Buka <strong>sholat.naan.my.id</strong> di Safari iPhone.</li>
                  <li>Ketuk ikon Share (kotak dengan panah ke atas).</li>
                  <li>
                    Pilih <strong>Add to Home Screen</strong> agar notifikasi &amp;
                    layar penuh aktif.
                  </li>
                </ol>
              </section>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
