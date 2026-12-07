import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Palette,
  Smartphone,
  User,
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
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const closeBtnRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return
    const previousFocus = document.activeElement as HTMLElement | null
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 0)

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
        return
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        )
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleKey)
      previousFocus?.focus?.()
    }
  }, [open, onClose])

  if (typeof document === 'undefined') return null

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
      // ignore clipboard denial
    }
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={onClose}
        >
          <motion.div
            ref={dialogRef}
            key="settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            initial={{ opacity: 0, y: 36 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={springs.sheet}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)] shadow-2xl sm:rounded-[28px]"
          >
            {/* iOS Sheet Grabber & Navigation Bar */}
            <div className="shrink-0 border-b border-[var(--separator)] bg-[var(--bg-surface)] px-5 pb-3.5 pt-2.5">
              <div className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-[var(--border-strong)] sm:hidden" />
              <div className="relative flex items-center justify-center">
                <h2
                  id="settings-title"
                  className="font-display text-[17px] font-bold tracking-[-0.02em]"
                >
                  Pengaturan
                </h2>
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={onClose}
                  className="absolute right-0 min-h-[36px] cursor-pointer rounded-full px-2.5 text-[14px] font-bold text-[var(--accent)] transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  Selesai
                </button>
              </div>
            </div>

            {/* Scrollable iOS Inset Grouped Content */}
            <div className="flex-1 space-y-6 overflow-y-auto p-5">
              {/* 1. Theme Switcher (60-30-10 Proportional Preview) */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
                    <Palette aria-hidden="true" className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Tema 60 · 30 · 10</span>
                  </div>
                  <span className="font-mono-nums hidden text-[10.5px] text-[var(--text-muted)] sm:inline">
                    60% Base · 30% Surface · 10% Accent
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {THEMES.map((t) => {
                    const active = theme === t.id
                    return (
                      <motion.button
                        key={t.id}
                        type="button"
                        aria-pressed={active}
                        whileTap={{ scale: motionTokens.scale.subtlePress }}
                        transition={springs.snappy}
                        onClick={() => onChangeTheme(t.id)}
                        className={`flex cursor-pointer flex-col gap-2.5 rounded-2xl border p-3.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--bg-surface)] ring-1 ring-[var(--accent)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {/* Proportional 60 / 30 / 10 Color Bar */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex h-3 flex-1 overflow-hidden rounded-full ring-1 ring-[var(--border-strong)]">
                            <span
                              style={{ width: '60%', backgroundColor: t.base60 }}
                              title={`60% Base (${t.base60})`}
                            />
                            <span
                              style={{ width: '30%', backgroundColor: t.surface30 }}
                              title={`30% Surface (${t.surface30})`}
                            />
                            <span
                              style={{ width: '10%', backgroundColor: t.accent10 }}
                              title={`10% Accent (${t.accent10})`}
                            />
                          </div>
                          {active && (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)]">
                              <Check aria-hidden="true" className="h-3 w-3 stroke-[3]" />
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="font-display text-[13.5px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
                            {t.label}
                          </div>
                          <div className="mt-0.5 text-[10.5px] leading-snug text-[var(--text-muted)]">
                            {t.subtitle}
                          </div>
                        </div>
                      </motion.button>
                    )
                  })}
                </div>
              </section>

              {/* 2. Google Docs Integration */}
              <section className="space-y-2">
                <div className="flex items-center justify-between px-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
                    <FileText aria-hidden="true" className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>Integrasi Google Docs</span>
                  </div>
                  {docsUrl && (
                    <a
                      href={docsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      <span>Buka Docs</span>
                      <ExternalLink aria-hidden="true" className="h-3 w-3" />
                    </a>
                  )}
                </div>

                <div className="ios-group space-y-3 p-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="settings-docs-id"
                      className="block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      ID atau Link Google Docs Jurnal
                    </label>
                    <input
                      id="settings-docs-id"
                      type="text"
                      value={workerConfig.googleDocsId || ''}
                      onChange={(e) =>
                        onChangeWorkerConfig({
                          ...workerConfig,
                          googleDocsId: e.target.value,
                        })
                      }
                      placeholder="https://docs.google.com/document/d/..."
                      className="font-mono-nums min-h-[42px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
                    />
                    {cleanDocsId && (
                      <p className="font-mono-nums truncate text-[11px] font-medium text-[var(--success)]">
                        ID Aktif: {cleanDocsId}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[var(--separator)] pt-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                        Email Bot (Share sebagai Editor)
                      </p>
                      <p className="font-mono-nums truncate text-[11px] text-[var(--text-primary)]">
                        {SERVICE_ACCOUNT_EMAIL}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyBotEmail()}
                      className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-[var(--bg-fill)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-fill-active)]"
                    >
                      {copiedBot ? (
                        <>
                          <Check aria-hidden="true" className="h-3.5 w-3.5 text-[var(--success)]" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy aria-hidden="true" className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </section>

              {/* 3. Student Profile & Watermark */}
              <section className="space-y-2">
                <div className="flex items-center gap-1.5 px-2 text-xs font-semibold text-[var(--text-muted)]">
                  <User aria-hidden="true" className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>Profil &amp; Watermark Kamera</span>
                </div>

                <div className="ios-group space-y-3 p-4">
                  <input
                    type="text"
                    aria-label="Nama Lengkap Siswa"
                    value={profile.namaSiswa}
                    onChange={(e) =>
                      onChangeProfile({ ...profile, namaSiswa: e.target.value })
                    }
                    placeholder="Nama Lengkap Siswa"
                    className="min-h-[42px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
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
                        onChangeProfile({
                          ...profile,
                          jenisKelamin: e.target
                            .value as StudentProfile['jenisKelamin'],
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

                  <div className="space-y-1.5 border-t border-[var(--separator)] pt-3">
                    <label
                      htmlFor="settings-watermark-note"
                      className="block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Teks Note Watermark Kamera
                    </label>
                    <input
                      id="settings-watermark-note"
                      type="text"
                      value={profile.customNote}
                      onChange={(e) =>
                        onChangeProfile({
                          ...profile,
                          customNote: e.target.value,
                        })
                      }
                      placeholder="Captured by GPS Map Hanan"
                      className="min-h-[42px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
                    />
                  </div>
                </div>
              </section>

              {/* 4. iPhone PWA Install Guide */}
              <section className="space-y-2 pb-2">
                <div className="flex items-center gap-1.5 px-2 text-xs font-semibold text-[var(--text-muted)]">
                  <Smartphone aria-hidden="true" className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>Pasang di Layar Utama iPhone</span>
                </div>
                <div className="ios-group p-4">
                  <ol className="list-inside list-decimal space-y-1.5 text-xs text-[var(--text-secondary)]">
                    <li>
                      Buka <strong>sholat.naan.my.id</strong> di Safari iPhone.
                    </li>
                    <li>Ketuk ikon Share di bagian bawah layar.</li>
                    <li>
                      Pilih <strong>Add to Home Screen</strong> untuk layar penuh &amp;
                      notifikasi adzan.
                    </li>
                  </ol>
                </div>
              </section>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
