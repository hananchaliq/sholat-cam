import { useEffect, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { Settings, Download, Palette } from 'lucide-react'
import { ModeTabs, type AppMode } from './components/ModeTabs'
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
  const [mode, setMode] = useState<AppMode>('camera')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [theme, setTheme] = useState<ThemeId>(() => loadTheme())

  const [profile, setProfile] = useState<StudentProfile>(() => loadProfile())
  const [mapping, setMapping] = useState<FormEntryMapping>(() => loadFormMapping())
  const [workerConfig, setWorkerConfig] = useState<WorkerConfig>(() =>
    loadWorkerConfig()
  )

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

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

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
      <div className="safe-top safe-bottom mx-auto flex min-h-dvh w-full max-w-md flex-col gap-3 px-4 py-3">
        {/* Compact Header */}
        <header className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
              SholatCam
            </h1>
            <p className="truncate text-[11px] text-[var(--text-muted)]">
              {profile.namaSiswa
                ? `${profile.namaSiswa}${profile.kelas ? ` · ${profile.kelas}` : ''}`
                : 'Dokumentasi Ibadah & Google Form'}
            </p>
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
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              <Palette className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Buka pengaturan"
              onClick={() => setSettingsOpen(true)}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Mode Switcher */}
        <ModeTabs
          mode={mode}
          onChange={setMode}
          hasPhoto={Boolean(photo)}
          batchCount={batchItems.length}
        />

        {/* Active Workspace */}
        <main className="flex-1">
          <AnimatePresence mode="wait">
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
                  note={profile.customNote}
                  batchItems={batchItems}
                  onUpdateBatch={setBatchItems}
                  onSelectForSubmit={handleSelectBatchItem}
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
      </div>
    </MotionConfig>
  )
}

export default App
