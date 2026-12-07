import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import {
  Bell,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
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
import { motionTokens, springs } from '../lib/motionTokens'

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

const SHORT_DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const

function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(y || 2026, (m || 1) - 1, d || 1)
}

function shiftDate(ymd: string, deltaDays: number): string {
  const dt = parseYmd(ymd)
  dt.setDate(dt.getDate() + deltaDays)
  return formatDateInput(dt)
}

function getWeekDates(anchorYmd: string): string[] {
  const dt = parseYmd(anchorYmd)
  const day = dt.getDay() // 0 = Sun, 1 = Mon ...
  const diffToMonday = day === 0 ? -6 : 1 - day
  dt.setDate(dt.getDate() + diffToMonday)
  const week: string[] = []
  for (let i = 0; i < 7; i++) {
    const cur = new Date(dt)
    cur.setDate(dt.getDate() + i)
    week.push(formatDateInput(cur))
  }
  return week
}

function formatReadableDate(ymd: string): string {
  return parseYmd(ymd).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function formatMonthYear(ymd: string): string {
  return parseYmd(ymd).toLocaleDateString('id-ID', {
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
  wajibItems: Array<{
    prayer: PrayerType
    label: string
    timeKey: keyof DailyPrayerTimes
  }>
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
  googleDocsId,
  onOpenCamera,
  onTogglePrayer,
}: SchedulePanelProps) {
  const [today] = useState(() => formatDateInput(new Date()))
  const [selectedDate, setSelectedDate] = useState(today)
  const [times, setTimes] = useState<DailyPrayerTimes | null>(null)
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(
    null
  )
  const [now, setNow] = useState(() => new Date())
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
      setPushStatus('Di iPhone: pasang ke Home Screen (PWA) dulu lalu buka dari ikonnya.')
      return
    }
    setSubscribing(true)
    setPushStatus(null)
    try {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') {
        setPushStatus('Izin notifikasi ditolak di pengaturan browser.')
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
      setPushStatus('Pengingat adzan aktif di layar kunci.')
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
  const wajibItems = useMemo(
    () => scheduled.filter((s) => s.isWajib),
    [scheduled]
  )
  const sunnahItems = useMemo(
    () => scheduled.filter((s) => !s.isWajib),
    [scheduled]
  )
  const dayRecords = history[selectedDate] ?? {}

  const getRecordForPrayer = (prayer: PrayerType) => {
    if (dayRecords[prayer]) return dayRecords[prayer]
    if (prayer === "SHALAT JUM'AT" && dayRecords.DZUHUR) return dayRecords.DZUHUR
    if (prayer === 'DZUHUR' && dayRecords["SHALAT JUM'AT"]) {
      return dayRecords["SHALAT JUM'AT"]
    }
    return undefined
  }

  const wajibDone = wajibItems.filter((s) =>
    Boolean(getRecordForPrayer(s.prayer))
  ).length
  const sunnahDone = sunnahItems.filter((s) =>
    Boolean(getRecordForPrayer(s.prayer))
  ).length

  const nextPrayer = useMemo(
    () =>
      selectedDate === today ? computeNextPrayer(now, times, wajibItems) : null,
    [selectedDate, today, now, times, wajibItems]
  )

  const weekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate])
  const cleanDocsId = extractDocsId(googleDocsId)
  const docsUrl = cleanDocsId
    ? `https://docs.google.com/document/d/${cleanDocsId}/edit`
    : null

  // Concentric Dual Activity Rings (Apple Fitness inspired: Outer = Wajib, Inner = Sunnah)
  const ringSize = 96
  const outerR = 40
  const innerR = 29
  const outerC = 2 * Math.PI * outerR
  const innerC = 2 * Math.PI * innerR
  const outerOffset = outerC * (1 - (wajibItems.length ? wajibDone / wajibItems.length : 0))
  const innerOffset = innerC * (1 - (sunnahItems.length ? sunnahDone / sunnahItems.length : 0))

  return (
    <div className="flex flex-col gap-5">
      {/* Row 1: Apple-Style Bento Widget Pair */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {/* Widget 1: Live Countdown Hero */}
        <section
          className="relative flex flex-col justify-between overflow-hidden rounded-[26px] p-5 shadow-sm"
          style={{
            background: 'var(--hero-bg)',
            border: '1px solid var(--hero-border)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              {times?.sourceLabel || 'Jadwal Kemenag RI'}
            </span>
            <span className="font-mono-nums text-xs font-semibold text-[var(--text-muted)]">
              {now.toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              WIB
            </span>
          </div>

          <div className="mt-4 space-y-1">
            {nextPrayer ? (
              <>
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Menuju {nextPrayer.label} pukul{' '}
                  <span className="font-mono-nums font-semibold text-[var(--text-primary)]">
                    {nextPrayer.time}
                  </span>
                </p>
                <p className="font-mono-nums text-[36px] font-bold leading-none tracking-[-0.03em] text-[var(--text-primary)]">
                  {nextPrayer.countdown}
                </p>
              </>
            ) : (
              <>
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Arsip Jurnal Harian
                </p>
                <p className="text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                  {wajibDone === wajibItems.length
                    ? '5 Waktu Lengkap'
                    : `${wajibDone} dari ${wajibItems.length} Wajib`}
                </p>
              </>
            )}
            <p className="pt-1 text-xs text-[var(--text-muted)]">
              {formatReadableDate(selectedDate)}
            </p>
          </div>
        </section>

        {/* Widget 2: Concentric Dual Activity Rings + Quick Controls */}
        <section className="surface-card flex flex-col justify-between gap-4 rounded-[26px] p-5">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2.5">
              <div>
                <p className="text-xs font-semibold text-[var(--text-muted)]">
                  Ringkasan Tab Docs
                </p>
                <p className="text-[15px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
                  Progres Ibadah Harian
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                    <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                    Sholat Wajib
                  </span>
                  <span className="font-mono-nums font-bold text-[var(--text-primary)]">
                    {wajibDone}/{wajibItems.length}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                    <span className="h-2 w-2 rounded-full bg-[var(--accent-secondary)]" />
                    Ibadah Sunnah
                  </span>
                  <span className="font-mono-nums font-bold text-[var(--text-primary)]">
                    {sunnahDone}/{sunnahItems.length}
                  </span>
                </div>
              </div>
            </div>

            {/* Dual Activity Ring SVG */}
            <div
              role="progressbar"
              aria-valuenow={wajibDone}
              aria-valuemin={0}
              aria-valuemax={wajibItems.length}
              aria-label={`Progres ${wajibDone} dari ${wajibItems.length} sholat wajib dan ${sunnahDone} dari ${sunnahItems.length} sunnah`}
              className="relative flex shrink-0 items-center justify-center"
              style={{ width: ringSize, height: ringSize }}
            >
              <svg width={ringSize} height={ringSize} className="-rotate-90">
                {/* Outer Track + Progress (Wajib) */}
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={outerR}
                  fill="none"
                  stroke="var(--bg-elevated)"
                  strokeWidth="8"
                />
                <motion.circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={outerR}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={outerC}
                  initial={{ strokeDashoffset: outerC }}
                  animate={{ strokeDashoffset: outerOffset }}
                  transition={springs.gentle}
                />
                {/* Inner Track + Progress (Sunnah) */}
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={innerR}
                  fill="none"
                  stroke="var(--bg-elevated)"
                  strokeWidth="6.5"
                />
                <motion.circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={innerR}
                  fill="none"
                  stroke="var(--accent-secondary)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeDasharray={innerC}
                  initial={{ strokeDashoffset: innerC }}
                  animate={{ strokeDashoffset: innerOffset }}
                  transition={springs.gentle}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono-nums text-base font-bold leading-none text-[var(--text-primary)]">
                  {Math.round(((wajibDone + sunnahDone) / (wajibItems.length + sunnahItems.length)) * 100)}%
                </span>
              </div>
            </div>
          </div>

          {/* Compact Action Pills */}
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--separator)] pt-3">
            {docsUrl && (
              <a
                href={docsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
              >
                <span>Buka Docs</span>
                <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
              </a>
            )}
            <motion.button
              type="button"
              disabled={subscribing}
              whileTap={{ scale: motionTokens.scale.press }}
              transition={springs.snappy}
              onClick={() => void handleEnablePush()}
              className="inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--bg-fill)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-fill-active)] disabled:opacity-60"
            >
              <Bell aria-hidden="true" className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>{subscribing ? 'Memproses...' : 'Notif Adzan'}</span>
            </motion.button>
          </div>
          {pushStatus && (
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              {pushStatus}
            </p>
          )}
        </section>
      </div>

      {/* Row 2: Authentic iOS 7-Day Calendar Week Scroller */}
      <section className="ios-group p-3.5">
        <div className="mb-3 flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold tracking-[-0.015em] text-[var(--text-primary)]">
              {formatMonthYear(selectedDate)}
            </h2>
            {selectedDate !== today && (
              <button
                type="button"
                onClick={() => setSelectedDate(today)}
                className="cursor-pointer rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
              >
                Hari Ini
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            <label className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-fill)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-fill-active)] hover:text-[var(--text-primary)]">
              <Calendar aria-hidden="true" className="h-4 w-4" />
              <input
                type="date"
                aria-label="Pilih tanggal kalender"
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>
            <motion.button
              type="button"
              aria-label="Minggu sebelumnya"
              whileTap={{ scale: motionTokens.scale.press }}
              transition={springs.snappy}
              onClick={() => setSelectedDate((d) => shiftDate(d, -7))}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-fill)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-fill-active)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            </motion.button>
            <motion.button
              type="button"
              aria-label="Minggu berikutnya"
              whileTap={{ scale: motionTokens.scale.press }}
              transition={springs.snappy}
              onClick={() => setSelectedDate((d) => shiftDate(d, 7))}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-fill)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-fill-active)] hover:text-[var(--text-primary)]"
            >
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </motion.button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1">
          {weekDates.map((ymd) => {
            const dt = parseYmd(ymd)
            const active = ymd === selectedDate
            const isToday = ymd === today
            const count = Object.keys(history[ymd] ?? {}).length

            return (
              <button
                key={ymd}
                type="button"
                onClick={() => setSelectedDate(ymd)}
                className={`relative flex min-h-[58px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[14px] py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  active
                    ? 'text-[var(--accent-fg)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-fill)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="ios-week-day"
                    transition={springs.snappy}
                    className="absolute inset-0 rounded-[14px] bg-[var(--accent)]"
                  />
                )}
                <span
                  className={`relative z-10 text-[10.5px] font-semibold ${
                    active
                      ? 'text-[var(--accent-fg)]/90'
                      : isToday
                        ? 'text-[var(--accent)]'
                        : 'text-[var(--text-muted)]'
                  }`}
                >
                  {SHORT_DAYS[dt.getDay()]}
                </span>
                <span className="font-mono-nums relative z-10 text-[15px] font-bold leading-none">
                  {dt.getDate()}
                </span>
                <span
                  aria-hidden="true"
                  className={`relative z-10 h-1.5 w-1.5 rounded-full ${
                    count > 0
                      ? active
                        ? 'bg-[var(--accent-fg)]'
                        : 'bg-[var(--accent)]'
                      : 'bg-transparent'
                  }`}
                />
              </button>
            )
          })}
        </div>
      </section>

      {/* Row 3: Authentic iOS Inset Grouped Lists (2 columns on Desktop, stacked on Mobile) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        {/* Group 1: 5 Sholat Wajib */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-3">
            <h2 className="text-[13px] font-semibold text-[var(--text-muted)]">
              Sholat Wajib (5 Tab Docs)
            </h2>
            <span className="font-mono-nums text-xs font-semibold text-[var(--accent)]">
              {wajibDone}/{wajibItems.length}
            </span>
          </div>

          <div className="ios-group">
            {wajibItems.map((item) => {
              const record = getRecordForPrayer(item.prayer)
              const checked = Boolean(record)
              const scheduledTime = times ? times[item.timeKey] : '--:--'
              const isNext =
                nextPrayer?.prayer === item.prayer &&
                !nextPrayer.label.includes('Besok')

              return (
                <div
                  key={item.prayer}
                  className="ios-row flex min-h-[64px] items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--bg-fill)]"
                >
                  <button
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
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    <motion.span
                      animate={{ scale: checked ? 1 : 0.95 }}
                      transition={springs.snappy}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-150 ${
                        checked
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'border-[var(--border-strong)] bg-transparent text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </motion.span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                          {item.label}
                        </span>
                        {isNext && !checked && (
                          <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                            Berikutnya
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {record
                          ? record.source === 'auto'
                            ? `Di Docs${record.waktu && record.waktu !== '--:--' ? ` (${record.waktu})` : ''}`
                            : 'Ditandai manual'
                          : 'Belum dikirim'}
                      </p>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-2.5">
                    <div className="flex items-center gap-1 text-right">
                      <Clock
                        aria-hidden="true"
                        className="h-3.5 w-3.5 text-[var(--text-muted)]"
                      />
                      <span className="font-mono-nums text-[13px] font-semibold text-[var(--text-secondary)]">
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
                        className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
                      >
                        <Camera aria-hidden="true" className="h-4 w-4" />
                      </motion.button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* Group 2: 3 Ibadah Sunnah (Tab Docs: DHUHA, MENGAJI, TAHAJJUD) */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-3">
            <h2 className="text-[13px] font-semibold text-[var(--text-muted)]">
              Ibadah Sunnah (3 Tab Docs)
            </h2>
            <span className="font-mono-nums text-xs font-semibold text-[var(--accent-secondary)]">
              {sunnahDone}/{sunnahItems.length}
            </span>
          </div>

          <div className="ios-group">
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
                <div
                  key={item.prayer}
                  className="ios-row flex min-h-[64px] items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--bg-fill)]"
                >
                  <button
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
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  >
                    <motion.span
                      animate={{ scale: checked ? 1 : 0.95 }}
                      transition={springs.snappy}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-150 ${
                        checked
                          ? 'border-[var(--accent-secondary)] bg-[var(--accent-secondary)] text-[var(--accent-fg)]'
                          : 'border-[var(--border-strong)] bg-transparent text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </motion.span>

                    <div className="min-w-0 flex-1">
                      <span className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                        {displayLabel}
                      </span>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {record
                          ? `Di Docs${record.waktu && record.waktu !== '--:--' ? ` (${record.waktu})` : ''}`
                          : 'Belum dikirim'}
                      </p>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className="font-mono-nums text-[13px] font-semibold text-[var(--text-secondary)]">
                      {scheduledTime}
                    </span>

                    {!checked && onOpenCamera && selectedDate === today && (
                      <motion.button
                        type="button"
                        aria-label={`Ambil foto ${displayLabel}`}
                        whileTap={{ scale: motionTokens.scale.press }}
                        transition={springs.snappy}
                        onClick={onOpenCamera}
                        className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-fill)] text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)]"
                      >
                        <Camera aria-hidden="true" className="h-4 w-4" />
                      </motion.button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}
