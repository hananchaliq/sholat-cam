import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Camera, X } from 'lucide-react'
import type { PrayerType } from '../types/ibadah'
import { detectPrayerType, formatDateInput } from '../lib/prayerDetector'
import {
  fetchDailyPrayerTimes,
  type DailyPrayerTimes,
} from '../lib/prayerSchedule'
import { isPrayerRecorded, type PrayerHistoryMap } from '../lib/historyService'
import { SholatCamLogo } from './SholatCamLogo'
import { springs } from '../lib/motionTokens'

interface PrayerToastBannerProps {
  history: PrayerHistoryMap
  onOpenCamera: () => void
}

const NOTIFY_PRAYERS: ReadonlyArray<PrayerType> = [
  'SUBUH',
  'DHUHA',
  'DZUHUR',
  "SHALAT JUM'AT",
  'ASHAR',
  'MAGHRIB',
  'ISYA',
]

export function PrayerToastBanner({
  history,
  onOpenCamera,
}: PrayerToastBannerProps) {
  const [dismissedKey, setDismissedKey] = useState<string | null>(null)
  const [times, setTimes] = useState<DailyPrayerTimes | null>(null)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000)
    return () => window.clearInterval(id)
  }, [])

  const today = formatDateInput(now)

  useEffect(() => {
    let active = true
    fetchDailyPrayerTimes(today, null).then((res) => {
      if (active) setTimes(res)
    })
    return () => {
      active = false
    }
  }, [today])

  const detected = detectPrayerType(now)
  const activePrayer = detected.prayer
  const isNotifiable = NOTIFY_PRAYERS.includes(activePrayer)
  const alreadyDone = isPrayerRecorded(history, today, activePrayer)
  const bannerKey = `${today}|${activePrayer}`
  const visible = isNotifiable && !alreadyDone && dismissedKey !== bannerKey

  const timeKey =
    activePrayer === "SHALAT JUM'AT"
      ? 'DZUHUR'
      : activePrayer === 'NGAJI BERSAMA'
        ? 'NGAJI_BERSAMA'
        : activePrayer
  const adzanTime = times ? times[timeKey] : ''

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={bannerKey}
          initial={{ opacity: 0, y: -16, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.97 }}
          transition={springs.snappy}
          role="status"
          className="flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-surface)] px-3 py-2.5 shadow-lg"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <SholatCamLogo size={32} animate={false} className="shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                Waktunya {activePrayer}
                {adzanTime ? ` · ${adzanTime}` : ''}
              </p>
              <p className="truncate text-[10.5px] text-[var(--text-muted)]">
                Belum tercentang hari ini — yuk foto sekarang
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setDismissedKey(bannerKey)
                onOpenCamera()
              }}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[var(--accent)] px-2.5 text-[11px] font-bold text-[var(--accent-fg)]"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Foto</span>
            </button>
            <button
              type="button"
              aria-label="Tutup pengingat sholat"
              onClick={() => setDismissedKey(bannerKey)}
              className="flex h-[34px] w-[34px] items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
