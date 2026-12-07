import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Bell,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  ExternalLink,
  RefreshCw,
} from 'lucide-react'
import type { PrayerType } from '../types/ibadah'
import {
  fetchDailyPrayerTimes,
  getScheduledPrayersForDate,
  type DailyPrayerTimes,
} from '../lib/prayerSchedule'
import { getCurrentCoordinates } from '../lib/locationService'
import { formatDateInput } from '../lib/prayerDetector'
import type { PrayerHistoryMap } from '../lib/historyService'
import { motionTokens, springs, staggerContainer, staggerItem } from '../lib/motionTokens'

interface SchedulePanelProps {
  history: PrayerHistoryMap
  syncingCloud: boolean
  googleDocsId?: string
  onRefreshCloud: () => void
  onOpenCamera?: () => void
  onTogglePrayer: (
    tanggal: string,
    jenisIbadah: PrayerType,
    waktu: string,
    checked: boolean
  ) => void
}

function shiftDate(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(y || 2026, (m || 1) - 1, (d || 1) + deltaDays)
  return formatDateInput(dt)
}

function formatReadableDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1)
  return dt.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function extractDocsId(raw?: string): string {
  const clean = (raw || '').trim()
  const match = clean.match(/\/document\/d\/([a-zA-Z0-9_-]+)/)
  return (match ? match[1] : clean).trim()
}

function computeNextPrayer(
  now: Date,
  times: DailyPrayerTimes | null,
  wajibItems: Array<{ prayer: PrayerType; label: string; timeKey: keyof DailyPrayerTimes }>
): { label: string; time: string; countdown: string; prayer: PrayerType } | null {
  if (!times) return null
  const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()

  for (const item of wajibItems) {
    const raw = times[item.timeKey]
    const [h, m] = raw.split(':').map(Number)
    if (Number.isNaN(h) || Number.isNaN(m)) continue
    const targetSec = h * 3600 + m * 60
    if (targetSec > nowSec) {
      const diff = targetSec - nowSec
      const hh = String(Math.floor(diff / 3600)).padStart(2, '0')
      const mm = String(Math.floor((diff % 3600) / 60)).padStart(2, '0')
      const ss = String(diff % 60).padStart(2, '0')
      return {
        label: item.label,
        time: raw,
        countdown: `${hh}:${mm}:${ss}`,
        prayer: item.prayer,
      }
    }
  }

  // After Isya -> countdown to tomorrow's Subuh
  const subuh = wajibItems[0]
  if (!subuh) return null
  const raw = times[subuh.timeKey]
  const [h, m] = raw.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return null
  const diff = 86400 - nowSec + h * 3600 + m * 60
  const hh = String(Math.floor(diff / 3600)).padStart(2, '0')
  const mm = String(Math.floor((diff % 3600) / 60)).padStart(2, '0')
  const ss = String(diff % 60).padStart(2, '0')
  return {
    label: `${subuh.label} Besok`,
    time: raw,
    countdown: `${hh}:${mm}:${ss}`,
    prayer: subuh.prayer,
  }
}

export function SchedulePanel({
  history,
  syncingCloud,
  googleDocsId,
  onRefreshCloud,
  onOpenCamera,
  onTogglePrayer,
}: SchedulePanelProps) {
  const today = formatDateInput(new Date())
  const [selectedDate, setSelectedDate] = useState(today)
  const [times, setTimes] = useState<DailyPrayerTimes | null>(null)
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(
    null
  )
  const [now, setNow] = useState(() => new Date())
  const [showSunnah, setShowSunnah] = useState(true)
  const [pushStatus, setPushStatus] = useState<string | null>(null)
  const [subscribing, setSubscribing] = useState(false)

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    getCurrentCoordinates()
      .then((c) => setCoords(c))
      .catch(() => {})
  }, [])

  useEffect(() => {
    let active = true
    fetchDailyPrayerTimes(selectedDate, coords).then((res) => {
      if (active) setTimes(res)
    })
    return () => {
      active = false
    }
  }, [selectedDate, coords])

  const handleEnablePush = async () => {
    if (subscribing) return
    if (
      !('Notification' in window) ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      setPushStatus('Di iPhone: wajib Add to Home Screen dulu lalu buka dari ikonnya.')
      return
    }
    setSubscribing(true)
    setPushStatus(null)
    try {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') {
        setPushStatus('Izin notifikasi ditolak.')
        return
      }
      const keyRes = await fetch('/api/push-subscribe')
      const { publicKey } = (await keyRes.json()) as { publicKey?: string }
      if (!publicKey) throw new Error('Kunci push belum siap')

      const pad = '='.repeat((4 - (publicKey.length % 4)) % 4)
      const base64 = (publicKey + pad).replace(/-/g, '+').replace(/_/g, '/')
      const raw = window.atob(base64)
      const appServerKey = new Uint8Array(raw.length)
      for (let i = 0; i < raw.length; i++) appServerKey[i] = raw.charCodeAt(i)

      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey,
      })

      const saveRes = await fetch('/api/push-subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sub.toJSON()),
      })
      if (!saveRes.ok) throw new Error('Gagal menyimpan langganan notif')
      setPushStatus('Notifikasi aktif di layar kunci saat masuk waktu sholat.')
    } catch (err) {
      setPushStatus(
        err instanceof Error ? err.message : 'Gagal mengaktifkan notifikasi'
      )
    } finally {
      setSubscribing(false)
    }
  }

  const scheduled = useMemo(
    () => getScheduledPrayersForDate(selectedDate),
    [selectedDate]
  )
  const dayRecords = history[selectedDate] ?? {}

  const wajibItems = scheduled.filter((s) => s.isWajib)
  const sunnahItems = scheduled.filter((s) => !s.isWajib)

  const getRecordForPrayer = (prayer: PrayerType) => {
    if (dayRecords[prayer]) return dayRecords[prayer]
    if (prayer === "SHALAT JUM'AT" && dayRecords.DZUHUR) return dayRecords.DZUHUR
    if (prayer === 'DZUHUR' && dayRecords["SHALAT JUM'AT"]) {
      return dayRecords["SHALAT JUM'AT"]
    }
    return undefined
  }

  const wajibDone = wajibItems.filter((s) => Boolean(getRecordForPrayer(s.prayer))).length
  const progressRatio = wajibItems.length > 0 ? wajibDone / wajibItems.length : 0
  const nextPrayer = useMemo(
    () => (selectedDate === today ? computeNextPrayer(now, times, wajibItems) : null),
    [selectedDate, today, now, times, wajibItems]
  )

  const cleanDocsId = extractDocsId(googleDocsId)
  const docsUrl = cleanDocsId
    ? `https://docs.google.com/document/d/${cleanDocsId}/edit`
    : null

  // SVG Ring metrics
  const ringSize = 84
  const strokeWidth = 7
  const radius = (ringSize - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference * (1 - progressRatio)

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:items-start lg:gap-6">
      {/* Left Column: Summary Hero + Date Navigator + Sync Controls */}
      <div className="flex flex-col gap-3.5">
        {/* Progress & Next Prayer Hero Card */}
        <section className="surface-card relative overflow-hidden rounded-[24px] p-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full opacity-15 blur-3xl"
            style={{ background: 'radial-gradient(circle, var(--accent) 0%, transparent 70%)' }}
          />

          <div className="relative flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                <span>{times?.sourceLabel || 'Jadwal Kemenag RI'}</span>
              </div>

              {nextPrayer ? (
                <>
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    Menuju {nextPrayer.label} · {nextPrayer.time}
                  </p>
                  <p className="font-mono-nums text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                    {nextPrayer.countdown}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    Ringkasan Jurnal Harian
                  </p>
                  <p className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                    {wajibDone === wajibItems.length
                      ? 'Semua Sholat Tercatat'
                      : `${wajibItems.length - wajibDone} Waktu Tersisa`}
                  </p>
                </>
              )}

              <p className="truncate text-[11.5px] text-[var(--text-muted)]">
                {formatReadableDate(selectedDate)}
              </p>
            </div>

            {/* Animated Progress Ring */}
            <div
              role="progressbar"
              aria-valuenow={wajibDone}
              aria-valuemin={0}
              aria-valuemax={wajibItems.length}
              aria-label={`Progress ${wajibDone} dari ${wajibItems.length} sholat wajib`}
              className="relative flex shrink-0 items-center justify-center"
              style={{ width: ringSize, height: ringSize }}
            >
              <svg
                width={ringSize}
                height={ringSize}
                className="-rotate-90"
              >
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={radius}
                  fill="none"
                  stroke="var(--bg-elevated)"
                  strokeWidth={strokeWidth}
                />
                <motion.circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={radius}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  initial={{ strokeDashoffset: circumference }}
                  animate={{ strokeDashoffset }}
                  transition={springs.gentle}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono-nums text-lg font-bold leading-none text-[var(--text-primary)]">
                  {wajibDone}/{wajibItems.length}
                </span>
                <span className="mt-0.5 text-[9.5px] font-semibold text-[var(--text-muted)]">
                  Wajib
                </span>
              </div>
            </div>
          </div>

          {/* Action Strip: Sync Docs + Open Docs */}
          <div className="relative mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3.5">
            <motion.button
              type="button"
              whileTap={{ scale: motionTokens.scale.press }}
              transition={springs.snappy}
              onClick={onRefreshCloud}
              disabled={syncingCloud}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--accent-ring)] disabled:opacity-60"
            >
              {syncingCloud ? (
                <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]" />
              ) : (
                <Cloud className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              )}
              <span>{syncingCloud ? 'Sinkronisasi...' : 'Sinkron Docs'}</span>
            </motion.button>

            {docsUrl && (
              <a
                href={docsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--accent-ring)] bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent)] transition-colors duration-150 hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
              >
                <span>Buka Docs</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </section>

        {/* Date Switcher */}
        <div className="surface-card flex items-center justify-between gap-2 rounded-2xl p-2">
          <motion.button
            type="button"
            aria-label="Hari sebelumnya"
            whileTap={{ scale: motionTokens.scale.press }}
            transition={springs.snappy}
            onClick={() => setSelectedDate((d) => shiftDate(d, -1))}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--border-strong)]"
          >
            <ChevronLeft className="h-4 w-4" />
          </motion.button>

          <div className="flex flex-1 flex-col items-center gap-0.5">
            <input
              type="date"
              aria-label="Pilih tanggal jadwal"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="font-mono-nums cursor-pointer rounded-lg bg-transparent px-2 py-0.5 text-center text-sm font-bold text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            />
            {selectedDate !== today && (
              <button
                type="button"
                onClick={() => setSelectedDate(today)}
                className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
              >
                Kembali ke Hari Ini
              </button>
            )}
          </div>

          <motion.button
            type="button"
            aria-label="Hari berikutnya"
            whileTap={{ scale: motionTokens.scale.press }}
            transition={springs.snappy}
            onClick={() => setSelectedDate((d) => shiftDate(d, 1))}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--border-strong)]"
          >
            <ChevronRight className="h-4 w-4" />
          </motion.button>
        </div>

        {/* Lock-Screen Notification Trigger */}
        <div className="space-y-1.5">
          <motion.button
            type="button"
            disabled={subscribing}
            whileTap={{ scale: motionTokens.scale.subtlePress }}
            transition={springs.snappy}
            onClick={() => void handleEnablePush()}
            className="surface-card flex min-h-[46px] w-full items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-left transition-colors duration-150 hover:border-[var(--accent-ring)] disabled:opacity-60"
          >
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {subscribing
                  ? 'Mengaktifkan Notifikasi...'
                  : 'Notifikasi Adzan di Layar Kunci'}
              </span>
            </div>
            <span className="rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-[10.5px] font-bold text-[var(--accent)]">
              Aktifkan
            </span>
          </motion.button>
          {pushStatus && (
            <p className="px-2 text-[11px] font-medium text-[var(--text-muted)]">
              {pushStatus}
            </p>
          )}
        </div>
      </div>

      {/* Right Column: 5 Wajib Prayer Rows */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold tracking-tight text-[var(--text-primary)]">
            5 Waktu Sholat Wajib
          </h2>
          <span className="text-[11px] text-[var(--text-muted)]">
            Tersinkron langsung dengan tab Google Docs
          </span>
        </div>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="space-y-2"
        >
          {wajibItems.map((item) => {
            const record = getRecordForPrayer(item.prayer)
            const checked = Boolean(record)
            const scheduledTime = times ? times[item.timeKey] : '--:--'
            const isNext = nextPrayer?.prayer === item.prayer && !nextPrayer.label.includes('Besok')

            return (
              <motion.div
                key={item.prayer}
                variants={staggerItem}
                className={`surface-card flex min-h-[66px] items-center justify-between gap-3 rounded-2xl px-4 py-3 transition-colors duration-150 ${
                  checked
                    ? 'border-[var(--accent-ring)] bg-[var(--accent-soft)]'
                    : isNext
                      ? 'border-[var(--accent)]/40'
                      : ''
                }`}
              >
                <motion.button
                  type="button"
                  aria-pressed={checked}
                  whileTap={{ scale: motionTokens.scale.subtlePress }}
                  transition={springs.snappy}
                  onClick={() =>
                    onTogglePrayer(selectedDate, item.prayer, scheduledTime, !checked)
                  }
                  className="flex min-w-0 flex-1 items-center gap-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  <motion.span
                    animate={{
                      scale: checked ? 1 : 0.96,
                    }}
                    transition={springs.snappy}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors duration-150 ${
                      checked
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-app)] text-transparent'
                    }`}
                  >
                    <Check className="h-4 w-4 stroke-[3]" />
                  </motion.span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[var(--text-primary)]">
                        {item.label}
                      </span>
                      {isNext && !checked && (
                        <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                          Berikutnya
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11.5px] text-[var(--text-muted)]">
                      {record
                        ? record.source === 'auto'
                          ? `Tercatat di Docs${record.waktu && record.waktu !== '--:--' ? ` · ${record.waktu}` : ''}`
                          : 'Ditandai manual'
                        : 'Belum ada dokumentasi di Docs'}
                    </p>
                  </div>
                </motion.button>

                <div className="flex shrink-0 items-center gap-2.5">
                  <div className="flex items-center gap-1 text-right">
                    <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    <span className="font-mono-nums text-xs font-bold text-[var(--text-primary)]">
                      {scheduledTime}
                    </span>
                  </div>

                  {!checked && onOpenCamera && selectedDate === today && (
                    <motion.button
                      type="button"
                      aria-label={`Ambil foto ${item.label}`}
                      whileTap={{ scale: motionTokens.scale.press }}
                      transition={springs.snappy}
                      onClick={onOpenCamera}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--accent)] transition-colors duration-150 hover:border-[var(--accent-ring)] hover:bg-[var(--accent-soft)]"
                    >
                      <Camera className="h-4 w-4" />
                    </motion.button>
                  )}
                </div>
              </motion.div>
            )
          })}
        </motion.div>

        {/* Collapsible Optional Sunnah Disclosure */}
        {sunnahItems.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              aria-expanded={showSunnah}
              onClick={() => setShowSunnah((v) => !v)}
              className="flex min-h-[40px] w-full items-center justify-between rounded-xl px-2 text-xs font-semibold text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              <span>Ibadah Sunnah — Tab Docs (Dhuha · Mengaji · Tahajjud)</span>
              <ChevronDown
                className={`h-4 w-4 transition-transform duration-200 ${
                  showSunnah ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence initial={false}>
              {showSunnah && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={springs.smooth}
                  className="overflow-hidden"
                >
                  <div className="space-y-2 pt-1.5">
                    {sunnahItems.map((item) => {
                      const record = getRecordForPrayer(item.prayer)
                      const checked = Boolean(record)
                      const scheduledTime = times ? times[item.timeKey] : '--:--'
                      const displayLabel =
                        item.prayer === 'NGAJI BERSAMA'
                          ? 'Mengaji'
                          : item.prayer === 'TAHAJUD'
                            ? 'Tahajjud'
                            : item.label
                      return (
                        <button
                          key={item.prayer}
                          type="button"
                          aria-pressed={checked}
                          onClick={() =>
                            onTogglePrayer(
                              selectedDate,
                              item.prayer,
                              scheduledTime,
                              !checked
                            )
                          }
                          className={`flex min-h-[54px] w-full items-center justify-between rounded-xl border px-3.5 py-2 text-left transition-colors duration-150 ${
                            checked
                              ? 'border-[var(--accent-ring)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`flex h-6 w-6 items-center justify-center rounded-lg border ${
                                checked
                                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                                  : 'border-[var(--border-strong)] bg-[var(--bg-app)] text-transparent'
                              }`}
                            >
                              <Check className="h-3.5 w-3.5 stroke-[3]" />
                            </span>
                            <div>
                              <span className="text-xs font-bold text-[var(--text-primary)]">
                                {displayLabel}
                              </span>
                              <p className="text-[10.5px] text-[var(--text-muted)]">
                                {record
                                  ? `Tercatat di Docs${record.waktu && record.waktu !== '--:--' ? ` · ${record.waktu}` : ''}`
                                  : 'Belum ada dokumentasi di Docs'}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono-nums text-xs font-semibold text-[var(--text-muted)]">
                            {scheduledTime}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  )
}
