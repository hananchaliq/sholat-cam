import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import {
  ArrowDownUp,
  CalendarClock,
  Check,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react'
import type { PrayerHistoryMap } from '../lib/historyService'
import type { DailyPrayerTimes } from '../lib/prayerSchedule'
import {
  WAJIB_FILTER_OPTIONS,
  computeMissingPrayerSlots,
  countMissingByPrayer,
  getCurrentActiveWajibPrayer,
  resolveDefaultMissingFilter,
  type MissingPrayerFilter,
  type MissingPrayerSlot,
} from '../lib/missingPrayers'
import { motionTokens, springs } from '../lib/motionTokens'

interface MissingPrayerTemplatesPanelProps {
  history: PrayerHistoryMap
  dailyTimes: DailyPrayerTimes | null
  now: Date
  activeTemplateId: string | null
  onSelectTemplate: (slot: MissingPrayerSlot) => void
  onClearTemplate: () => void
}

export function MissingPrayerTemplatesPanel({
  history,
  dailyTimes,
  now,
  activeTemplateId,
  onSelectTemplate,
  onClearTemplate,
}: MissingPrayerTemplatesPanelProps) {
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest')
  const [manualFilter, setManualFilter] = useState<MissingPrayerFilter | null>(
    null
  )

  // Recompute missing slots per minute (avoid re-allocating on every second tick)
  const minuteBucket = Math.floor(now.getTime() / 60_000)

  const allSlots = useMemo(() => {
    const bucketDate = new Date(minuteBucket * 60_000)
    return computeMissingPrayerSlots({
      history,
      now: bucketDate,
      dailyTimes,
      order: sortOrder,
    })
  }, [history, dailyTimes, minuteBucket, sortOrder])

  const counts = useMemo(() => countMissingByPrayer(allSlots), [allSlots])

  const activeWindowPrayer = useMemo(() => {
    const bucketDate = new Date(minuteBucket * 60_000)
    return getCurrentActiveWajibPrayer(bucketDate, dailyTimes)
  }, [minuteBucket, dailyTimes])

  const defaultFilter = useMemo(() => {
    const bucketDate = new Date(minuteBucket * 60_000)
    return resolveDefaultMissingFilter(bucketDate, dailyTimes, allSlots)
  }, [minuteBucket, dailyTimes, allSlots])

  const selectedFilter = manualFilter ?? defaultFilter

  const visibleSlots = useMemo(() => {
    if (selectedFilter === 'ALL') return allSlots
    return allSlots.filter((s) => s.canonicalPrayer === selectedFilter)
  }, [allSlots, selectedFilter])

  const activeSlot = useMemo(
    () => allSlots.find((s) => s.id === activeTemplateId) ?? null,
    [allSlots, activeTemplateId]
  )

  return (
    <section
      aria-label="Template waktu sholat tertinggal sejak 6 November"
      className="ios-group divide-y divide-[var(--separator)]"
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-3 p-4">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <CalendarClock aria-hidden="true" className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="font-display text-[13.5px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
                Template Waktu Tertinggal
              </h2>
              <span
                className={`font-mono-nums rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  allSlots.length === 0
                    ? 'bg-[var(--success-soft)] text-[var(--success)]'
                    : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                }`}
              >
                {allSlots.length === 0 ? 'Lengkap' : `${allSlots.length} belum`}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)]">
              6 Nov – Hari Ini · tap shortcut untuk atur tanggal &amp; jam
              watermark kamera otomatis.
            </p>
          </div>
        </div>

        {allSlots.length > 1 && (
          <button
            type="button"
            onClick={() =>
              setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))
            }
            aria-label={
              sortOrder === 'newest'
                ? 'Urutkan dari 6 November terlama'
                : 'Urutkan dari tanggal terbaru'
            }
            className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 text-[10.5px] font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
          >
            <ArrowDownUp aria-hidden="true" className="h-3 w-3" />
            <span>{sortOrder === 'newest' ? 'Terbaru' : 'Dari 6 Nov'}</span>
          </button>
        )}
      </div>

      {/* Body */}
      {allSlots.length === 0 ? (
        <div className="flex items-center gap-2.5 p-4 text-xs font-medium text-[var(--success)]">
          <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>
            Semua sholat wajib sejak 6 Nov sampai sekarang sudah tercatat di
            Google Docs.
          </span>
        </div>
      ) : (
        <div className="space-y-3 p-4">
          {/* Prayer Window Filter Pills */}
          <div
            role="group"
            aria-label="Filter waktu sholat tertinggal"
            className="-mx-0.5 flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            {WAJIB_FILTER_OPTIONS.map((opt) => {
              const count = counts[opt.key]
              const active = selectedFilter === opt.key
              const isCurrentWindow = opt.key === activeWindowPrayer

              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setManualFilter(opt.key)}
                  className={`inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isCurrentWindow && (
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${
                        active ? 'bg-[var(--accent-fg)]' : 'bg-[var(--accent)]'
                      }`}
                    />
                  )}
                  <span>{opt.label}</span>
                  <span
                    className={`font-mono-nums text-[10px] ${
                      active ? 'opacity-90' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Active Template Indicator Strip */}
          {activeSlot && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--accent-ring)] bg-[var(--accent-soft)] px-3 py-2">
              <div className="min-w-0 text-[11px]">
                <span className="font-bold text-[var(--accent)]">
                  Shortcut aktif:{' '}
                </span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {activeSlot.shortDateLabel} · {activeSlot.label}{' '}
                </span>
                <span className="font-mono-nums font-bold text-[var(--text-primary)]">
                  ({activeSlot.suggestedTime})
                </span>
              </div>
              <button
                type="button"
                onClick={onClearTemplate}
                className="inline-flex min-h-[30px] shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[var(--bg-surface)] px-2 text-[10.5px] font-bold text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              >
                <RotateCcw aria-hidden="true" className="h-3 w-3" />
                <span>Reset</span>
              </button>
            </div>
          )}

          {/* Missing Prayer Shortcut Chips */}
          {visibleSlots.length === 0 ? (
            <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-3 text-center text-xs text-[var(--text-muted)]">
              Tidak ada jadwal tertinggal untuk filter ini. Pilih{' '}
              <button
                type="button"
                onClick={() => setManualFilter('ALL')}
                className="cursor-pointer font-bold text-[var(--accent)] underline-offset-2 hover:underline"
              >
                Semua ({allSlots.length})
              </button>
              .
            </p>
          ) : (
            <div className="grid max-h-[236px] grid-cols-2 gap-2 overflow-y-auto pr-0.5">
              {visibleSlots.map((slot) => {
                const selected = slot.id === activeTemplateId
                return (
                  <motion.button
                    key={slot.id}
                    type="button"
                    aria-pressed={selected}
                    whileTap={{ scale: motionTokens.scale.press }}
                    transition={springs.snappy}
                    onClick={() => onSelectTemplate(slot)}
                    className={`flex min-h-[56px] cursor-pointer flex-col justify-between rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-app)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-fill)]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="truncate text-[11px] font-bold text-[var(--text-primary)]">
                        {slot.shortDateLabel}
                      </span>
                      {selected ? (
                        <Check
                          aria-hidden="true"
                          className="h-3.5 w-3.5 shrink-0 stroke-[2.75] text-[var(--accent)]"
                        />
                      ) : slot.isToday ? (
                        <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--accent)]">
                          Hari Ini
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-1 flex w-full items-center justify-between gap-1.5">
                      <span
                        className={`truncate text-[11px] font-semibold ${
                          selected
                            ? 'text-[var(--accent)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {slot.label}
                      </span>
                      <span className="font-mono-nums shrink-0 rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10.5px] font-bold text-[var(--text-primary)]">
                        {slot.suggestedTime}
                      </span>
                    </div>
                  </motion.button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
