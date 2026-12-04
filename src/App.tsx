import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import {
  Cloud,
  Download,
  ExternalLink,
  Palette,
  RefreshCw,
  Settings,
} from 'lucide-react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ToastBanner, type ToastMessage } from './components/ToastBanner'
import { SholatCamLogo } from './components/SholatCamLogo'
import { SplashEntrance } from './components/SplashEntrance'
import { PinLockScreen } from './components/PinLockScreen'
import { ModeTabs, type AppMode } from './components/ModeTabs'
import { SchedulePanel } from './components/SchedulePanel'
import { CameraViewfinder } from './components/CameraViewfinder'
import { GalleryPicker } from './components/GalleryPicker'
import { SubmissionSheet } from './components/SubmissionSheet'
import { SettingsModal } from './components/SettingsModal'
import {
  detectPrayerType,
  formatDateInput,
  formatTimeInput,
} from './lib/prayerDetector'
import {
  loadFormMapping,
  loadProfile,
  loadWorkerConfig,
  saveFormMapping,
  saveProfile,
  saveWorkerConfig,
} from './lib/storage'
import {
  THEMES,
  applyThemeToDocument,
  loadTheme,
  saveTheme,
  type ThemeId,
} from './lib/themes'
import { fetchDocsHistory, type PrayerHistoryMap } from './lib/historyService'
import type { BatchPhotoItem } from './lib/batchAnalyzer'
import { motionTokens, panelVariants, springs } from './lib/motionTokens'
import type {
  FormEntryMapping,
  PrayerType,
  ProcessedPhoto,
  StudentProfile,
  WorkerConfig,
} from './types/ibadah'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const MODE_META: Record<AppMode, { title: string; subtitle: string }> = {
  schedule: {
    title: 'Jadwal & Jurnal Harian',
    subtitle: 'Pantau 5 sholat wajib tersinkron langsung dengan tab Google Docs.',
  },
  camera: {
    title: 'Kamera GPS Watermark',
    subtitle: 'Ambil dokumentasi sholat lengkap dengan koordinat, peta, dan jam akurat.',
  },
  gallery: {
    title: 'Import & Edit Massal',
    subtitle: 'Analisis watermark otomatis via AI Gemini, edit inline, dan kirim sekaligus.',
  },
  submit: {
    title: 'Tinjau & Kirim ke Docs',
    subtitle: 'Periksa foto, waktu 24 jam, dan catatan sebelum masuk ke jurnal.',
  },
}

function extractDocsId(raw?: string): string {
  const clean = (raw || '').trim()
  const match = clean.match(/\/document\/d\/([a-zA-Z0-9_-]+)/)
  return (match ? match[1] : clean).trim()
}

export function App() {
  const [showSplash, setShowSplash] = useState(true)
  const [unlocked, setUnlocked] = useState(false)
  const [mode, setMode] = useState<AppMode>('schedule')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [theme, setTheme] = useState<ThemeId>(() => loadTheme())

  const [profile, setProfile] = useState<StudentProfile>(() => loadProfile())
  const [mapping, setMapping] = useState<FormEntryMapping>(() => loadFormMapping())
  const [workerConfig, setWorkerConfig] = useState<WorkerConfig>(() =>
    loadWorkerConfig()
  )

  const [history, setHistory] = useState<PrayerHistoryMap>({})
  const [syncingCloud, setSyncingCloud] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const [batchItems, setBatchItems] = useState<BatchPhotoItem[]>([])
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null)

  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null)
  const [hasExifDate, setHasExifDate] = useState<boolean | null>(null)

  const initialDate = new Date()
  const initialDetection = detectPrayerType(initialDate)

  const [tanggal, setTanggal] = useState(() => formatDateInput(initialDate))
  const [waktu, setWaktu] = useState(() => formatTimeInput(initialDate))
  const [jenisIbadah, setJenisIbadah] = useState<PrayerType>(
    initialDetection.prayer === "SHALAT JUM'AT" ? 'DZUHUR' : initialDetection.prayer
  )
  const [detectionReason, setDetectionReason] = useState(
    initialDetection.reason
  )

  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null)

  const showToast = useCallback(
    (type: ToastMessage['type'], text: string) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
      setToast({ id: Date.now(), type, text })
      toastTimerRef.current = window.setTimeout(() => setToast(null), 3200)
    },
    []
  )

  useEffect(() => {
    applyThemeToDocument(theme)
  }, [theme])

  const syncSeqRef = useRef(0)

  const refreshCloudHistory = useCallback(
    async (notifyUser = false) => {
      const seq = ++syncSeqRef.current
      setSyncingCloud(true)
      const docsId = extractDocsId(workerConfig.googleDocsId)
      if (docsId.length >= 15) {
        let docsHistory = await fetchDocsHistory(docsId)
        if (!docsHistory && syncSeqRef.current === seq) {
          docsHistory = await fetchDocsHistory(docsId)
        }
        if (syncSeqRef.current !== seq) return
        if (docsHistory) {
          setHistory(docsHistory)
          if (notifyUser) showToast('success', 'Riwayat berhasil disinkronkan dari Google Docs')
        } else if (notifyUser) {
          showToast('error', 'Gagal mengambil data dari Google Docs')
        }
      }
      if (syncSeqRef.current === seq) {
        setSyncingCloud(false)
      }
    },
    [workerConfig.googleDocsId, showToast]
  )

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshCloudHistory(false)
    }, 450)
    return () => window.clearTimeout(timer)
  }, [refreshCloudHistory])

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const updatePrayerRecord = (
    dateStr: string,
    prayer: PrayerType,
    timeStr: string,
    source: 'auto' | 'manual',
    checked: boolean
  ) => {
    const key: PrayerType = prayer === "SHALAT JUM'AT" ? 'DZUHUR' : prayer
    setHistory((prev) => {
      const nextDay = { ...(prev[dateStr] ?? {}) }
      if (checked) {
        nextDay[key] = {
          sentAt: new Date().toISOString(),
          waktu: timeStr,
          source,
        }
      } else {
        delete nextDay[key]
        delete nextDay[prayer]
      }
      const next: PrayerHistoryMap = { ...prev, [dateStr]: nextDay }
      if (Object.keys(nextDay).length === 0) delete next[dateStr]
      return next
    })

    // Re-sync from Google Docs (single source of truth) shortly after a change
    window.setTimeout(() => void refreshCloudHistory(false), 2500)
  }

  const handleChangeTheme = (next: ThemeId) => {
    setTheme(next)
    saveTheme(next)
    const found = THEMES.find((t) => t.id === next)
    if (found) showToast('info', `Tema: ${found.label}`)
  }

  const handleCycleTheme = () => {
    const idx = THEMES.findIndex((t) => t.id === theme)
    const next = THEMES[(idx + 1) % THEMES.length]
    handleChangeTheme(next.id)
  }

  const handleUpdateProfile = (next: StudentProfile) => {
    setProfile(next)
    saveProfile(next)
  }

  const handleUpdateMapping = (next: FormEntryMapping) => {
    setMapping(next)
    saveFormMapping(next)
  }

  const handleUpdateWorkerConfig = (next: WorkerConfig) => {
    setWorkerConfig(next)
    saveWorkerConfig(next)
  }

  const handleCameraCaptured = (processed: ProcessedPhoto) => {
    const detected = detectPrayerType(processed.capturedAt)
    setActiveBatchId(null)
    setPhoto(processed)
    setHasExifDate(null)
    setTanggal(formatDateInput(processed.capturedAt))
    setWaktu(formatTimeInput(processed.capturedAt))
    setJenisIbadah(
      detected.prayer === "SHALAT JUM'AT" ? 'DZUHUR' : detected.prayer
    )
    setDetectionReason(detected.reason)
    setMode('submit')
  }

  const handleSelectBatchItem = (item: BatchPhotoItem) => {
    setActiveBatchId(item.id)
    setPhoto(item.photo)
    setHasExifDate(item.hasExifDate)
    setTanggal(item.tanggal)
    setWaktu(item.waktu)
    setJenisIbadah(
      item.jenisIbadah === "SHALAT JUM'AT" ? 'DZUHUR' : item.jenisIbadah
    )
    setDetectionReason(item.aiReason || item.detectionReason)
    setMode('submit')
  }

  const handleMarkBatchSent = (id: string) => {
    setBatchItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, sent: true } : item))
    )
  }

  const handleTimeManualChange = (nextTime: string) => {
    setWaktu(nextTime)
    const [hh, mm] = nextTime.split(':').map(Number)
    if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
      const [y, m, d] = tanggal.split('-').map(Number)
      const parsed = new Date(y || 2026, (m || 1) - 1, d || 1, hh, mm)
      const detected = detectPrayerType(parsed)
      setJenisIbadah(
        detected.prayer === "SHALAT JUM'AT" ? 'DZUHUR' : detected.prayer
      )
      setDetectionReason(detected.reason)
    }
  }

  const handleInstallClick = async () => {
    if (!installPrompt) {
      setSettingsOpen(true)
      return
    }
    await installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }

  const activeBatchItem = batchItems.find((b) => b.id === activeBatchId)
  const activeThemeMeta = THEMES.find((t) => t.id === theme) ?? THEMES[0]
  const cleanDocsId = extractDocsId(workerConfig.googleDocsId)
  const docsUrl = cleanDocsId
    ? `https://docs.google.com/document/d/${cleanDocsId}/edit`
    : null

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

        <AnimatePresence mode="wait">
          {showSplash ? (
            <SplashEntrance
              key="splash"
              onComplete={() => setShowSplash(false)}
            />
          ) : !unlocked ? (
            <PinLockScreen
              key="pin-lock"
              expectedPin="10101"
              onUnlock={() => setUnlocked(true)}
            />
          ) : (
            <motion.div
              key="main-app"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={springs.smooth}
              className="min-h-dvh bg-[var(--bg-app)] text-[var(--text-primary)]"
            >
              {/* Mobile Sticky Glass Top Header (< lg) */}
              <header className="safe-top surface-glass sticky top-0 z-30 border-x-0 border-t-0 px-4 pb-2.5 lg:hidden">
                <div className="mx-auto flex max-w-md items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <SholatCamLogo
                      size={36}
                      animate={false}
                      className="shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h1 className="text-[15px] font-bold tracking-tight text-[var(--text-primary)]">
                          SholatCam
                        </h1>
                        <span
                          title={
                            syncingCloud
                              ? 'Menyinkronkan Google Docs'
                              : 'Terhubung ke Google Docs'
                          }
                          className={`h-1.5 w-1.5 rounded-full ${
                            syncingCloud
                              ? 'animate-pulse bg-amber-400'
                              : 'bg-[var(--accent)]'
                          }`}
                        />
                      </div>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        {profile.namaSiswa
                          ? `${profile.namaSiswa}${profile.kelas ? ` · ${profile.kelas}` : ''}`
                          : 'sholat.naan.my.id'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {installPrompt && (
                      <button
                        type="button"
                        onClick={() => void handleInstallClick()}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[var(--accent-ring)] bg-[var(--accent-soft)] px-2.5 text-[11px] font-bold text-[var(--accent)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Install</span>
                      </button>
                    )}
                    <motion.button
                      type="button"
                      aria-label="Ganti tema tampilan"
                      title={`Tema: ${activeThemeMeta.label}`}
                      whileTap={{ scale: motionTokens.scale.press }}
                      transition={springs.snappy}
                      onClick={handleCycleTheme}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                    >
                      <Palette className="h-[18px] w-[18px]" />
                    </motion.button>
                    <motion.button
                      type="button"
                      aria-label="Buka pengaturan"
                      whileTap={{ scale: motionTokens.scale.press }}
                      transition={springs.snappy}
                      onClick={() => setSettingsOpen(true)}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                    >
                      <Settings className="h-[18px] w-[18px]" />
                    </motion.button>
                  </div>
                </div>
              </header>

              {/* Adaptive Two-Column Desktop Shell + Centered Mobile Workspace */}
              <div className="mx-auto flex w-full max-w-6xl gap-6 px-4 pb-28 pt-4 lg:px-8 lg:pb-10 lg:pt-6">
                {/* Desktop Persistent Studio Sidebar (lg+) */}
                <aside className="hidden w-[252px] shrink-0 lg:block">
                  <div className="surface-card sticky top-6 flex flex-col justify-between gap-6 rounded-[28px] p-4">
                    <div className="space-y-5">
                      {/* Brand Identity */}
                      <div className="flex items-center gap-3 px-1 pt-0.5">
                        <SholatCamLogo
                          size={42}
                          animate={false}
                          className="shrink-0"
                        />
                        <div className="min-w-0">
                          <h1 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
                            Sholat<span className="text-[var(--accent)]">Cam</span>
                          </h1>
                          <p className="font-mono-nums truncate text-[10.5px] text-[var(--text-muted)]">
                            sholat.naan.my.id
                          </p>
                        </div>
                      </div>

                      {/* Navigation Rail */}
                      <ModeTabs
                        variant="desktop"
                        mode={mode}
                        onChange={setMode}
                        hasPhoto={Boolean(photo)}
                        batchCount={batchItems.length}
                      />
                    </div>

                    {/* Sidebar Footer: Docs Link + Theme + Settings */}
                    <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
                      {docsUrl && (
                        <a
                          href={docsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-[40px] items-center justify-between gap-2 rounded-xl border border-[var(--accent-ring)] bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Cloud className="h-3.5 w-3.5" />
                            <span>Jurnal Google Docs</span>
                          </span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        </a>
                      )}

                      <div className="grid grid-cols-2 gap-1.5">
                        <motion.button
                          type="button"
                          whileTap={{ scale: motionTokens.scale.press }}
                          transition={springs.snappy}
                          onClick={handleCycleTheme}
                          className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-ring)]"
                        >
                          <Palette className="h-3.5 w-3.5 text-[var(--accent)]" />
                          <span className="truncate">Tema</span>
                        </motion.button>

                        <motion.button
                          type="button"
                          whileTap={{ scale: motionTokens.scale.press }}
                          transition={springs.snappy}
                          onClick={() => setSettingsOpen(true)}
                          className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-ring)]"
                        >
                          <Settings className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          <span>Setelan</span>
                        </motion.button>
                      </div>

                      {installPrompt && (
                        <button
                          type="button"
                          onClick={() => void handleInstallClick()}
                          className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-semibold text-[var(--text-primary)]"
                        >
                          <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
                          <span>Install Aplikasi</span>
                        </button>
                      )}

                      {profile.namaSiswa && (
                        <div className="rounded-xl bg-[var(--bg-app)] px-3 py-2">
                          <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                            {profile.namaSiswa}
                          </p>
                          <p className="truncate text-[10.5px] text-[var(--text-muted)]">
                            {profile.kelas || 'Siswa'} · {activeThemeMeta.label}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </aside>

                {/* Main Active Workspace */}
                <main className="mx-auto w-full max-w-md flex-1 lg:max-w-none">
                  {/* Desktop Contextual Workspace Header */}
                  <div className="mb-5 hidden items-end justify-between gap-4 lg:flex">
                    <div>
                      <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                        {MODE_META[mode].title}
                      </h2>
                      <p className="text-xs text-[var(--text-muted)]">
                        {MODE_META[mode].subtitle}
                      </p>
                    </div>
                    <motion.button
                      type="button"
                      whileTap={{ scale: motionTokens.scale.press }}
                      transition={springs.snappy}
                      disabled={syncingCloud}
                      onClick={() => void refreshCloudHistory(true)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-ring)] disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 text-[var(--accent)] ${
                          syncingCloud ? 'animate-spin' : ''
                        }`}
                      />
                      <span>{syncingCloud ? 'Menyinkron...' : 'Sync Docs'}</span>
                    </motion.button>
                  </div>

                  <AnimatePresence mode="wait">
                    {mode === 'schedule' && (
                      <motion.div
                        key="mode-schedule"
                        variants={panelVariants}
                        initial="initial"
                        animate="animate"
                        exit="exit"
                      >
                        <SchedulePanel
                          history={history}
                          syncingCloud={syncingCloud}
                          googleDocsId={workerConfig.googleDocsId}
                          onRefreshCloud={() => void refreshCloudHistory(true)}
                          onOpenCamera={() => setMode('camera')}
                          onTogglePrayer={(d, p, w, checked) =>
                            updatePrayerRecord(d, p, w, 'manual', checked)
                          }
                        />
                      </motion.div>
                    )}

                    {mode === 'camera' && (
                      <motion.div
                        key="mode-camera"
                        variants={panelVariants}
                        initial="initial"
                        animate="animate"
                        exit="exit"
                      >
                        <CameraViewfinder
                          note={profile.customNote}
                          onCaptured={handleCameraCaptured}
                          onSwitchToGallery={() => setMode('gallery')}
                        />
                      </motion.div>
                    )}

                    {mode === 'gallery' && (
                      <motion.div
                        key="mode-gallery"
                        variants={panelVariants}
                        initial="initial"
                        animate="animate"
                        exit="exit"
                      >
                        <GalleryPicker
                          profile={profile}
                          workerConfig={workerConfig}
                          history={history}
                          batchItems={batchItems}
                          onUpdateBatch={setBatchItems}
                          onHistoryLoaded={setHistory}
                          onSelectForSubmit={handleSelectBatchItem}
                          onRecordSubmitted={(d, p, w, src) =>
                            updatePrayerRecord(d, p, w, src, true)
                          }
                          onNotify={showToast}
                        />
                      </motion.div>
                    )}

                    {mode === 'submit' && (
                      <motion.div
                        key="mode-submit"
                        variants={panelVariants}
                        initial="initial"
                        animate="animate"
                        exit="exit"
                      >
                        <SubmissionSheet
                          photo={photo}
                          profile={profile}
                          onUpdateProfile={handleUpdateProfile}
                          tanggal={tanggal}
                          onChangeTanggal={setTanggal}
                          waktu={waktu}
                          onChangeWaktu={handleTimeManualChange}
                          jenisIbadah={jenisIbadah}
                          onChangeJenisIbadah={setJenisIbadah}
                          detectionReason={detectionReason}
                          hasExifDate={hasExifDate}
                          mapping={mapping}
                          onBackToCamera={() => setMode('camera')}
                          onSwitchToGallery={() => setMode('gallery')}
                          activeBatchId={activeBatchId}
                          isSentInBatch={Boolean(activeBatchItem?.sent)}
                          onMarkBatchSent={handleMarkBatchSent}
                          workerConfig={workerConfig}
                          history={history}
                          onRecordSubmitted={(d, p, w, src) =>
                            updatePrayerRecord(d, p, w, src, true)
                          }
                          onNotify={showToast}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </main>
              </div>

              {/* Mobile Floating Bottom Glass Navigation Dock (< lg) */}
              <ModeTabs
                variant="mobile"
                mode={mode}
                onChange={setMode}
                hasPhoto={Boolean(photo)}
                batchCount={batchItems.length}
              />

              <SettingsModal
                open={settingsOpen}
                onClose={() => setSettingsOpen(false)}
                profile={profile}
                onChangeProfile={handleUpdateProfile}
                mapping={mapping}
                onChangeMapping={handleUpdateMapping}
                theme={theme}
                onChangeTheme={handleChangeTheme}
                workerConfig={workerConfig}
                onChangeWorkerConfig={handleUpdateWorkerConfig}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </ErrorBoundary>
  )
}

export default App
