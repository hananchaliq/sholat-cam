import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { Settings, Download, Palette } from 'lucide-react'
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
import {
  fetchDocsHistory,
  type PrayerHistoryMap,
} from './lib/historyService'
import type { BatchPhotoItem } from './lib/batchAnalyzer'
import { panelVariants, springs } from './lib/motionTokens'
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

  const [batchItems, setBatchItems] = useState<BatchPhotoItem[]>([])
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null)

  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null)
  const [hasExifDate, setHasExifDate] = useState<boolean | null>(null)

  const initialDate = new Date()
  const initialDetection = detectPrayerType(initialDate)

  const [tanggal, setTanggal] = useState(() => formatDateInput(initialDate))
  const [waktu, setWaktu] = useState(() => formatTimeInput(initialDate))
  const [jenisIbadah, setJenisIbadah] = useState<PrayerType>(
    initialDetection.prayer
  )
  const [detectionReason, setDetectionReason] = useState(
    initialDetection.reason
  )

  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null)

  useEffect(() => {
    applyThemeToDocument(theme)
  }, [theme])

  const refreshCloudHistory = useCallback(async () => {
    setSyncingCloud(true)
    const docsId = workerConfig.googleDocsId?.trim() || ''
    if (docsId) {
      let docsHistory = await fetchDocsHistory(docsId)
      if (!docsHistory) docsHistory = await fetchDocsHistory(docsId)
      if (docsHistory) setHistory(docsHistory)
    }
    setSyncingCloud(false)
  }, [workerConfig.googleDocsId])

  useEffect(() => {
    void refreshCloudHistory()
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
    setHistory((prev) => {
      const nextDay = { ...(prev[dateStr] ?? {}) }
      if (checked) {
        nextDay[prayer] = {
          sentAt: new Date().toISOString(),
          waktu: timeStr,
          source,
        }
      } else {
        delete nextDay[prayer]
      }
      const next: PrayerHistoryMap = { ...prev, [dateStr]: nextDay }
      if (Object.keys(nextDay).length === 0) delete next[dateStr]
      return next
    })

    // Re-sync from Google Docs (single source of truth) shortly after a change
    window.setTimeout(() => void refreshCloudHistory(), 2500)
  }

  const handleChangeTheme = (next: ThemeId) => {
    setTheme(next)
    saveTheme(next)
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
    setJenisIbadah(detected.prayer)
    setDetectionReason(detected.reason)
    setMode('submit')
  }

  const handleSelectBatchItem = (item: BatchPhotoItem) => {
    setActiveBatchId(item.id)
    setPhoto(item.photo)
    setHasExifDate(item.hasExifDate)
    setTanggal(item.tanggal)
    setWaktu(item.waktu)
    setJenisIbadah(item.jenisIbadah)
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
      setJenisIbadah(detected.prayer)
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

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        {showSplash ? (
          <SplashEntrance key="splash" onComplete={() => setShowSplash(false)} />
        ) : !unlocked ? (
          <PinLockScreen
            key="pin-lock"
            expectedPin="10101"
            onUnlock={() => setUnlocked(true)}
          />
        ) : (
          <motion.div
            key="main-app"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={springs.smooth}
            className="safe-top safe-bottom mx-auto flex min-h-dvh w-full max-w-md flex-col gap-3.5 px-4 py-3 md:max-w-5xl md:flex-row md:items-start md:gap-6 md:px-6 md:py-6"
          >
            {/* Desktop Sticky Sidebar */}
            <aside className="hidden md:sticky md:top-6 md:flex md:w-64 md:shrink-0 md:flex-col md:gap-4">
              <div className="surface-card flex items-center gap-3 rounded-2xl p-3.5">
                <SholatCamLogo size={40} animate={false} className="shrink-0" />
                <div className="min-w-0">
                  <h1 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
                    Sholat<span className="text-[var(--accent)]">Cam</span>
                  </h1>
                  <p className="truncate text-[11px] text-[var(--text-muted)]">
                    {profile.namaSiswa
                      ? `${profile.namaSiswa}${profile.kelas ? ` · ${profile.kelas}` : ''}`
                      : 'Jurnal Ibadah · Google Docs'}
                  </p>
                </div>
              </div>

              <div className="surface-card rounded-2xl p-2">
                <ModeTabs
                  mode={mode}
                  onChange={setMode}
                  hasPhoto={Boolean(photo)}
                  batchCount={batchItems.length}
                  orientation="vertical"
                />
              </div>

              <div className="surface-card flex items-center justify-between gap-2 rounded-2xl p-2">
                <button
                  type="button"
                  onClick={handleCycleTheme}
                  className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  <Palette className="h-4 w-4 text-[var(--accent)]" />
                  <span>Tema</span>
                </button>
                <div className="h-5 w-px bg-[var(--border-subtle)]" />
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  <Settings className="h-4 w-4 text-[var(--accent)]" />
                  <span>Pengaturan</span>
                </button>
              </div>
            </aside>

            {/* Mobile Header + Mode Switcher */}
            <div className="flex flex-col gap-3 md:hidden">
              <header className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <SholatCamLogo size={38} animate={false} className="shrink-0" />
                  <div className="min-w-0">
                    <h1 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
                      Sholat<span className="text-[var(--accent)]">Cam</span>
                    </h1>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {profile.namaSiswa
                        ? `${profile.namaSiswa}${profile.kelas ? ` · ${profile.kelas}` : ''}`
                        : 'Jurnal Ibadah · Google Docs'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {installPrompt && (
                    <button
                      type="button"
                      onClick={() => void handleInstallClick()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Install</span>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Ganti tema tampilan"
                    title="Ganti tema tampilan"
                    onClick={handleCycleTheme}
                    className="surface-card flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                  >
                    <Palette className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Buka pengaturan"
                    onClick={() => setSettingsOpen(true)}
                    className="surface-card flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                  >
                    <Settings className="h-4 w-4" />
                  </button>
                </div>
              </header>

              <ModeTabs
                mode={mode}
                onChange={setMode}
                hasPhoto={Boolean(photo)}
                batchCount={batchItems.length}
              />
            </div>

            {/* Active Workspace */}
            <main className="min-w-0 flex-1">
          <AnimatePresence mode="wait">
            {mode === 'schedule' && (
              <motion.div
                key="mode-schedule"
                variants={panelVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                transition={springs.smooth}
              >
                <SchedulePanel
                  history={history}
                  syncingCloud={syncingCloud}
                  onRefreshCloud={() => void refreshCloudHistory()}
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
                transition={springs.smooth}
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
                transition={springs.smooth}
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
                transition={springs.smooth}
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
                  activeBatchId={activeBatchId}
                  isSentInBatch={Boolean(activeBatchItem?.sent)}
                  onMarkBatchSent={handleMarkBatchSent}
                  workerConfig={workerConfig}
                  history={history}
                  onRecordSubmitted={(d, p, w, src) =>
                    updatePrayerRecord(d, p, w, src, true)
                  }
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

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
  )
}

export default App
