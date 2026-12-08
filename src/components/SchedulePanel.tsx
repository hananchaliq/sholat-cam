import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import {
  Bell,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Trash2,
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
import { DeleteDocsModal, type DeleteDocsTarget } from './DeleteDocsModal'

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
  onDeleteDocsPrayer?: (
    tanggal: string,
    jenisIbadah: PrayerType,
    waktu: string
  ) => Promise<void>
}

function getDocsTabName(prayer: PrayerType): string {
  switch (prayer) {
    case 'SUBUH':
      return 'SUBUH'
    case 'DZUHUR':
    case "SHALAT JUM'AT":
      return 'DHUHUR&JUMAT'
    case 'ASHAR':
      return 'ASHAR'
    case 'MAGHRIB':
      return 'MAGRIB'
    case 'ISYA':
      return 'ISYA'
    case 'DHUHA':
      return 'DHUHA'
    case 'NGAJI BERSAMA':
      return 'MENGAJI'
    case 'TAHAJUD':
      return 'TAHAJJUD'
  }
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
  const day = dt.getDay()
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
  onDeleteDocsPrayer,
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
  const [deleteTarget, setDeleteTarget] = useState<DeleteDocsTarget | null>(null)
  const [deletingDocs, setDeletingDocs] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const handleRequestDeleteDocs = (
    prayer: PrayerType,
    label: string,
    waktu?: string
  ) => {
    const cleanTime = waktu && waktu !== '--:--' ? waktu : ''
    setDeleteError(null)
    setDeleteTarget({
      tanggal: selectedDate,
      readableDate: formatReadableDate(selectedDate),
      prayer,
      label,
      tabName: getDocsTabName(prayer),
      waktu: cleanTime,
    })
  }

  const handleConfirmDeleteDocs = async () => {
    if (!deleteTarget || !onDeleteDocsPrayer || deletingDocs) return
    setDeletingDocs(true)
    setDeleteError(null)
    try {
      await onDeleteDocsPrayer(
        deleteTarget.tanggal,
        deleteTarget.prayer,
        deleteTarget.waktu
      )
      setDeleteTarget(null)
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : 'Gagal menghapus catatan dari Google Docs'
      )
    } finally {
      setDeletingDocs(false)
    }
  }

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

  return (
    <div className="flex flex-col gap-5">
      {/* Row 1: Full-Width Architectural Timepiece Hero */}
      <section
        className="relative overflow-hidden rounded-[26px] p-5 text-[#F8FAFC] shadow-lg sm:p-7"
        style={{
          background: 'var(--hero-bg)',
          border: '1px solid var(--hero-border)',
        }}
      >
        {/* Subtle Architectural Hairline Grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
          }}
        />

        <div className="relative z-10 flex flex-col gap-6">
          {/* Top Telemetry Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3.5">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span className="text-xs font-semibold tracking-tight text-slate-200">
                {times?.sourceLabel || 'Jadwal Kemenag RI'}
              </span>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-300">
              <span className="hidden sm:inline">{formatReadableDate(selectedDate)}</span>
              <span className="font-mono-nums rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-0.5 text-[11px] font-bold text-white">
                {now.toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                WIB
              </span>
            </div>
          </div>

          {/* Core Asymmetric Hero Content */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[1.2fr_0.85fr] md:items-end">
            {/* Left: Monumental Timepiece Countdown */}
            <div className="space-y-2">
              {nextPrayer ? (
                <>
                  <p className="text-xs font-medium text-slate-300">
                    Sholat berikutnya · pukul{' '}
                    <span className="font-mono-nums font-bold text-white">
                      {nextPrayer.time} WIB
                    </span>
                  </p>
                  <h2 className="font-display text-[32px] font-bold leading-[1.06] tracking-[-0.03em] text-white sm:text-[38px]">
                    {nextPrayer.label}
                  </h2>
                  <p className="font-mono-nums pt-1 text-[40px] font-bold leading-none tracking-[-0.04em] text-white sm:text-[52px]">
                    {nextPrayer.countdown}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-xs font-medium text-slate-300">
                    Arsip Jurnal Google Docs
                  </p>
                  <h2 className="font-display text-[30px] font-bold leading-[1.08] tracking-[-0.03em] text-white sm:text-[38px]">
                    {wajibDone === wajibItems.length
                      ? '5 Waktu Lengkap'
                      : `${wajibDone} dari ${wajibItems.length} Sholat Wajib`}
                  </h2>
                  <p className="text-sm text-slate-300">
                    {sunnahDone > 0
                      ? `Ditambah ${sunnahDone} ibadah sunnah tercatat di Google Docs.`
                      : 'Pilih tanggal di pita kalender untuk meninjau riwayat 8 tab.'}
                  </p>
                </>
              )}
              <p className="pt-0.5 text-xs text-slate-400 sm:hidden">
                {formatReadableDate(selectedDate)}
              </p>
            </div>

            {/* Right: 5-Segment Horizontal Wajib Meter + 3 Sunnah Pills + Primary 10% CTA */}
            <div className="flex flex-col gap-3">
              <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">
                    Progres Sholat Wajib
                  </span>
                  <span className="font-mono-nums text-xs font-bold text-white">
                    {wajibDone}/{wajibItems.length}
                  </span>
                </div>

                {/* 5-Segment Architectural Progress Bar */}
                <div
                  role="progressbar"
                  aria-valuenow={wajibDone}
                  aria-valuemin={0}
                  aria-valuemax={wajibItems.length}
                  aria-label={`Progres ${wajibDone} dari ${wajibItems.length} sholat wajib`}
                  className="grid grid-cols-5 gap-1.5"
                >
                  {wajibItems.map((item) => {
                    const done = Boolean(getRecordForPrayer(item.prayer))
                    const isNextSlot =
                      nextPrayer?.prayer === item.prayer &&
                      !nextPrayer.label.includes('Besok')
                    return (
                      <div key={item.prayer} className="space-y-1.5">
                        <div className="h-2 overflow-hidden rounded-full bg-white/15">
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: done ? 1 : 0 }}
                            transition={springs.gentle}
                            style={{ transformOrigin: 'left center' }}
                            className="h-full w-full rounded-full bg-emerald-400"
                          />
                        </div>
                        <span
                          className={`block truncate text-center text-[9.5px] font-semibold sm:text-[10.5px] ${
                            done
                              ? 'text-emerald-300'
                              : isNextSlot
                                ? 'text-white'
                                : 'text-slate-400'
                          }`}
                        >
                          {item.label === "Shalat Jum'at"
                            ? "Jum'at"
                            : item.label === 'Maghrib'
                              ? 'Magrib'
                              : item.label}
                        </span>
                      </div>
                    )
                  })}
                </div>

                {/* 3 Sunnah Status Micro-Pills */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-3">
                  <span className="mr-1 text-[10.5px] font-medium text-slate-400">
                    Sunnah:
                  </span>
                  {sunnahItems.map((item) => {
                    const done = Boolean(getRecordForPrayer(item.prayer))
                    const label =
                      item.prayer === 'NGAJI BERSAMA'
                        ? 'Mengaji'
                        : item.prayer === 'TAHAJUD'
                          ? 'Tahajjud'
                          : item.label
                    return (
                      <span
                        key={item.prayer}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                          done
                            ? 'bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-400/40'
                            : 'bg-white/[0.06] text-slate-300'
                        }`}
                      >
                        {done && <Check aria-hidden="true" className="h-2.5 w-2.5 stroke-[3]" />}
                        {label}
                      </span>
                    )
                  })}
                </div>
              </div>

              {onOpenCamera && (
                <motion.button
                  type="button"
                  whileTap={{ scale: motionTokens.scale.press }}
                  transition={springs.snappy}
                  onClick={onOpenCamera}
                  className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-[13.5px] font-bold text-[var(--accent-fg)] shadow-md transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <Camera aria-hidden="true" className="h-4 w-4" />
                  <span>Ambil Foto Sholat</span>
                </motion.button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Row 2: 7-Day Horizontal Architectural Date Ribbon */}
      <section className="ios-group p-3.5 sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display text-[15px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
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
            <label className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-fill)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-fill-active)] hover:text-[var(--text-primary)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--accent)]">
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

        <div className="grid grid-cols-7 gap-1.5">
          {weekDates.map((ymd) => {
            const dt = parseYmd(ymd)
            const active = ymd === selectedDate
            const isToday = ymd === today
            const count = Object.keys(history[ymd] ?? {}).length

            return (
              <button
                key={ymd}
                type="button"
                aria-label={`${formatReadableDate(ymd)}${count > 0 ? `, ${count} catatan Docs` : ''}`}
                aria-pressed={active}
                aria-current={active ? 'date' : undefined}
                onClick={() => setSelectedDate(ymd)}
                className={`relative flex min-h-[60px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[14px] py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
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
                      ? 'text-[var(--accent-fg)]'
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
                        : 'bg-[var(--success)]'
                      : 'bg-transparent'
                  }`}
                />
              </button>
            )
          })}
        </div>
      </section>

      {/* Row 3: Asymmetric 65% / 35% Split (Left: Wajib Timeline, Right: Sunnah + Controls) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.45fr_0.95fr] lg:items-start">
        {/* Left Column (65%): Sholat Wajib Architectural Timeline */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-2">
            <div>
              <h2 className="font-display text-[15px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                Sholat Wajib
              </h2>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                Sinkron langsung ke 5 tab utama Google Docs
              </p>
            </div>
            <span className="font-mono-nums rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-bold text-[var(--text-primary)]">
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
                  className="ios-row flex min-h-[70px] items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--bg-fill)]"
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
                    {/* Dedicated Left Horology Time Column */}
                    <div className="w-[54px] shrink-0 border-r border-[var(--separator)] pr-3 text-left sm:w-[62px]">
                      <span
                        className={`font-mono-nums block text-[14.5px] font-bold leading-none ${
                          isNext && !checked
                            ? 'text-[var(--accent)]'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {scheduledTime}
                      </span>
                      <span className="mt-1 block text-[10px] font-medium text-[var(--text-muted)]">
                        WIB
                      </span>
                    </div>

                    {/* Prayer Name & Docs Record Metadata */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-[15.5px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
                          {item.label}
                        </span>
                        {isNext && !checked && (
                          <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                            Berikutnya
                          </span>
                        )}
                      </div>
                      <p
                        className={`truncate text-xs ${
                          checked
                            ? 'font-medium text-[var(--success)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {record
                          ? record.source === 'auto'
                            ? `Tercatat di Docs${record.waktu && record.waktu !== '--:--' ? ` · ${record.waktu}` : ''}`
                            : 'Ditandai manual'
                          : 'Belum tercatat'}
                      </p>
                    </div>
                  </button>

                  {/* Right Actions: Quick Camera / Delete Docs + Completion Toggle */}
                  <div className="flex shrink-0 items-center gap-2">
                    {record?.source === 'auto' && onDeleteDocsPrayer && (
                      <motion.button
                        type="button"
                        aria-label={`Hapus ${item.label} dari Google Docs`}
                        title={`Hapus ${item.label} dari Google Docs`}
                        whileTap={{ scale: motionTokens.scale.press }}
                        transition={springs.snappy}
                        onClick={() =>
                          handleRequestDeleteDocs(
                            item.prayer,
                            item.label,
                            record.waktu
                          )
                        }
                        className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)] transition-colors hover:bg-[#dc2626] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--danger)]"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </motion.button>
                    )}

                    {!checked && onOpenCamera && selectedDate === today && (
                      <motion.button
                        type="button"
                        aria-label={`Ambil foto ${item.label}`}
                        whileTap={{ scale: motionTokens.scale.press }}
                        transition={springs.snappy}
                        onClick={onOpenCamera}
                        className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-fill)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
                      >
                        <Camera aria-hidden="true" className="h-4 w-4" />
                      </motion.button>
                    )}

                    <motion.button
                      type="button"
                      aria-label={
                        checked
                          ? `Batalkan tanda ${item.label}`
                          : `Tandai ${item.label} selesai`
                      }
                      aria-pressed={checked}
                      whileTap={{ scale: motionTokens.scale.press }}
                      transition={springs.snappy}
                      onClick={() =>
                        onTogglePrayer(
                          selectedDate,
                          item.prayer,
                          scheduledTime,
                          !checked
                        )
                      }
                      className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 transition-colors duration-150 ${
                        checked
                          ? 'border-[var(--success)] bg-[var(--success)] text-[var(--success-fg)]'
                          : 'border-[var(--border-strong)] bg-transparent text-transparent hover:border-[var(--text-muted)]'
                      }`}
                    >
                      <Check aria-hidden="true" className="h-3.5 w-3.5 stroke-[3]" />
                    </motion.button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* Right Column (35%): Ibadah Sunnah + Docs & Adzan Utility */}
        <div className="flex flex-col gap-5">
          {/* Ibadah Sunnah (3 Tab Docs) */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-2">
              <div>
                <h2 className="font-display text-[15px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                  Ibadah Sunnah
                </h2>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  Tab DHUHA, MENGAJI &amp; TAHAJJUD
                </p>
              </div>
              <span className="font-mono-nums rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-bold text-[var(--text-primary)]">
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
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                    >
                      <span className="font-mono-nums w-[46px] shrink-0 text-[13px] font-bold text-[var(--text-secondary)]">
                        {scheduledTime}
                      </span>
                      <div className="min-w-0 flex-1">
                        <span className="font-display block text-[14.5px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
                          {displayLabel}
                        </span>
                        <p
                          className={`truncate text-xs ${
                            checked
                              ? 'font-medium text-[var(--success)]'
                              : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {record
                            ? `Tercatat di Docs${record.waktu && record.waktu !== '--:--' ? ` · ${record.waktu}` : ''}`
                            : 'Opsional'}
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      {record?.source === 'auto' && onDeleteDocsPrayer && (
                        <motion.button
                          type="button"
                          aria-label={`Hapus ${displayLabel} dari Google Docs`}
                          title={`Hapus ${displayLabel} dari Google Docs`}
                          whileTap={{ scale: motionTokens.scale.press }}
                          transition={springs.snappy}
                          onClick={() =>
                            handleRequestDeleteDocs(
                              item.prayer,
                              displayLabel,
                              record.waktu
                            )
                          }
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)] transition-colors hover:bg-[#dc2626] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--danger)]"
                        >
                          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                        </motion.button>
                      )}
                      {!checked && onOpenCamera && selectedDate === today && (
                        <motion.button
                          type="button"
                          aria-label={`Ambil foto ${displayLabel}`}
                          whileTap={{ scale: motionTokens.scale.press }}
                          transition={springs.snappy}
                          onClick={onOpenCamera}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-fill)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
                        >
                          <Camera aria-hidden="true" className="h-3.5 w-3.5" />
                        </motion.button>
                      )}
                      <motion.button
                        type="button"
                        aria-label={
                          checked
                            ? `Batalkan tanda ${displayLabel}`
                            : `Tandai ${displayLabel} selesai`
                        }
                        aria-pressed={checked}
                        whileTap={{ scale: motionTokens.scale.press }}
                        transition={springs.snappy}
                        onClick={() =>
                          onTogglePrayer(
                            selectedDate,
                            item.prayer,
                            scheduledTime,
                            !checked
                          )
                        }
                        className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 transition-colors duration-150 ${
                          checked
                            ? 'border-[var(--success)] bg-[var(--success)] text-[var(--success-fg)]'
                            : 'border-[var(--border-strong)] bg-transparent text-transparent hover:border-[var(--text-muted)]'
                        }`}
                      >
                        <Check aria-hidden="true" className="h-3.5 w-3.5 stroke-[3]" />
                      </motion.button>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* Compact Docs & Notification Utility Panel */}
          <section className="ios-group space-y-3 p-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-fill)] text-[var(--text-primary)]">
                <FileText aria-hidden="true" className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-[14px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
                  Jurnal Google Docs
                </h3>
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  8 tab aktif · urut tanggal lama ke baru
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {docsUrl && (
                <a
                  href={docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                >
                  <span>Buka Docs</span>
                  <ExternalLink aria-hidden="true" className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                </a>
              )}

              <motion.button
                type="button"
                disabled={subscribing}
                whileTap={{ scale: motionTokens.scale.press }}
                transition={springs.snappy}
                onClick={() => void handleEnablePush()}
                className={`inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-60 ${
                  !docsUrl ? 'col-span-2' : ''
                }`}
              >
                <Bell aria-hidden="true" className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>{subscribing ? 'Memproses...' : 'Notif Adzan'}</span>
              </motion.button>
            </div>

            {pushStatus && (
              <p className="text-[11.5px] leading-snug text-[var(--text-secondary)]">
                {pushStatus}
              </p>
            )}
          </section>
        </div>
      </div>

      <DeleteDocsModal
        target={deleteTarget}
        deleting={deletingDocs}
        error={deleteError}
        onCancel={() => {
          if (!deletingDocs) {
            setDeleteTarget(null)
            setDeleteError(null)
          }
        }}
        onConfirm={() => void handleConfirmDeleteDocs()}
      />
    </div>
  )
}
