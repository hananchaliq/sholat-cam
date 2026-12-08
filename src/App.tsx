import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import {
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
import { deletePrayerFromDocs } from './lib/autoSubmitClient'
import {
  fetchDailyPrayerTimes,
  type DailyPrayerTimes,
} from './lib/prayerSchedule'
import { getCurrentCoordinates } from './lib/locationService'
import {
  analyzePhotoWithAi,
  type BatchPhotoItem,
} from './lib/batchAnalyzer'
import { resolveInitialCatatan } from './lib/catatanPresets'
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
    title: 'Jadwal Ibadah',
    subtitle: 'Sinkron langsung dengan 8 tab Google Docs jurnal sholat.',
  },
  camera: {
    title: 'Kamera GPS',
    subtitle: 'Bidik dokumentasi dengan watermark peta, alamat, dan jam akurat.',
  },
  gallery: {
    title: 'Galeri Batch',
    subtitle: 'OCR watermark AI Gemini, urut tanggal lama ke baru, dan kirim otomatis.',
  },
  submit: {
    title: 'Kirim ke Docs',
    subtitle: 'Verifikasi tab tujuan, jam 24 jam, dan catatan sebelum masuk tabel.',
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
  const [todayDailyTimes, setTodayDailyTimes] = useState<DailyPrayerTimes | null>(
    null
  )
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
  const [catatan, setCatatan] = useState('Berjamaah di Masjid')
  const [catatanFromAi, setCatatanFromAi] = useState(false)
  const [analyzingCatatan, setAnalyzingCatatan] = useState(false)
  const cameraAiSeqRef = useRef(0)
  const catatanManualRef = useRef(false)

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
            showToast('success', 'Riwayat tersinkronkan dari 8 tab Google Docs')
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
    if (!unlocked) return
    let active = true
    const todayYmd = formatDateInput(new Date())
    getCurrentCoordinates()
      .catch(() => null)
      .then((coords) => fetchDailyPrayerTimes(todayYmd, coords))
      .then((times) => {
        if (active) setTodayDailyTimes(times)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [unlocked])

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

  const handleDeleteDocsPrayer = async (
    dateStr: string,
    prayer: PrayerType,
    timeStr: string
  ) => {
    const canonical: PrayerType = prayer === "SHALAT JUM'AT" ? 'DZUHUR' : prayer
    const result = await deletePrayerFromDocs({
      tanggal: dateStr,
      waktu: timeStr,
      jenisIbadah: canonical,
      workerConfig,
    })

    setHistory((prev) => {
      const nextDay = { ...(prev[dateStr] ?? {}) }
      delete nextDay[canonical]
      delete nextDay[prayer]
      if (canonical === 'DZUHUR') {
        delete nextDay.DZUHUR
        delete nextDay["SHALAT JUM'AT"]
      }
      const next: PrayerHistoryMap = { ...prev, [dateStr]: nextDay }
      if (Object.keys(nextDay).length === 0) delete next[dateStr]
      return next
    })

    setBatchItems((prev) =>
      prev.map((item) => {
        const itemCanonical: PrayerType =
          item.jenisIbadah === "SHALAT JUM'AT" ? 'DZUHUR' : item.jenisIbadah
        if (item.tanggal === dateStr && itemCanonical === canonical) {
          return { ...item, sent: false, alreadySubmitted: false }
        }
        return item
      })
    )

    showToast(
      'success',
      `Baris ${dateStr} dihapus dari tab ${result.tab} & nomor urut dirapikan`
    )
    window.setTimeout(() => void refreshCloudHistory(false), 600)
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
    const canonicalPrayer: PrayerType =
      detected.prayer === "SHALAT JUM'AT" ? 'DZUHUR' : detected.prayer
    const initial = resolveInitialCatatan(null, canonicalPrayer)

    setActiveBatchId(null)
    setPhoto(processed)
    setHasExifDate(null)
    setTanggal(formatDateInput(processed.capturedAt))
    setWaktu(formatTimeInput(processed.capturedAt))
    setJenisIbadah(canonicalPrayer)
    setDetectionReason(detected.reason)
    setCatatan(initial.catatan)
    setCatatanFromAi(false)
    catatanManualRef.current = false
    setMode('submit')

    // Analyze camera photo situation in the background ONLY for suggestedCatatan
    // (never overwrites the user's real-time camera clock / missing-prayer template time).
    const seq = ++cameraAiSeqRef.current
    setAnalyzingCatatan(true)
    void analyzePhotoWithAi(processed.dataUrl)
      .then((aiRes) => {
        if (cameraAiSeqRef.current !== seq) return
        const suggested = aiRes?.result?.suggestedCatatan?.trim()
        if (suggested && !catatanManualRef.current) {
          setCatatan(suggested)
          setCatatanFromAi(true)
        }
      })
      .finally(() => {
        if (cameraAiSeqRef.current === seq) {
          setAnalyzingCatatan(false)
        }
      })
  }

  const handleSelectBatchItem = (item: BatchPhotoItem) => {
    cameraAiSeqRef.current += 1
    setAnalyzingCatatan(false)
    catatanManualRef.current = false
    setActiveBatchId(item.id)
    setPhoto(item.photo)
    setHasExifDate(item.hasExifDate)
    setTanggal(item.tanggal)
    setWaktu(item.waktu)
    setJenisIbadah(
      item.jenisIbadah === "SHALAT JUM'AT" ? 'DZUHUR' : item.jenisIbadah
    )
    setCatatan(item.catatan)
    setCatatanFromAi(Boolean(item.aiCatatanDetected))
    setDetectionReason(item.aiReason || item.detectionReason)
    setMode('submit')
  }

  const handleChangeSubmitCatatan = (nextCatatan: string) => {
    cameraAiSeqRef.current += 1
    setAnalyzingCatatan(false)
    catatanManualRef.current = true
    setCatatan(nextCatatan)
    setCatatanFromAi(false)
    if (activeBatchId) {
      setBatchItems((prev) =>
        prev.map((item) =>
          item.id === activeBatchId
            ? { ...item, catatan: nextCatatan, aiCatatanDetected: false }
            : item
        )
      )
    }
  }

  const handleUpdateBatchItems = (nextItems: BatchPhotoItem[]) => {
    setBatchItems(nextItems)
    if (activeBatchId) {
      const updatedActive = nextItems.find((item) => item.id === activeBatchId)
      if (updatedActive) {
        setCatatan(updatedActive.catatan)
        setCatatanFromAi(Boolean(updatedActive.aiCatatanDetected))
      }
    }
  }

  const handleLockPendingCatatanAi = () => {
    cameraAiSeqRef.current += 1
    setAnalyzingCatatan(false)
    catatanManualRef.current = true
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
              className="flex min-h-dvh w-full flex-col bg-[var(--bg-app)] text-[var(--text-primary)]"
            >
              {/* Executive Sticky Top Command Bar (Desktop lg+) */}
              <header
                className="sticky top-0 z-30 hidden border-b border-[var(--separator)] backdrop-blur-2xl lg:block"
                style={{ backgroundColor: 'var(--bg-chrome)' }}
              >
                <div className="mx-auto grid h-[70px] max-w-[1140px] grid-cols-[1fr_auto_1fr] items-center gap-4 px-8">
                  {/* Left: Brand Identity + Live Docs Status */}
                  <div className="flex min-w-0 items-center gap-3">
                    <SholatCamLogo size={38} animate={false} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-[17px] font-bold tracking-[-0.025em] text-[var(--text-primary)]">
                          SholatCam
                        </span>
                        <span
                          title={
                            syncingCloud
                              ? 'Menyinkronkan 8 tab Google Docs'
                              : `${totalDocsRecords} entri tersimpan di Google Docs`
                          }
                          className="font-mono-nums inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]"
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              syncingCloud
                                ? 'animate-pulse bg-[var(--warning)]'
                                : 'bg-[var(--success)]'
                            }`}
                          />
                          {totalDocsRecords} Docs
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        {profile.namaSiswa || 'Hanan Chaliq'} ·{' '}
                        {profile.kelas || 'XII PPLG 1'}
                      </p>
                    </div>
                  </div>

                  {/* Center: Floating Segmented Navigation Pill */}
                  <ModeTabs
                    variant="desktop"
                    mode={mode}
                    onChange={setMode}
                    hasPhoto={Boolean(photo)}
                    batchCount={batchItems.length}
                  />

                  {/* Right: Compact Utility Cluster */}
                  <div className="flex items-center justify-end gap-2">
                    {installPrompt && (
                      <button
                        type="button"
                        onClick={() => void handleInstallClick()}
                        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--accent-ring)] bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent)]"
                      >
                        <Download aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Install</span>
                      </button>
                    )}

                    {docsUrl && (
                      <a
                        href={docsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                      >
                        <span>Docs</span>
                        <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                      </a>
                    )}

                    <motion.button
                      type="button"
                      aria-label="Sinkronkan Google Docs"
                      title="Sinkronkan 8 tab Google Docs"
                      whileTap={{ scale: motionTokens.scale.press }}
                      transition={springs.snappy}
                      disabled={syncingCloud}
                      onClick={() => void refreshCloudHistory(true)}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-60"
                    >
                      <RefreshCw
                        aria-hidden="true"
                        className={`h-3.5 w-3.5 text-[var(--text-secondary)] ${
                          syncingCloud ? 'animate-spin text-[var(--accent)]' : ''
                        }`}
                      />
                      <span>{syncingCloud ? 'Sync...' : 'Sync'}</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      aria-label={`Ganti tema (${activeThemeMeta.label})`}
                      title={`Tema: ${activeThemeMeta.label}`}
                      whileTap={{ scale: motionTokens.scale.press }}
                      transition={springs.snappy}
                      onClick={handleCycleTheme}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    >
                      <Palette aria-hidden="true" className="h-4 w-4" />
                    </motion.button>

                    <motion.button
                      type="button"
                      aria-label="Buka pengaturan"
                      title="Pengaturan"
                      whileTap={{ scale: motionTokens.scale.press }}
                      transition={springs.snappy}
                      onClick={() => setSettingsOpen(true)}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    >
                      <Settings aria-hidden="true" className="h-4 w-4" />
                    </motion.button>
                  </div>
                </div>
              </header>

              {/* Mobile Authentic iOS Translucent Top Bar (< lg) */}
              <header className="safe-top ios-liquid-glass sticky top-0 z-30 border-x-0 border-t-0 px-4 pb-2.5 lg:hidden">
                <div className="mx-auto flex max-w-lg items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <SholatCamLogo size={34} animate={false} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display text-[16px] font-bold tracking-[-0.025em] text-[var(--text-primary)]">
                          SholatCam
                        </span>
                        <span
                          title={
                            syncingCloud
                              ? 'Menyinkronkan Google Docs'
                              : `${totalDocsRecords} entri Google Docs`
                          }
                          className={`h-1.5 w-1.5 rounded-full ${
                            syncingCloud
                              ? 'animate-pulse bg-[var(--warning)]'
                              : 'bg-[var(--success)]'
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

              {/* Main Content Canvas */}
              <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-28 pt-4 lg:max-w-[1140px] lg:px-8 lg:pb-14 lg:pt-7">
                {/* Mobile iOS Large Title (hidden on Camera for full immersion) */}
                {mode !== 'camera' && (
                  <div className="mb-4 flex items-end justify-between gap-3 px-0.5 lg:hidden">
                    <div className="min-w-0">
                      <h1 className="font-display text-[30px] font-bold leading-[1.08] tracking-[-0.03em] text-[var(--text-primary)]">
                        {MODE_META[mode].title}
                      </h1>
                    </div>
                    <motion.button
                      type="button"
                      whileTap={{ scale: motionTokens.scale.press }}
                      transition={springs.snappy}
                      disabled={syncingCloud}
                      onClick={() => void refreshCloudHistory(true)}
                      className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-[11.5px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-60"
                    >
                      <RefreshCw
                        aria-hidden="true"
                        className={`h-3.5 w-3.5 text-[var(--accent)] ${
                          syncingCloud ? 'animate-spin' : ''
                        }`}
                      />
                      <span>{syncingCloud ? 'Sync...' : 'Sync Docs'}</span>
                    </motion.button>
                  </div>
                )}

                {/* Desktop Contextual Title Strip for Camera / Gallery / Submit */}
                {mode !== 'schedule' && (
                  <div className="mb-6 hidden items-end justify-between gap-4 border-b border-[var(--separator)] pb-4 lg:flex">
                    <div>
                      <h1 className="font-display text-[26px] font-bold leading-tight tracking-[-0.03em] text-[var(--text-primary)]">
                        {MODE_META[mode].title}
                      </h1>
                      <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                        {MODE_META[mode].subtitle}
                      </p>
                    </div>
                    <span className="font-mono-nums text-xs text-[var(--text-muted)]">
                      sholat.naan.my.id
                    </span>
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
                        onDeleteDocsPrayer={handleDeleteDocsPrayer}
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
                        onChangeNote={(nextNote) =>
                          handleUpdateProfile({ ...profile, customNote: nextNote })
                        }
                        onCaptured={handleCameraCaptured}
                        onSwitchToGallery={() => setMode('gallery')}
                        history={history}
                        dailyTimes={todayDailyTimes}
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
                        onUpdateBatch={handleUpdateBatchItems}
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
                        catatan={catatan}
                        onChangeCatatan={handleChangeSubmitCatatan}
                        onBeforeSubmit={handleLockPendingCatatanAi}
                        catatanFromAi={catatanFromAi}
                        analyzingCatatan={analyzingCatatan}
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
