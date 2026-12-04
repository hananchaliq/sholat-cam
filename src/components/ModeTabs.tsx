import { CalendarCheck2, Camera, Image as ImageIcon, Send } from 'lucide-react'
import { motion } from 'motion/react'
import { motionTokens, springs } from '../lib/motionTokens'

export type AppMode = 'schedule' | 'camera' | 'gallery' | 'submit'

interface ModeTabsProps {
  mode: AppMode
  onChange: (mode: AppMode) => void
  hasPhoto: boolean
  batchCount?: number
  orientation?: 'horizontal' | 'vertical'
}

const TABS: Array<{ id: AppMode; label: string; desc: string; icon: typeof Camera }> = [
  { id: 'schedule', label: 'Jadwal', desc: 'Pantau & sinkron Docs', icon: CalendarCheck2 },
  { id: 'camera', label: 'Kamera', desc: 'Foto GPS watermark', icon: Camera },
  { id: 'gallery', label: 'Galeri', desc: 'Import & edit massal', icon: ImageIcon },
  { id: 'submit', label: 'Kirim', desc: 'Detail & kirim satuan', icon: Send },
]

export function ModeTabs({
  mode,
  onChange,
  hasPhoto,
  batchCount = 0,
  orientation = 'horizontal',
}: ModeTabsProps) {
  if (orientation === 'vertical') {
    return (
      <nav aria-label="Navigasi utama" className="flex flex-col gap-1">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const active = mode === tab.id
          const showDot = tab.id === 'submit' && hasPhoto && !active

          return (
            <motion.button
              key={tab.id}
              type="button"
              whileTap={{ scale: motionTokens.scale.press }}
              transition={springs.snappy}
              onClick={() => onChange(tab.id)}
              className={`relative flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                active
                  ? 'text-[var(--accent-fg)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="active-mode-pill-desktop"
                  transition={springs.snappy}
                  className="absolute inset-0 rounded-xl bg-[var(--accent)] shadow-sm"
                />
              )}
              <Icon className="relative z-10 h-4 w-4 shrink-0" />
              <div className="relative z-10 min-w-0 flex-1">
                <div className="text-xs font-bold leading-tight">{tab.label}</div>
                <div
                  className={`truncate text-[10.5px] leading-tight ${
                    active ? 'text-[var(--accent-fg)]/80' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {tab.desc}
                </div>
              </div>
              {tab.id === 'gallery' && batchCount > 0 && (
                <span
                  className={`font-mono-nums relative z-10 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active
                      ? 'bg-black/20 text-[var(--accent-fg)]'
                      : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  }`}
                >
                  {batchCount}
                </span>
              )}
              {showDot && (
                <span
                  aria-label="Foto siap dikirim"
                  className="relative z-10 h-2 w-2 rounded-full bg-[var(--accent)]"
                />
              )}
            </motion.button>
          )
        })}
      </nav>
    )
  }

  return (
    <nav
      aria-label="Mode utama"
      className="surface-card grid grid-cols-4 gap-1 rounded-2xl p-1"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon
        const active = mode === tab.id
        const showDot = tab.id === 'submit' && hasPhoto && !active

        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`relative flex min-h-[44px] items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-[11px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              active
                ? 'text-[var(--accent-fg)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {active && (
              <motion.span
                layoutId="active-mode-pill"
                transition={springs.snappy}
                className="absolute inset-0 rounded-xl bg-[var(--accent)] shadow-sm"
              />
            )}
            <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
            <span className="relative z-10">{tab.label}</span>
            {tab.id === 'gallery' && batchCount > 0 && (
              <span
                className={`font-mono-nums relative z-10 rounded-full px-1 text-[9.5px] font-bold ${
                  active
                    ? 'bg-black/20 text-[var(--accent-fg)]'
                    : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                }`}
              >
                {batchCount}
              </span>
            )}
            {showDot && (
              <span
                aria-label="Foto siap dikirim"
                className="relative z-10 h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
              />
            )}
          </button>
        )
      })}
    </nav>
  )
}
