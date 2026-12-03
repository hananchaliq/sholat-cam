import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  RefreshCw,
  Clock,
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
  onRefreshCloud: () => void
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

export function SchedulePanel({
  history,
  syncingCloud,
  onRefreshCloud,
  onTogglePrayer,
}: SchedulePanelProps) {
  const today = formatDateInput(new Date())
  const [selectedDate, setSelectedDate] = useState(today)
  const [times, setTimes] = useState<DailyPrayerTimes | null>(null)
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(
    null
  )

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

  const scheduled = getScheduledPrayersForDate(selectedDate)
  const dayRecords = history[selectedDate] ?? {}

  const wajibItems = scheduled.filter((s) => s.isWajib)
  const wajibDone = wajibItems.filter((s) => Boolean(dayRecords[s.prayer])).length
  const totalDone = scheduled.filter((s) => Boolean(dayRecords[s.prayer])).length

  return (
    <div className="flex flex-col gap-3.5 pb-4">
      {/* Date Navigation */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
        <button
          type="button"
          aria-label="Hari sebelumnya"
          onClick={() => setSelectedDate((d) => shiftDate(d, -1))}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)]"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="flex flex-1 flex-col items-center gap-0.5">
          <input
            type="date"
            aria-label="Pilih tanggal jadwal"
            value={selectedDate}
            onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
            className="font-mono-nums bg-transparent text-center text-sm font-bold text-[var(--text-primary)] focus:outline-none"
          />
          <div className="flex items-center gap-2 text-[10.5px] text-[var(--text-muted)]">
            <span>{times?.sourceLabel || 'Memuat jadwal...'}</span>
            {selectedDate !== today && (
              <button
                type="button"
                onClick={() => setSelectedDate(today)}
                className="font-semibold text-[var(--accent)] underline"
              >
                Hari Ini
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          aria-label="Hari berikutnya"
          onClick={() => setSelectedDate((d) => shiftDate(d, 1))}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)]"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Progress & Cloud Sync Summary */}
      <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="font-mono-nums text-sm font-bold text-[var(--text-primary)]">
              {wajibDone} / {wajibItems.length} Sholat Wajib
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Total {totalDone} ibadah tercatat pada tanggal ini
            </p>
          </div>

          <button
            type="button"
            onClick={onRefreshCloud}
            disabled={syncingCloud}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            {syncingCloud ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
            ) : (
              <Cloud className="h-3.5 w-3.5 text-[var(--accent)]" />
            )}
            <span>{syncingCloud ? 'Sinkron...' : 'Cloud Sync'}</span>
          </button>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
            style={{ width: `${Math.round((wajibDone / wajibItems.length) * 100)}%` }}
          />
        </div>
      </div>

      {/* Prayer Schedule List */}
      <div className="space-y-2">
        {scheduled.map((item) => {
          const record = dayRecords[item.prayer]
          const checked = Boolean(record)
          const scheduledTime = times ? times[item.timeKey] : '--:--'

          return (
            <motion.button
              key={item.prayer}
              type="button"
              whileTap={{ scale: motionTokens.scale.press }}
              transition={springs.snappy}
              onClick={() =>
                onTogglePrayer(selectedDate, item.prayer, scheduledTime, !checked)
              }
              className={`flex min-h-[58px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-colors ${
                checked
                  ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                    checked
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-transparent'
                  }`}
                >
                  <Check className="h-4 w-4 stroke-[3]" />
                </span>

                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {item.label}
                    </span>
                    {!item.isWajib && (
                      <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--text-muted)]">
                        Sunnah
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {record
                      ? record.source === 'auto'
                        ? `Terkirim otomatis${record.waktu ? ` · ${record.waktu}` : ''}`
                        : 'Ditandai manual'
                      : 'Belum dikirim'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 text-right">
                <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span className="font-mono-nums text-xs font-semibold text-[var(--text-primary)]">
                  {scheduledTime}
                </span>
              </div>
            </motion.button>
          )
        })}
      </div>

      <p className="px-1 text-center text-[11px] text-[var(--text-muted)]">
        Otomatis tercentang setiap kali foto terkirim. Ketuk baris mana saja
        untuk menandai/membatalkan secara manual (tersimpan ke Cloud).
      </p>
    </div>
  )
}
