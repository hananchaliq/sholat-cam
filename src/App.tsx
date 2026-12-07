import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import {
  Camera,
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
    title: 'Jadwal Sholat',
    subtitle: 'Sinkron otomatis dengan 8 tab Google Docs jurnal ibadah.',
  },
  camera: {
    title: 'Kamera GPS',
    subtitle: 'Foto sholat dengan watermark peta, alamat, dan jam akurat.',
  },
  gallery: {
    title: 'Galeri Import',
    subtitle: 'Analisis watermark AI Gemini, urut tanggal lama ke baru, dan kirim massal.',
  },
  submit: {
    title: 'Kirim ke Docs',
    subtitle: 'Tinjau foto, jam 24 jam, dan catatan sebelum masuk ke tabel jurnal.',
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
  const syncSeqRef = useRef(0)

  const [batchItems, setBatchItems] = useState<BatchPhotoItem[]>([])
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null)

  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null)
  const [hasExifDate, setHasExifDate] = useState<boolean | null>(null)

  const [initialStamp] = useState(() => {
    const d = new Date()
    return { date: d, detected: detectPrayerType(d) }
  })

  const [tanggal, setTanggal] = useState(() => formatDateInput(initialStamp.date))
  const [waktu, setWaktu] = useState(() => formatTimeInput(initialStamp.date))
  const [jenisIbadah, setJenisIbadah] = useState<PrayerType>(
    initialStamp.detected.prayer === "SHALAT JUM'AT"
      ? 'DZUHUR'
      : initialStamp.detected.prayer
  )
  const [detectionReason, setDetectionReason] = useState(
    initialStamp.detected.reason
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
          if (notifyUser) {
            showToast('success', 'Riwayat berhasil disinkronkan dari Google Docs')
          }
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
    }, 350)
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

    window.setTimeout(() => void refreshCloudHistory(false), 2500)
  }

  const handleChangeTheme = (next: ThemeId) => {
    setTheme(next)
    saveTheme(next)
    const found = THEMES.find((t) => t.id === next)
    if (found) showToast('info', `Tema aktif: ${found.label}`)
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

  const totalDocsRecords = useMemo(() => {
    return Object.values(history).reduce(
      (sum, day) => sum + Object.keys(day ?? {}).length,
      0
    )
  }, [history])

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
              className="flex min-h-dvh w-full bg-[var(--bg-app)] text-[var(--text-primary)]"
            >
              {/* Desktop Full-Height macOS / iPadOS Split-View Sidebar (lg+) */}
              <aside className="sticky top-0 hidden h-dvh w-[272px] shrink-0 flex-col justify-between border-r border-[var(--separator)] bg-[var(--bg-sidebar)] p-4 backdrop-blur-2xl lg:flex">
                <div className="space-y-6">
                  {/* Brand Header */}
                  <div className="flex items-center gap-3 px-1.5 pt-1">
                    <SholatCamLogo
                      size={40}
                      animate={false}
                      className="shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[16px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                          SholatCam
                        </span>
                        <span
                          title={
                            syncingCloud
                              ? 'Menyinkronkan Google Docs'
                              : 'Google Docs Terhubung'
                          }
                          className={`h-2 w-2 rounded-full ${
                            syncingCloud
                              ? 'animate-pulse bg-amber-400'
                              : 'bg-[var(--accent)]'
                          }`}
                        />
                      </div>
                      <p className="font-mono-nums truncate text-[11px] text-[var(--text-muted)]">
                        sholat.naan.my.id
                      </p>
                    </div>
                  </div>

                  {/* Primary Navigation */}
                  <div className="space-y-1.5">
                    <p className="px-3 text-[11px] font-semibold text-[var(--text-muted)]">
                      Menu Utama
                    </p>
                    <ModeTabs
                      variant="desktop"
                      mode={mode}
                      onChange={setMode}
                      hasPhoto={Boolean(photo)}
                      batchCount={batchItems.length}
                    />
                  </div>

                  {/* Live Google Docs Sync Status Card */}
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Cloud
                          aria-hidden="true"
                          className="h-4 w-4 text-[var(--accent)]"
                        />
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          Google Docs
                        </span>
                      </div>
                      <span className="font-mono-nums rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--accent)]">
                        {totalDocsRecords} entri
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-[var(--text-muted)]">
                      Terhubung langsung ke 8 tab jurnal sholat &amp; sunnah.
                    </p>
                    {docsUrl && (
                      <a
                        href={docsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--bg-fill)] px-3 text-xs font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)]"
                      >
                        <span>Buka Dokumen</span>
                        <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Bottom Utility Bar */}
                <div className="space-y-2.5 border-t border-[var(--separator)] pt-4">
                  <div className="grid grid-cols-2 gap-1.5">
                    <motion.button
                      type="button"
                      whileTap={{ scale: motionTokens.scale.press }}
                      transition={springs.snappy}
                      onClick={handleCycleTheme}
                      className="flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--bg-fill)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-fill-active)]"
                    >
                      <Palette
                        aria-hidden="true"
                        className="h-3.5 w-3.5 text-[var(--accent)]"
                      />
                      <span>Tema</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      whileTap={{ scale: motionTokens.scale.press }}
                      transition={springs.snappy}
                      onClick={() => setSettingsOpen(true)}
                      className="flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--bg-fill)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-fill-active)]"
                    >
                      <Settings
                        aria-hidden="true"
                        className="h-3.5 w-3.5 text-[var(--text-secondary)]"
                      />
                      <span>Setelan</span>
                    </motion.button>
                  </div>

                  {installPrompt && (
                    <button
                      type="button"
                      onClick={() => void handleInstallClick()}
                      className="flex min-h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--accent-ring)] bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)]"
                    >
                      <Download aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Install Aplikasi</span>
                    </button>
                  )}

                  <div className="flex items-center justify-between gap-2 px-1">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {profile.namaSiswa || 'Hanan Chaliq'}
                      </p>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        {profile.kelas || 'XII PPLG 1'} — {activeThemeMeta.label}
                      </p>
                    </div>
                  </div>
                </div>
              </aside>

              {/* Right Content Column (Mobile Full Screen + Desktop Detail Canvas) */}
              <div className="flex min-w-0 flex-1 flex-col">
                {/* Mobile iOS Top Glass Navigation Bar (< lg) */}
                <header className="safe-top ios-liquid-glass sticky top-0 z-30 border-x-0 border-t-0 px-4 pb-2.5 lg:hidden">
                  <div className="mx-auto flex max-w-lg items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <SholatCamLogo
                        size={34}
                        animate={false}
                        className="shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[15px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                            SholatCam
                          </span>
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
                            ? `${profile.namaSiswa}${profile.kelas ? ` — ${profile.kelas}` : ''}`
                            : 'sholat.naan.my.id'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {installPrompt && (
                        <button
                          type="button"
                          onClick={() => void handleInstallClick()}
                          className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-full bg-[var(--accent-soft)] px-3 text-[11px] font-bold text-[var(--accent)]"
                        >
                          <Download aria-hidden="true" className="h-3.5 w-3.5" />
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
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-fill)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-fill-active)] hover:text-[var(--text-primary)]"
                      >
                        <Palette aria-hidden="true" className="h-[18px] w-[18px]" />
                      </motion.button>
                      <motion.button
                        type="button"
                        aria-label="Buka pengaturan"
                        whileTap={{ scale: motionTokens.scale.press }}
                        transition={springs.snappy}
                        onClick={() => setSettingsOpen(true)}
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-fill)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-fill-active)] hover:text-[var(--text-primary)]"
                      >
                        <Settings aria-hidden="true" className="h-[18px] w-[18px]" />
                      </motion.button>
                    </div>
                  </div>
                </header>

                {/* Desktop macOS Translucent Top Toolbar (lg+) */}
                <header className="sticky top-0 z-20 hidden h-[64px] items-center justify-between gap-4 border-b border-[var(--separator)] bg-[var(--bg-sidebar)] px-8 backdrop-blur-2xl lg:flex">
                  <div className="min-w-0">
                    <h1 className="text-[17px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                      {MODE_META[mode].title}
                    </h1>
                    <p className="truncate text-xs text-[var(--text-muted)]">
                      {MODE_META[mode].subtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <motion.button
                      type="button"
                      whileTap={{ scale: motionTokens.scale.press }}
                      transition={springs.snappy}
                      disabled={syncingCloud}
                      onClick={() => void refreshCloudHistory(true)}
                      className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-ring)] disabled:opacity-60"
                    >
                      <RefreshCw
                        aria-hidden="true"
                        className={`h-3.5 w-3.5 text-[var(--accent)] ${
                          syncingCloud ? 'animate-spin' : ''
                        }`}
                      />
                      <span>{syncingCloud ? 'Menyinkron...' : 'Sinkron Docs'}</span>
                    </motion.button>

                    {mode !== 'camera' && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: motionTokens.scale.press }}
                        transition={springs.snappy}
                        onClick={() => setMode('camera')}
                        className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-xs font-bold text-[var(--accent-fg)] shadow-xs"
                      >
                        <Camera aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Ambil Foto</span>
                      </motion.button>
                    )}
                  </div>
                </header>

                {/* Active Workspace Container */}
                <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-28 pt-4 lg:max-w-4xl lg:px-8 lg:pb-12 lg:pt-7">
                  {/* iOS Large Navigation Title on Mobile (hidden on Camera for full immersion) */}
                  {mode !== 'camera' && (
                    <div className="mb-4 flex items-end justify-between gap-3 px-0.5 lg:hidden">
                      <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-[var(--text-primary)]">
                        {MODE_META[mode].title}
                      </h1>
                      <motion.button
                        type="button"
                        whileTap={{ scale: motionTokens.scale.press }}
                        transition={springs.snappy}
                        disabled={syncingCloud}
                        onClick={() => void refreshCloudHistory(true)}
                        className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--bg-surface)] px-3 text-[11.5px] font-semibold text-[var(--accent)] shadow-xs ring-1 ring-[var(--border-subtle)] disabled:opacity-60"
                      >
                        <RefreshCw
                          aria-hidden="true"
                          className={`h-3 w-3 ${syncingCloud ? 'animate-spin' : ''}`}
                        />
                        <span>{syncingCloud ? 'Sinkron...' : 'Sinkron'}</span>
                      </motion.button>
                    </div>
                  )}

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

              {/* Mobile Floating iOS 26 Liquid Glass Capsule Dock (< lg) */}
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
